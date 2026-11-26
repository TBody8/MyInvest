"""Checksum-verified, revision-pinned public disclosure snapshots.

The software's MIT license does not override statutory restrictions on reports.
No paid extraction, credentials, or Senate terms acceptance happens here.
"""
import hashlib
import json
import os
import re
import tempfile
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request, urlopen

import pyarrow.parquet as pq
from filelock import FileLock

DATASET = "austin-starks/congressional-stock-trades"
ORIGIN = f"https://huggingface.co/datasets/{DATASET}"
TABLES = ("political_trade_events", "political_filings")
REFRESH_SECONDS = 20 * 3600
MAX_FILE_BYTES = 8 * 1024 * 1024
MAX_TOTAL_BYTES = 64 * 1024 * 1024


def utc(value):
    if isinstance(value, datetime):
        result = value
    else:
        result = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    return result.replace(tzinfo=timezone.utc) if result.tzinfo is None else result.astimezone(timezone.utc)


def download(url, limit):
    request = Request(url, headers={"User-Agent": "MyInvest-disclosure-reader/1.0"})
    with urlopen(request, timeout=25) as response:
        data = response.read(limit + 1)
    if len(data) > limit:
        raise ValueError("Fichero de fuente demasiado grande")
    return data


def manifest_files(manifest):
    if manifest.get("schemaVersion") != 2 or manifest.get("dataset") != DATASET:
        raise ValueError("Esquema del snapshot no compatible")
    if manifest.get("audit", {}).get("passed") is not True:
        raise ValueError("El snapshot no supera los controles de su publicador")
    utc(manifest["generatedAt"])
    utc(manifest["lastSourceCheckAt"])
    files = []
    for table in TABLES:
        spec = manifest["tables"][table]
        if not isinstance(spec["rows"], int) or not 0 < spec["rows"] < 1_000_000:
            raise ValueError("Recuento de fuente no válido")
        for shard in spec["manifests"]:
            for item in shard["files"]:
                name, size, sha = item["publicPath"], item["size"], item["sha256"]
                if (not re.fullmatch(rf"data/{table}/20\d{{2}}-\d+-of-\d+\.parquet", name)
                        or not isinstance(size, int) or not 0 < size <= MAX_FILE_BYTES
                        or not re.fullmatch(r"[a-f0-9]{64}", sha)):
                    raise ValueError("Referencia de fichero no válida")
                files.append((table, item))
    if len(files) > 120 or len({i["publicPath"] for _, i in files}) != len(files):
        raise ValueError("Particiones duplicadas o excesivas")
    if sum(item["size"] for _, item in files) > MAX_TOTAL_BYTES:
        raise ValueError("Snapshot demasiado grande")
    return files


def checked_file(root, item):
    file = root / item["publicPath"]
    if not file.is_file() or file.stat().st_size != item["size"]:
        raise ValueError("Tamaño de fichero local no válido")
    if hashlib.sha256(file.read_bytes()).hexdigest() != item["sha256"]:
        raise ValueError("Checksum de fichero local no válido")
    return file


def validate_generation(root, manifest):
    counts = {table: 0 for table in TABLES}
    required = {
        "political_trade_events": {"eventId", "version", "ticker", "action", "transactionDate", "availableAt",
                                  "supersededAt", "sourceDocId", "sourceUrl", "chamber", "owner", "amountLow", "amountHigh"},
        "political_filings": {"docId", "chamber", "filingDate", "sourceUrl", "extractionStatus"},
    }
    for table, item in manifest_files(manifest):
        parquet = pq.ParquetFile(checked_file(root, item))
        if not required[table].issubset(parquet.schema_arrow.names):
            raise ValueError("Columnas de fuente incompletas")
        counts[table] += parquet.metadata.num_rows
    for table in TABLES:
        if counts[table] != manifest["tables"][table]["rows"]:
            raise ValueError("Snapshot incompleto: recuentos distintos al manifiesto")


def cached_generation(cache):
    pointer = json.loads((cache / "current.json").read_text(encoding="utf-8"))
    if not re.fullmatch(r"[a-f0-9]{40,64}-[a-f0-9]{32}", pointer["generation"]):
        raise ValueError("Generación local no válida")
    root = cache / pointer["generation"]
    manifest = json.loads((root / "snapshot.json").read_text(encoding="utf-8"))
    validate_generation(root, manifest)
    return {"root": root, "manifest": manifest, "revision": pointer["revision"],
            "checkedAt": pointer["checkedAt"], "refreshFailed": False}


def load_snapshot(cache_dir=None, now=None):
    now = now or datetime.now(timezone.utc)
    cache = Path(cache_dir or os.environ.get("CONGRESS_CACHE_DIR") or
                 Path(tempfile.gettempdir()) / "myinvest-congress-disclosures-v1")
    cache.mkdir(parents=True, exist_ok=True)
    # Serialize initial publication across ticker requests/processes. Never
    # expose an incomplete generation or overwrite a good one during download.
    with FileLock(str(cache / "snapshot.lock"), timeout=100):
        previous = None
        try:
            previous = cached_generation(cache)
            age = (now - utc(previous["checkedAt"])).total_seconds()
            if 0 <= age < REFRESH_SECONDS:
                return previous
        except (OSError, ValueError, KeyError, TypeError):
            pass
        try:
            metadata = json.loads(download(f"https://huggingface.co/api/datasets/{DATASET}", 2 * 1024 * 1024))
            revision = metadata["sha"]
            if not re.fullmatch(r"[a-f0-9]{40,64}", revision):
                raise ValueError("Revisión de fuente no válida")
            raw_manifest = download(f"{ORIGIN}/resolve/{revision}/snapshot.json", 2 * 1024 * 1024)
            manifest = json.loads(raw_manifest)
            files = manifest_files(manifest)
            if utc(manifest["generatedAt"]) > now:
                raise ValueError("Snapshot fechado en el futuro")
            if previous and utc(manifest["generatedAt"]) < utc(previous["manifest"]["generatedAt"]):
                raise ValueError("La fuente intenta retroceder a una versión antigua")
            if previous and revision == previous["revision"] and manifest == previous["manifest"]:
                pointer = {"generation": previous["root"].name, "revision": revision, "checkedAt": now.isoformat()}
                pending = cache / f"current-{uuid.uuid4().hex}.json"
                pending.write_text(json.dumps(pointer), encoding="utf-8")
                os.replace(pending, cache / "current.json")
                return {**previous, "checkedAt": pointer["checkedAt"], "refreshFailed": False}
            root = cache / f"{revision}-{uuid.uuid4().hex}"
            root.mkdir()
            def fetch(item):
                _, spec = item
                content = download(f'{ORIGIN}/resolve/{revision}/{spec["publicPath"]}', MAX_FILE_BYTES)
                if len(content) != spec["size"] or hashlib.sha256(content).hexdigest() != spec["sha256"]:
                    raise ValueError("Descarga incompleta o checksum incorrecto")
                file = root / spec["publicPath"]
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_bytes(content)
            with ThreadPoolExecutor(max_workers=4) as pool:
                list(pool.map(fetch, files))
            (root / "snapshot.json").write_bytes(raw_manifest)
            validate_generation(root, manifest)
            pointer = {"generation": root.name, "revision": revision, "checkedAt": now.isoformat()}
            pending = cache / f"current-{uuid.uuid4().hex}.json"
            pending.write_text(json.dumps(pointer), encoding="utf-8")
            os.replace(pending, cache / "current.json")
            return {"root": root, "manifest": manifest, "revision": revision,
                    "checkedAt": pointer["checkedAt"], "refreshFailed": False}
        except Exception:
            if previous:
                return {**previous, "refreshFailed": True}
            raise


def read_table(snapshot, table):
    if table not in TABLES:
        raise ValueError("Tabla no permitida")
    rows = []
    for name, item in manifest_files(snapshot["manifest"]):
        if name == table:
            rows.extend(pq.ParquetFile(checked_file(snapshot["root"], item)).read().to_pylist())
    return rows
