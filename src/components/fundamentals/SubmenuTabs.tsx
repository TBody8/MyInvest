"use client";

import { FundamentalSubmenuTab } from "@/types/fundamentals";

interface SubmenuTabsProps {
  activeTab: FundamentalSubmenuTab;
  onChangeTab: (tab: FundamentalSubmenuTab) => void;
}

const TABS: { id: FundamentalSubmenuTab; label: string }[] = [
  { id: "summary", label: "Resumen" },
  { id: "business", label: "Negocio" },
  { id: "strength", label: "Solidez y caja" },
  { id: "valuation", label: "Valoración" },
  { id: "thesis", label: "Mi tesis" },
];

export default function SubmenuTabs({
  activeTab,
  onChangeTab,
}: SubmenuTabsProps) {
  return (
    <div className="relative border-b border-white/[0.07]">
      <div
        role="tablist"
        aria-label="Secciones de fundamentales"
        className="flex items-center gap-5 sm:gap-6 overflow-x-auto no-scrollbar pr-8 sm:pr-0"
      >
        {TABS.map((tab) => {
          const isActive = activeTab === tab.id;

          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onChangeTab(tab.id)}
              className={`relative pb-2.5 pt-1 text-xs sm:text-[13px] font-sans font-medium whitespace-nowrap shrink-0 border-b-2 -mb-px transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 focus-visible:rounded-t ${
                isActive
                  ? "border-sky-400 text-white"
                  : "border-transparent text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Máscara lateral derecha en móvil para indicar scroll horizontal */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-[#080b11] to-transparent sm:hidden"
      />
    </div>
  );
}
