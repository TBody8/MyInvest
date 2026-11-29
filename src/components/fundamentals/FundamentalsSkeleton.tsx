"use client";

import React from "react";

export function HeaderAndTabsSkeleton() {
  return (
    <div className="space-y-5 animate-pulse motion-reduce:animate-none" aria-busy="true" aria-label="Cargando empresa">
      <div className="rounded-xl border border-white/[0.07] bg-[#0e131f]/70 p-4 sm:p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-white/[0.06] shrink-0" />
            <div className="space-y-2">
              <div className="h-5 w-44 rounded bg-white/[0.08]" />
              <div className="h-3.5 w-32 rounded bg-white/[0.05]" />
            </div>
          </div>
          <div className="space-y-2 text-right shrink-0">
            <div className="h-6 w-24 rounded bg-white/[0.08] ml-auto" />
            <div className="h-3.5 w-16 rounded bg-white/[0.05] ml-auto" />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/[0.06]">
          <div className="flex gap-4">
            <div className="h-4 w-24 rounded bg-white/[0.05]" />
            <div className="h-4 w-24 rounded bg-white/[0.05]" />
          </div>
          <div className="h-7 w-48 rounded-lg bg-white/[0.06]" />
        </div>
      </div>

      <div className="flex gap-5 border-b border-white/[0.07] pb-2.5">
        {[64, 58, 92, 74, 56].map((w, i) => (
          <div key={i} className="h-4 rounded bg-white/[0.06]" style={{ width: w }} />
        ))}
      </div>

      <div className="rounded-xl border border-white/[0.07] bg-[#0e131f]/50 p-4 sm:p-5 space-y-4">
        <div className="h-4 w-48 rounded bg-white/[0.07]" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="space-y-2 py-2">
              <div className="h-3 w-32 rounded bg-white/[0.05]" />
              <div className="h-7 w-24 rounded bg-white/[0.08]" />
              <div className="h-3 w-44 rounded bg-white/[0.04]" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function ValuationSkeleton() {
  return (
    <div
      className="rounded-xl border border-white/[0.07] bg-[#0e131f]/50 p-4 sm:p-5 space-y-5 animate-pulse motion-reduce:animate-none min-h-[420px]"
      aria-busy="true"
      aria-label="Cargando valoración"
    >
      <div className="flex items-center justify-between">
        <div className="space-y-1.5">
          <div className="h-4 w-40 rounded bg-white/[0.08]" />
          <div className="h-3 w-56 rounded bg-white/[0.05]" />
        </div>
        <div className="h-4 w-20 rounded bg-white/[0.05]" />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.06] border-y border-white/[0.06] py-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="px-3 py-2 space-y-2">
            <div className="h-3 w-20 rounded bg-white/[0.05]" />
            <div className="h-6 w-16 rounded bg-white/[0.08]" />
          </div>
        ))}
      </div>
      <div className="h-24 rounded-lg bg-white/[0.04]" />
      <div className="space-y-2.5">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-8 rounded bg-white/[0.04]" />
        ))}
      </div>
    </div>
  );
}

export function AnalystReadingSkeleton() {
  return (
    <div
      className="space-y-5 py-2 animate-pulse motion-reduce:animate-none"
      aria-busy="true"
      aria-label="Generando lectura"
    >
      <div className="space-y-2">
        <div className="h-3.5 w-32 rounded bg-white/[0.07]" />
        <div className="h-4 w-full rounded bg-white/[0.06]" />
        <div className="h-4 w-5/6 rounded bg-white/[0.05]" />
      </div>
      {[0, 1, 2].map((i) => (
        <div key={i} className="space-y-2.5 pt-4 border-t border-white/[0.06]">
          <div className="h-3.5 w-28 rounded bg-white/[0.07]" />
          <div className="h-3.5 w-full rounded bg-white/[0.05]" />
          <div className="h-3.5 w-4/5 rounded bg-white/[0.04]" />
          <div className="flex gap-2 pt-1">
            <div className="h-5 w-24 rounded-md bg-white/[0.05]" />
            <div className="h-5 w-20 rounded-md bg-white/[0.05]" />
          </div>
        </div>
      ))}
    </div>
  );
}
