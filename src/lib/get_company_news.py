"""RSS headlines and original links only; no scraped article body or paywall content."""
import json
import re
import sys
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from urllib.parse import quote, urlparse
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET


def _norm_title(title: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", title.lower()).strip()[:80]


def _fetch_rss(url: str, timeout: int = 12) -> bytes:
    request = Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urlopen(request, timeout=timeout) as response:
        body = response.read(2_000_001)
    if len(body) > 2_000_000:
        raise ValueError("RSS demasiado grande")
    return body


def parse_news(xml: bytes):
    root = ET.fromstring(xml)
    items = []
    seen_urls = set()
    for item in root.findall(".//item"):
        title = (item.findtext("title") or "").strip()
        link = (item.findtext("link") or "").strip()
        if not title or urlparse(link).scheme not in ("https", "http") or link in seen_urls:
            continue
        try:
            published = parsedate_to_datetime(item.findtext("pubDate") or "").astimezone(timezone.utc).isoformat()
        except (ValueError, TypeError, AttributeError):
            published = None
        source = item.find("source")
        publisher = (source.text or "").strip() if source is not None else urlparse(link).hostname
        items.append({"title": title, "url": link, "publishedAt": published, "publisher": publisher})
        seen_urls.add(link)
    return items


def get_news(symbol: str, company_name: str = ""):
    merged = []
    sources = []

    yahoo_url = (
        "https://feeds.finance.yahoo.com/rss/2.0/headline?s="
        + quote(symbol, safe="")
        + "&region=US&lang=en-US"
    )
    try:
        merged.extend(parse_news(_fetch_rss(yahoo_url, timeout=12)))
        sources.append("Yahoo Finance RSS")
    except Exception:
        pass

    clean_name = re.sub(r"\b(inc\.?|corp\.?|corporation|ltd\.?|plc|co\.?|holdings?|group)\b", "", company_name, flags=re.I).strip()
    query_term = f'"{clean_name}" OR {symbol} stock' if clean_name and len(clean_name) >= 3 else f"{symbol} stock"
    gnews_url = (
        "https://news.google.com/rss/search?q="
        + quote(query_term, safe="")
        + "+when:14d&hl=en-US&gl=US&ceid=US:en"
    )
    try:
        merged.extend(parse_news(_fetch_rss(gnews_url, timeout=10)))
        sources.append("Google News RSS")
    except Exception:
        pass

    if not merged and not sources:
        raise RuntimeError("No se pudo obtener ningún feed RSS de noticias")

    # Deduplicate by normalized title and URL, keeping newest first
    merged.sort(key=lambda item: item["publishedAt"] or "", reverse=True)
    deduped = []
    seen_urls = set()
    seen_titles = set()
    for item in merged:
        nt = _norm_title(item["title"])
        if item["url"] in seen_urls or (nt and nt in seen_titles):
            continue
        seen_urls.add(item["url"])
        if nt:
            seen_titles.add(nt)
        deduped.append(item)
        if len(deduped) >= 15:
            break

    return {
        "items": deduped,
        "source": " + ".join(sources) if sources else "RSS",
        "retrievedAt": datetime.now(timezone.utc).isoformat(),
    }


if __name__ == "__main__":
    sym = sys.argv[1]
    name = sys.argv[2] if len(sys.argv) > 2 else ""
    print(json.dumps(get_news(sym, name), ensure_ascii=False))
