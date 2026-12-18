'use client';

import { useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { BookOpen, Boxes, LayoutDashboard, LogOut, ShoppingCart } from 'lucide-react';
import { getCatalog, logout } from '../infrastructure/api';
import { ErrorMessage, PageTitle, useMe } from './common';
import { CatalogEditor } from './CatalogEditor';
import { DashboardScreen } from './screens/DashboardScreen';
import { InventoryScreen } from './screens/InventoryScreen';
import { SellScreen } from './screens/SellScreen';

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 3000 } } });
const nav = [
  { path: '/vender', label: 'Vender', icon: ShoppingCart },
  { path: '/carta', label: 'Carta', icon: BookOpen },
  { path: '/inventario', label: 'Inventario', icon: Boxes },
  { path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, owner: true },
];

function CatalogScreen() {
  const catalog = useQuery({ queryKey: ['carta'], queryFn: getCatalog });
  if (catalog.isPending) return <p>Cargando carta…</p>;
  if (catalog.error) return <ErrorMessage error={catalog.error} />;
  return <div><PageTitle title="Carta" detail="Precios, recetas, adicionales y promociones vigentes" /><CatalogEditor catalog={catalog.data} /></div>;
}

function Layout() {
  const pathname = usePathname();
  const router = useRouter();
  const me = useMe();
  const [dark, setDark] = useState(false);
  const signOut = async () => { await logout(); queryClient.clear(); router.replace('/login'); router.refresh(); };
  const visibleNav = nav.filter((item) => !item.owner || me.data?.rol === 'dueno');
  const screen = pathname === '/vender' ? <SellScreen /> : pathname === '/carta' ? <CatalogScreen />
    : pathname === '/inventario' ? <InventoryScreen /> : <DashboardScreen />;
  return <div className={dark ? 'rk-dark' : ''}>
    <div className="min-h-screen bg-page text-ink md:flex">
      <aside className="hidden w-56 shrink-0 bg-forest p-5 text-white md:flex md:flex-col">
        <div className="mb-10 font-display text-2xl font-bold">Ruka.fe <span className="text-sm font-normal text-forest-300">POS</span></div>
        <nav className="space-y-2">{visibleNav.map(({ path, label, icon: Icon }) =>
          <a key={path} href={path} aria-current={pathname === path ? 'page' : undefined}
            className={`flex items-center gap-3 rounded-xl px-3 py-3 font-semibold ${pathname === path ? 'bg-white/20' : 'text-forest-100 hover:bg-white/10'}`}>
            <Icon size={19} />{label}</a>)}</nav>
        <div className="mt-auto space-y-3">{me.data && <p className="text-sm text-forest-100">{me.data.nombre}</p>}
          <button onClick={() => setDark(!dark)} className="block text-sm text-forest-100">{dark ? 'Modo claro' : 'Modo oscuro'}</button>
          <button onClick={signOut} className="flex items-center gap-2 text-sm text-forest-100"><LogOut size={16} /> Cerrar sesión</button></div>
      </aside>
      <main className="mx-auto w-full max-w-7xl p-4 pb-24 md:p-8">{screen}</main>
      <nav className="fixed inset-x-0 bottom-0 grid bg-forest text-white md:hidden" style={{ gridTemplateColumns: `repeat(${visibleNav.length}, minmax(0, 1fr))` }}>{visibleNav.map(({ path, label, icon: Icon }) =>
        <a key={path} href={path} className={`flex min-h-16 flex-col items-center justify-center text-xs ${pathname === path ? 'bg-white/20' : ''}`}>
          <Icon size={20} />{label}</a>)}</nav>
    </div>
  </div>;
}

export function AppShell() { return <QueryClientProvider client={queryClient}><Layout /></QueryClientProvider>; }
