'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import logo from '../../src/assets/logo-blanco.png';
import { Spinner } from '../../src/ui/components/ui';

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/v1/auth/login', {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: form.get('email'), password: form.get('password') }),
      });
      if (!response.ok) throw new Error(response.status === 401 ? 'Correo o contraseña incorrectos' : 'No se pudo iniciar sesión');
      router.replace('/vender');
      router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo iniciar sesión'); }
    finally { setLoading(false); }
  }

  return <main className="min-h-screen grid place-items-center bg-forest px-4 text-ink font-sans">
    <form onSubmit={submit} className="w-full max-w-sm space-y-5">
      <div className="flex items-center justify-center gap-2.5 pb-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logo.src} alt="Ruka.fe" className="h-9" /><span className="text-forest-300 text-sm">Neltume</span>
      </div>
      <div className="rounded-3xl bg-card p-8 shadow-lg space-y-5">
      <h1 className="text-2xl font-extrabold tracking-tight">Abrir la caja</h1>
      <label className="block text-sm font-semibold">Correo
        <input name="email" type="email" autoComplete="username" required className="mt-2 w-full rounded-xl border border-line bg-page px-3 py-3" />
      </label>
      <label className="block text-sm font-semibold">Contraseña
        <input name="password" type="password" autoComplete="current-password" required className="mt-2 w-full rounded-xl border border-line bg-page px-3 py-3" />
      </label>
      {error && <p role="alert" className="text-tomato">{error}</p>}
      <button disabled={loading} aria-busy={loading || undefined} className="w-full min-h-[52px] rounded-2xl bg-copper hover:bg-copper-600 px-4 font-bold text-white disabled:opacity-70 disabled:cursor-wait flex items-center justify-center gap-2">
        {loading ? <><Spinner size={20} /> Ingresando…</> : 'Ingresar'}
      </button>
      </div>
    </form>
  </main>;
}
