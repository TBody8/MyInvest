import Link from "next/link";

export default function NotFound() {
  return (
    <div className="min-h-screen bg-[#04060a] text-zinc-100 flex flex-col items-center justify-center p-4 font-mono select-none">
      <div className="p-8 rounded-2xl bg-[#080b11]/80 border border-white/[0.08] backdrop-blur-md text-center max-w-sm space-y-4">
        <span className="text-3xl font-bold text-sky-400">404</span>
        <h2 className="text-sm font-semibold text-white">Página no encontrada</h2>
        <p className="text-xs text-zinc-400 font-sans">
          La ruta que intentas consultar no existe o ha sido reubicada.
        </p>
        <Link
          href="/"
          className="inline-block px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-xs font-bold text-white transition-colors"
        >
          Volver al Inicio
        </Link>
      </div>
    </div>
  );
}
