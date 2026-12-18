'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';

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

  return <main className="min-h-screen grid place-items-center bg-page px-4 text-ink">
    <form onSubmit={submit} className="w-full max-w-sm rounded-2xl bg-card p-8 shadow-lg space-y-5">
      <h1 className="font-display text-3xl font-bold">Ruka.fe POS</h1>
      <p className="text-muted">Ingresa para abrir la caja.</p>
      <label className="block text-sm font-semibold">Correo
        <input name="email" type="email" autoComplete="username" required className="mt-2 w-full rounded-xl border border-line bg-page px-3 py-3" />
      </label>
      <label className="block text-sm font-semibold">Contraseña
        <input name="password" type="password" autoComplete="current-password" required className="mt-2 w-full rounded-xl border border-line bg-page px-3 py-3" />
      </label>
      {error && <p role="alert" className="text-tomato">{error}</p>}
      <button disabled={loading} className="w-full rounded-xl bg-forest px-4 py-3 font-semibold text-white disabled:opacity-50">{loading ? 'Ingresando…' : 'Ingresar'}</button>
    </form>
  </main>;
}
