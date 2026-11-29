"use client";

import { useState, type FormEvent } from "react";
import { LockKeyhole } from "lucide-react";

export default function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const formData = new FormData(event.currentTarget);
    const resolvedUsername = username || String(formData.get("username") || "");
    const resolvedPassword = password || String(formData.get("password") || "");
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST", headers: { "Content-Type": "application/json" },
        credentials: "same-origin", cache: "no-store",
        body: JSON.stringify({ username: resolvedUsername, password: resolvedPassword, remember }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "No se pudo iniciar sesión.");
      window.location.replace("/");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo iniciar sesión.");
      setBusy(false);
    }
  }

  return <main className="flex min-h-dvh items-center justify-center px-4 py-12">
    <section className="w-full max-w-sm rounded-xl border border-white/10 bg-[#0e131f] p-6 shadow-xl sm:p-8">
      <div className="mb-7 flex h-10 w-10 items-center justify-center rounded-lg border border-sky-400/20 bg-sky-400/10 text-sky-300">
        <LockKeyhole size={20} aria-hidden="true" />
      </div>
      <h1 className="text-2xl font-semibold tracking-tight">Acceder a Mi Cartera</h1>
      <p className="mt-2 text-sm text-zinc-400">Tus inversiones, solo en tus dispositivos.</p>
      <form onSubmit={login} className="mt-7 space-y-4">
        <label className="block text-sm text-zinc-300">Usuario
          <input name="username" autoComplete="username" required maxLength={128} value={username}
            onChange={event => setUsername(event.target.value)}
            className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#080b11] px-3 py-3 text-base text-white outline-none focus:border-sky-400" />
        </label>
        <label className="block text-sm text-zinc-300">Contraseña
          <input name="password" type="password" autoComplete="current-password" required maxLength={256} value={password}
            onChange={event => setPassword(event.target.value)}
            className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#080b11] px-3 py-3 text-base text-white outline-none focus:border-sky-400" />
        </label>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-zinc-300">
          <input name="remember" type="checkbox" checked={remember} onChange={event => setRemember(event.target.checked)}
            className="h-4 w-4 accent-sky-400" />
          Recordar este dispositivo durante 30 días
        </label>
        {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
        <button type="submit" disabled={busy}
          className="w-full rounded-lg bg-sky-400 px-4 py-3 text-sm font-semibold text-[#080b11] hover:bg-sky-300 disabled:opacity-50">
          {busy ? "Entrando…" : "Entrar en mi cartera"}
        </button>
      </form>
      <p className="mt-5 text-xs leading-relaxed text-zinc-500">
        En un dispositivo compartido, desmarca «Recordar este dispositivo» y cierra sesión al terminar.
      </p>
    </section>
  </main>;
}
