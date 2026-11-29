"use client";

import { useState, useEffect, useRef, useId } from "react";
import { Search, X, Loader2 } from "lucide-react";

interface SearchResultItem {
  symbol: string;
  name: string;
  exchange: string;
}

interface TickerSearchBarProps {
  currentTicker?: string | null;
  onSelectTicker: (ticker: string) => void;
}

export default function TickerSearchBar({
  currentTicker,
  onSelectTicker,
}: TickerSearchBarProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(-1);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();

  // Búsqueda con debounce
  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsLoading(true);
      try {
        const res = await fetch(
          `/api/ticker/search?q=${encodeURIComponent(query.trim())}`,
          { signal: controller.signal }
        );
        if (res.ok && !controller.signal.aborted) {
          const data = await res.json();
          setResults(data.results || []);
          setIsOpen(true);
          setSelectedIndex(-1);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          console.error("Error al buscar tickers:", err);
        }
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }, 220);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  // Cerrar al hacer clic fuera
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSelect = (symbol: string) => {
    onSelectTicker(symbol);
    setQuery("");
    setResults([]);
    setIsOpen(false);
    setSelectedIndex(-1);
    inputRef.current?.blur();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen || results.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) => (prev < results.length - 1 ? prev + 1 : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) => (prev > 0 ? prev - 1 : results.length - 1));
    } else if (e.key === "Enter" && selectedIndex >= 0) {
      e.preventDefault();
      handleSelect(results[selectedIndex].symbol);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setIsOpen(false);
    }
  };

  const isExpanded = isOpen && results.length > 0;

  return (
    <div ref={containerRef} className="relative w-full z-40">
      <div className="relative flex items-center">
        <div className="absolute left-3.5 text-zinc-400 pointer-events-none flex items-center">
          {isLoading ? (
            <Loader2 className="w-4 h-4 animate-spin motion-reduce:animate-none text-sky-400" aria-hidden="true" />
          ) : (
            <Search className="w-4 h-4" aria-hidden="true" />
          )}
        </div>

        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={isExpanded}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={
            isExpanded && selectedIndex >= 0
              ? `${listboxId}-option-${selectedIndex}`
              : undefined
          }
          aria-label="Buscar empresa o ticker"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!isOpen && e.target.value) setIsOpen(true);
          }}
          onFocus={() => {
            if (results.length > 0) setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Buscar empresa o ticker (ej. NVDA, AAPL, ITX.MC)"
          className="w-full pl-10 pr-9 py-2.5 bg-[#0e131f]/70 border border-white/[0.08] hover:border-white/[0.14] focus:border-sky-400/50 rounded-xl text-xs sm:text-sm font-sans text-white placeholder-zinc-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
        />

        {query && (
          <button
            type="button"
            aria-label="Limpiar búsqueda"
            onClick={() => {
              setQuery("");
              setResults([]);
              setIsOpen(false);
              setSelectedIndex(-1);
              inputRef.current?.focus();
            }}
            className="absolute right-2.5 p-1 rounded-md text-zinc-400 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {isExpanded && (
        <div
          id={listboxId}
          role="listbox"
          aria-label="Resultados de búsqueda"
          className="absolute left-0 right-0 mt-1.5 bg-[#0e131f] border border-white/[0.1] rounded-xl shadow-2xl overflow-hidden z-50 max-h-72 overflow-y-auto divide-y divide-white/[0.06]"
        >
          <div className="px-3.5 py-2 text-[11px] font-sans font-medium text-zinc-400 bg-white/[0.02]">
            Resultados del mercado
          </div>

          {results.map((item, idx) => {
            const isSelected = idx === selectedIndex;
            const isCurrent =
              !!currentTicker &&
              item.symbol.toUpperCase() === currentTicker.toUpperCase();
            const logoUrl = `https://assets.parqet.com/logos/symbol/${item.symbol}`;

            return (
              <button
                key={`${item.symbol}-${idx}`}
                id={`${listboxId}-option-${idx}`}
                type="button"
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setSelectedIndex(idx)}
                onClick={() => handleSelect(item.symbol)}
                className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-400/70 ${
                  isSelected ? "bg-white/[0.08]" : "hover:bg-white/[0.04]"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-white/[0.05] border border-white/[0.07] overflow-hidden shrink-0 flex items-center justify-center p-1">
                    <img
                      src={logoUrl}
                      alt=""
                      className="w-full h-full object-contain"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = "none";
                      }}
                    />
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-xs text-white tabular-nums">
                        {item.symbol}
                      </span>
                      {isCurrent && (
                        <span className="text-[11px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 font-sans font-medium">
                          Actual
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-zinc-400 font-sans truncate block">
                      {item.name}
                    </span>
                  </div>
                </div>

                <span className="text-[11px] px-2 py-0.5 rounded bg-white/[0.04] text-zinc-400 font-mono shrink-0 border border-white/[0.07]">
                  {item.exchange || "MKT"}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
