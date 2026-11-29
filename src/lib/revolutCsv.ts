import { PurchaseValidationError, localToday } from "./revolutAccounting";

export function parseCsv(text: string): string[][] {
  const delimiter = text.split(/\r?\n/, 1)[0].includes(";") ? ";" : ",";
  const rows: string[][] = []; let row: string[] = []; let field = ""; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') { field += '"'; i++; } else quoted = !quoted;
    } else if (c === delimiter && !quoted) { row.push(field.trim()); field = ""; }
    else if ((c === "\n" || c === "\r") && !quoted) {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field.trim()); if (row.some(Boolean)) rows.push(row); row = []; field = "";
    } else field += c;
  }
  if (quoted) throw new PurchaseValidationError("CSV con comillas sin cerrar");
  row.push(field.trim()); if (row.some(Boolean)) rows.push(row);
  return rows;
}

function amount(text: string): number {
  let clean = text.replace(/[A-Za-z\s€$£]/g, "");
  // The rightmost separator is decimal in locale-formatted amounts.
  const dot = clean.lastIndexOf(".");
  const comma = clean.lastIndexOf(",");
  if (dot >= 0 && comma >= 0) {
    const decimal = dot > comma ? "." : ",";
    const grouping = decimal === "." ? "," : ".";
    const parts = clean.split(decimal);
    if (parts.length !== 2 || !new RegExp(`^[+-]?\\d{1,3}(?:\\${grouping}\\d{3})+$`).test(parts[0])
        || !/^\d{1,2}$/.test(parts[1])) return NaN;
    clean = parts[0].replaceAll(grouping, "") + "." + parts[1];
  } else if (comma >= 0) {
    if ((clean.match(/,/g) || []).length > 1) return NaN;
    clean = clean.replace(",", ".");
  }
  if (!/^[+-]?\d*\.?\d+$/.test(clean)) return NaN;
  return Number(clean);
}

export interface ImportedTrade { date: string; executedAt: string; ticker: string; type: "BUY" | "SELL"; quantity: number; totalEur: number; currency: string; fxRate: number; isin?: string; name?: string; exchange?: string }

export interface ImportedCashFlow {
  id: string;
  date: string;
  dateTime: string;
  type: "DEPOSIT" | "WITHDRAW";
  rawType: string;
  amountEur: number;
  currency: string;
  fxRate: number;
}

/**
 * Extrae depósitos (CASH TOP-UP / DEPOSIT) y retiradas (CASH WITHDRAWAL / WITHDRAW)
 * del mismo Trading Account Statement CSV de Revolut, convirtiendo a EUR con el FX histórico de la fila.
 */
export function parseTradingStatementCashFlows(text: string): ImportedCashFlow[] {
  const [header, ...rows] = parseCsv(text);
  if (!header || rows.length === 0) return [];
  const h = header.map(x => x.replace(/^\uFEFF/, "").toLowerCase());
  const column = (pattern: RegExp) => h.findIndex(x => pattern.test(x));
  const typeCol = column(/^type$|^tipo$|activity/);
  const totalCol = column(/total amount|importe|^total$/);
  const currencyCol = column(/currency|divisa/);
  const fxCol = column(/fx|cambio/);
  const dateCol = column(/^date$|fecha/);
  if ([typeCol, totalCol, currencyCol, dateCol].some(x => x < 0)) return [];

  const cashFlows: ImportedCashFlow[] = [];
  const seenCounts = new Map<string, number>();

  for (const row of rows) {
    const rawType = (row[typeCol] || "").trim();
    const upper = rawType.toUpperCase();
    const isDeposit = /CASH\s*TOP[\s-]*UP|\bDEPOSIT\b|INGRESO|DEP[ÓO]SITO/.test(upper);
    const isWithdraw = /CASH\s*WITHDRAW|\bWITHDRAW(AL)?\b|RETIRADA/.test(upper);
    if (!isDeposit && !isWithdraw) continue;

    const rawTotal = amount(row[totalCol] || "");
    const absTotal = Math.abs(rawTotal);
    const currency = (row[currencyCol] || "").trim().toUpperCase();
    const fxRate = currency === "EUR" ? 1 : amount(row[fxCol] || "");
    const date = (row[dateCol] || "").slice(0, 10);
    const executed = new Date(row[dateCol] || "");
    if (!Number.isFinite(absTotal) || absTotal <= 0 || !Number.isFinite(fxRate) || fxRate <= 0
      || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(executed.getTime()) || date > localToday()
      || !/^[A-Z]{3}$/.test(currency)) {
      continue;
    }

    const eurAbs = Number((absTotal / fxRate).toFixed(2));
    if (!Number.isFinite(eurAbs) || eurAbs <= 0) continue;

    const type: "DEPOSIT" | "WITHDRAW" = isWithdraw ? "WITHDRAW" : "DEPOSIT";
    const amountEur = type === "WITHDRAW" ? -eurAbs : eurAbs;
    const dateTime = executed.toISOString();
    const baseKey = `${dateTime}|${type}|${eurAbs.toFixed(2)}`;
    const occurrence = (seenCounts.get(baseKey) || 0) + 1;
    seenCounts.set(baseKey, occurrence);

    cashFlows.push({
      id: `revolut-cash:${baseKey}:${occurrence}`,
      date,
      dateTime,
      type,
      rawType,
      amountEur,
      currency: "EUR",
      fxRate,
    });
  }

  cashFlows.sort((a, b) => a.dateTime.localeCompare(b.dateTime));
  return cashFlows;
}

export function parseTradingStatement(text: string): Map<string, { quantity: number; averagePrice: number; trades: ImportedTrade[] }> {
  const [header, ...rows] = parseCsv(text);
  if (!header || rows.length === 0) throw new PurchaseValidationError("El CSV no contiene operaciones");
  const h = header.map(x => x.replace(/^\uFEFF/, "").toLowerCase());
  const column = (pattern: RegExp) => h.findIndex(x => pattern.test(x));
  const tickerCol = column(/ticker|symbol|símbolo|simbolo/);
  const typeCol = column(/^type$|^tipo$|activity/);
  const qtyCol = column(/quantity|cantidad|^shares$|acciones/);
  const totalCol = column(/total amount|importe|^total$/);
  const currencyCol = column(/currency|divisa/);
  const fxCol = column(/fx|cambio/);
  const dateCol = column(/^date$|fecha/);
  const isinCol = column(/^isin$/);
  const nameCol = column(/^name$|company|instrument name|nombre/);
  const exchangeCol = column(/^exchange$|market|bolsa|mercado/);
  if ([tickerCol, typeCol, qtyCol, totalCol, currencyCol, dateCol].some(x => x < 0)) throw new PurchaseValidationError("Importa el Trading Account Statement con fecha, ticker, tipo, cantidad, importe y divisa");
  type StatementEvent =
    | ({ kind: "TRADE" } & ImportedTrade)
    | { kind: "SPLIT"; ticker: string; date: string; executedAt: string; quantity: number };

  const events: StatementEvent[] = [];
  for (const [i, row] of rows.entries()) {
    const type = row[typeCol]?.toUpperCase() || "";
    const isBuy = /BUY|COMPRA/.test(type);
    const isSell = /SELL|VENTA/.test(type);
    const isSplit = /STOCK\s*SPLIT|\bSPLIT\b/.test(type);

    if (!isBuy && !isSell && !isSplit) {
      if (row[tickerCol] && /MERGER|SPIN/.test(type)) {
        throw new PurchaseValidationError(`Acción corporativa en fila ${i + 2}: requiere conciliación antes de importar`);
      }
      continue;
    }

    const ticker = row[tickerCol]?.trim().toUpperCase();
    const quantity = amount(row[qtyCol] || "");
    const date = row[dateCol]?.slice(0, 10);
    const parsedDate = new Date(`${date}T00:00:00Z`);
    const executed = new Date(row[dateCol]);

    if (isSplit) {
      if (!/^[A-Z0-9][A-Z0-9.^_-]{0,39}$/.test(ticker || "") || !Number.isFinite(quantity) || quantity === 0
        || !Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date
        || date > localToday() || !Number.isFinite(executed.getTime())) {
        throw new PurchaseValidationError(`Stock split inválido en fila ${i + 2}`);
      }
      events.push({ kind: "SPLIT", ticker, date, executedAt: executed.toISOString(), quantity });
      continue;
    }

    const total = Math.abs(amount(row[totalCol] || ""));
    const currency = row[currencyCol]?.trim().toUpperCase();
    const fxRate = currency === "EUR" ? 1 : amount(row[fxCol] || "");
    if (!/^[A-Z0-9][A-Z0-9.^_-]{0,39}$/.test(ticker || "") || ![quantity, total, fxRate].every(x => Number.isFinite(x) && x > 0)
      || !Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date || date > localToday() || !/^[A-Z]{3}$/.test(currency || "")) {
      throw new PurchaseValidationError(`Datos inválidos o cambio histórico ausente en fila ${i + 2}`);
    }
    if (!Number.isFinite(executed.getTime())) throw new PurchaseValidationError(`Fecha inválida en fila ${i + 2}`);
    const isin = row[isinCol]?.trim().toUpperCase() || undefined;
    if (isin && !/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(isin)) throw new PurchaseValidationError(`ISIN inválido en fila ${i + 2}`);
    events.push({
      kind: "TRADE", ticker, date, executedAt: executed.toISOString(), type: isSell ? "SELL" : "BUY",
      quantity, totalEur: total / fxRate, currency, fxRate,
      isin, name: row[nameCol]?.trim() || undefined, exchange: row[exchangeCol]?.trim() || undefined,
    });
  }
  const hasTrades = events.some(e => e.kind === "TRADE");
  if (!hasTrades) throw new PurchaseValidationError("No se encontraron compras o ventas");
  events.sort((a, b) => a.executedAt.localeCompare(b.executedAt));
  const positions = new Map<string, { quantity: number; averagePrice: number; trades: ImportedTrade[] }>();
  for (const ev of events) {
    const p = positions.get(ev.ticker) || { quantity: 0, averagePrice: 0, trades: [] };
    if (ev.kind === "SPLIT") {
      if (p.quantity <= 1e-10) {
        throw new PurchaseValidationError(`El extracto contiene un split de ${ev.ticker} sin compras previas; importa el historial completo`);
      }
      const nextQty = p.quantity + ev.quantity;
      if (nextQty <= 1e-10) {
        throw new PurchaseValidationError(`Split inválido para ${ev.ticker}: la cantidad resultante no es positiva`);
      }
      const totalCost = p.quantity * p.averagePrice;
      p.quantity = nextQty;
      p.averagePrice = totalCost / nextQty;
      positions.set(ev.ticker, p);
      continue;
    }
    if (ev.isin && p.trades.some(t => t.isin && t.isin !== ev.isin)) {
      throw new PurchaseValidationError(`El ticker ${ev.ticker} corresponde a varios ISIN; revisa el extracto`);
    }
    if (ev.type === "SELL") {
      if (ev.quantity > p.quantity + 1e-9) throw new PurchaseValidationError(`El extracto no contiene las compras previas de ${ev.ticker}; importa el historial completo`);
      p.quantity = Math.max(0, p.quantity - ev.quantity);
    } else {
      p.averagePrice = (p.quantity * p.averagePrice + ev.totalEur) / (p.quantity + ev.quantity);
      p.quantity += ev.quantity;
    }
    const { kind: _kind, ...trade } = ev;
    void _kind;
    p.trades.push(trade); positions.set(ev.ticker, p);
  }
  return positions;
}
