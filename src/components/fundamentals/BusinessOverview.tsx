"use client";

import type { CompanyProfile } from "@/types/fundamentals";

export default function BusinessOverview({ profile, retrievedAt }: { profile: CompanyProfile; retrievedAt?: string }) {
  const description = profile.businessDescription?.trim();
  const safeWebsite = profile.website && /^https?:\/\//i.test(profile.website) ? profile.website : null;
  // A literal excerpt, never a generated claim about products or a moat.
  const excerpt = description ? description.match(/^.*?[.!?](?:\s|$)/)?.[0]?.trim() || description.slice(0, 260) : null;
  return <section aria-label="Entender el negocio" className="rounded-xl border border-white/10 p-4 space-y-3">
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-sm font-semibold">Cómo gana dinero</h2>
      <span className="text-[10px] text-zinc-500">Descripción del proveedor</span>
    </div>
    <p className="text-xs text-zinc-300 leading-relaxed line-clamp-3">{excerpt || "Descripción del negocio no disponible en la fuente integrada."}</p>
    <details className="text-xs">
      <summary className="cursor-pointer text-sky-200">Entender el negocio</summary>
      <dl className="mt-3 space-y-3 text-zinc-400 leading-relaxed">
        <div><dt className="font-medium text-zinc-200">Qué vende y a quién</dt><dd className="mt-1">{description || "No disponible."}</dd></div>
        <div><dt className="font-medium text-zinc-200">De dónde salen los ingresos</dt><dd className="mt-1">Actividad: {profile.industry} · Sector: {profile.sector}. Desglose por segmentos y geografías: no disponible en la fuente integrada.</dd></div>
        <div><dt className="font-medium text-zinc-200">Qué necesita para funcionar</dt><dd className="mt-1">Sin ficha operativa verificada. La inversión publicada puede consultarse en Solidez y caja; no permite deducir por sí sola las dependencias del negocio.</dd></div>
        <div><dt className="font-medium text-zinc-200">Con quién compite</dt><dd className="mt-1">Consulta la muestra de industria en Negocio. Compartir industria no demuestra competencia directa ni ventaja competitiva.</dd></div>
      </dl>
      <details className="mt-3 text-[11px] text-zinc-500">
        <summary className="cursor-pointer">Fuentes</summary>
        <p className="mt-2">Descripción y clasificación: Yahoo Finance / yfinance, sin traducción ni síntesis generada.{retrievedAt && ` Consultado ${new Date(retrievedAt).toLocaleString("es-ES")}.`}</p>
        {safeWebsite && <a href={safeWebsite} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-sky-300 hover:underline">Web de la empresa →</a>}
      </details>
    </details>
  </section>;
}
