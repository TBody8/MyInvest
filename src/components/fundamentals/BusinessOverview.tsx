"use client";

import { useState } from "react";
import { ExternalLink, ChevronDown, ChevronUp } from "lucide-react";
import type { CompanyProfile } from "@/types/fundamentals";
import { formatShortDateEs } from "@/lib/fundamentalFormat";

interface BusinessOverviewProps {
  profile: CompanyProfile;
  retrievedAt?: string;
}

export default function BusinessOverview({
  profile,
  retrievedAt,
}: BusinessOverviewProps) {
  const [expanded, setExpanded] = useState(false);

  const description = profile.businessDescription?.trim();
  const safeWebsite =
    profile.website && /^https?:\/\//i.test(profile.website)
      ? profile.website
      : null;
  const isLong = !!description && description.length > 240;

  return (
    <section
      aria-label="Descripción del negocio"
      className="rounded-xl border border-white/[0.07] bg-[#0e131f]/70 p-4 sm:p-5 space-y-3"
    >
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h2 className="text-sm font-sans font-semibold text-white">
          Sobre el negocio
        </h2>
        <div className="flex items-center gap-2 text-[11px] font-sans text-zinc-400 flex-wrap">
          {profile.sector && <span>{profile.sector}</span>}
          {profile.sector && profile.industry && (
            <span aria-hidden="true" className="text-zinc-500">
              ·
            </span>
          )}
          {profile.industry && (
            <span className="text-zinc-300">{profile.industry}</span>
          )}
        </div>
      </div>

      {description ? (
        <div className="space-y-2">
          <p
            className={`text-xs sm:text-[13px] font-sans text-zinc-300 leading-relaxed ${
              !expanded && isLong ? "line-clamp-4" : ""
            }`}
          >
            {description}
          </p>

          {isLong && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={expanded}
              className="inline-flex items-center gap-1 text-xs font-sans font-medium text-sky-400 hover:text-sky-300 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 rounded"
            >
              <span>{expanded ? "Mostrar menos" : "Leer más"}</span>
              {expanded ? (
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          )}
        </div>
      ) : (
        <p className="text-xs font-sans text-zinc-400 leading-relaxed">
          Descripción del negocio no disponible en el proveedor actual.
        </p>
      )}

      <div className="pt-2.5 border-t border-white/[0.06] flex items-center justify-between gap-3 flex-wrap text-[11px] font-sans text-zinc-400">
        <span>
          Fuente: Yahoo Finance
          {retrievedAt ? ` · ${formatShortDateEs(retrievedAt)}` : ""}
        </span>

        {safeWebsite && (
          <a
            href={safeWebsite}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 rounded"
          >
            <span>Web oficial</span>
            <ExternalLink className="w-3 h-3" aria-hidden="true" />
          </a>
        )}
      </div>
    </section>
  );
}
