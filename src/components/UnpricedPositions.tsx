"use client";

import { useState } from "react";
import { DashboardData } from "@/types/trading212";

export default function UnpricedPositions({ positions, onResolved }: {
  positions: NonNullable<DashboardData["unpricedPositions"]>;
  onResolved: () => void;
}) {
  const [ticker, setTicker] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Array<{ symbol: string; name: string; exchange: string }>>([]);
  const [selected, setSelected] = useState<{ symbol: string; name: string; currency: string; price: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function search() {
    setBusy(true); setError(""); setSelected(null); setResults([]);
    try {
      const response = await fetch(`/api/ticker/search?q=${encodeURIComponent(query)}`);
      if (!response.ok) throw new Error("No se pudo buscar el instrumento.");
      const data = await response.json();
      setResults(data.results || []);
      if (!data.results?.length) setError("Sin coincidencias. Prueba con el ISIN o el nombre completo.");
    } catch (e) { setError(e instanceof Error ? e.message : "Error de búsqueda"); }
    finally { setBusy(false); }
  }

  async function verify(item: { symbol: string; name: string }) {
    setBusy(true); setError(""); setSelected(null);
    try {
      const response = await fetch(`/api/revolut/instrument?ticker=${encodeURIComponent(item.symbol)}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Sin cotización");
      setSelected({ symbol: item.symbol, name: item.name, currency: data.currency, price: data.price });
    } catch (e) { setError(e instanceof Error ? e.message : "Error de verificación"); }
    finally { setBusy(false); }
  }

  async function save() {
    if (!selected) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/revolut/market-symbol", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticker, symbol: selected.symbol, currency: selected.currency, confirmed: true }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "No se pudo guardar");
      setTicker(""); setSelected(null); setResults([]); onResolved();
    } catch (e) { setError(e instanceof Error ? e.message : "Error al guardar"); }
    finally { setBusy(false); }
  }

  if (!positions.length) return null;
  return (
    <section className="my-3 p-3 rounded-lg border border-amber-500/30 bg-amber-500/10 text-xs text-amber-100 space-y-2" aria-label="Cotizaciones pendientes">
      <p className="font-semibold">Valoración parcial: {positions.length} activo(s) sin cotización</p>
      <p>Los importes, gráficos y métricas excluyen estos activos. Sus compras y cantidades siguen guardadas.</p>
      {positions.map(p => (
        <div key={p.ticker} className="flex flex-wrap items-center gap-2">
          <span>{p.ticker} · {p.name} · {p.quantity} títulos{p.isin ? ` · ISIN ${p.isin}` : ""}{p.exchange ? ` · ${p.exchange}` : ""}{p.currency ? ` · ${p.currency}` : ""}</span>
          <button className="underline" disabled={busy} onClick={() => {
            setTicker(p.ticker); setQuery(p.isin || p.ticker); setSelected(null); setResults([]); setError("");
          }}>Revisar símbolo</button>
        </div>
      ))}
      {ticker && <div className="space-y-2 border-t border-amber-500/20 pt-2">
        <p>Vincular {ticker}: busca por ISIN, nombre o símbolo de Yahoo.</p>
        <div className="flex gap-2">
          <input aria-label="Buscar instrumento pendiente" className="min-w-0 flex-1 bg-black/30 rounded px-2 py-1"
            value={query} disabled={busy} onChange={e => setQuery(e.target.value)} />
          <button disabled={busy || !query.trim()} onClick={search}>{busy ? "Verificando…" : "Buscar"}</button>
        </div>
        {results.map(item => <button key={item.symbol} disabled={busy}
          className="block text-left underline" onClick={() => verify(item)}>
          {item.symbol} · {item.name} · {item.exchange}
        </button>)}
        {selected && <div className="space-y-2">
          <p>{selected.symbol} · {selected.name} · Precio: {selected.price} {selected.currency}</p>
          <p>Comprueba en Revolut que sean el mismo ISIN, clase del fondo y mercado. La divisa de negociación puede diferir de la divisa base del fondo. No se modifican tus operaciones.</p>
          <button disabled={busy} className="rounded border border-amber-400/40 px-2 py-1" onClick={save}>
            Confirmo que es el mismo instrumento y mercado
          </button>
        </div>}
        {error && <p role="alert">{error}</p>}
      </div>}
    </section>
  );
}
