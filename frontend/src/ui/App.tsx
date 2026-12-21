import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { BookOpen, Boxes, LayoutDashboard, LogOut, Moon, PanelLeftClose, PanelLeftOpen, Receipt, ShoppingCart, Sun, type LucideIcon } from 'lucide-react';
import { isExpiringSoon, isLow } from '@rukafe/domain/rules/inventory';
import { ScreenStateProvider, useMe, useScreenState } from '../application/session';
import { getIngredients, logout } from '../infrastructure/api';
import { ActivityIndicator, cx } from './components/ui';
import logo from '../assets/logo-blanco.png';
import { SellScreen } from './screens/SellScreen';
import { InventoryScreen } from './screens/InventoryScreen';
import { DashboardScreen } from './screens/DashboardScreen';
import { CartaScreen } from './screens/CartaScreen';
import { VentasScreen } from './screens/VentasScreen';

const logoBlanco = typeof logo === 'string' ? logo : logo.src;

export type ScreenId = 'vender' | 'ventas' | 'carta' | 'inventario' | 'dashboard';

/** Publicaciones sigue en pausa: no aparece en el menú. Dashboard es solo para el dueño. */
const NAV: { id: ScreenId; label: string; icon: LucideIcon; owner?: boolean }[] = [
  { id: 'vender', label: 'Vender', icon: ShoppingCart },
  { id: 'ventas', label: 'Ventas', icon: Receipt },
  { id: 'carta', label: 'Carta', icon: BookOpen },
  { id: 'inventario', label: 'Inventario', icon: Boxes },
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, owner: true },
];

/** Cada sección es una ruta de Next.js (/vender, /carta…); el cambio es instantáneo, sin recargar. */
function useScreen() {
  const pathname = usePathname();
  const router = useRouter();
  const screen = (NAV.find((n) => `/${n.id}` === pathname)?.id ?? 'vender');
  const go = (id: ScreenId) => { if (pathname !== `/${id}`) router.push(`/${id}`); };
  return [screen, go] as const;
}

/** Logo real de Ruka.fe (wordmark blanco sobre negro, como en su perfil). */
function Logo({ compact, place = true }: { compact?: boolean; place?: boolean }) {
  return compact ? (
    <span className="grid h-12 w-14 place-items-center" aria-label="Ruka.fe">
      <img src={logoBlanco} alt="" className="w-12" />
    </span>
  ) : (
    <div className="flex items-center gap-2.5">
      <img src={logoBlanco} alt="Ruka.fe" className="h-7" />
      {place && <span className="text-[13px] text-forest-300 leading-tight">Neltume</span>}
    </div>
  );
}

const DARK_KEY = 'rukafe-modo-oscuro';

/** Modo claro por defecto; el oscuro solo se activa a mano y se recuerda en este equipo. */
function useDarkMode() {
  const [dark, setDark] = useState(() => {
    try { return localStorage.getItem(DARK_KEY) === '1'; } catch { return false; }
  });
  useEffect(() => {
    document.documentElement.classList.toggle('rk-dark', dark);
    try { localStorage.setItem(DARK_KEY, dark ? '1' : '0'); } catch { /* sin almacenamiento */ }
  }, [dark]);
  return [dark, setDark] as const;
}

const WIDE_KEY = 'rukafe-menu-expandido';

/** Menú lateral expandido (íconos y nombres) o achicado (solo íconos). Se recuerda en el equipo. */
function useWideMenu() {
  const [wide, setWide] = useState(() => {
    try {
      const v = localStorage.getItem(WIDE_KEY);
      if (v) return v === '1';
    } catch { /* sin almacenamiento */ }
    return window.innerWidth >= 1280;
  });
  useEffect(() => {
    try { localStorage.setItem(WIDE_KEY, wide ? '1' : '0'); } catch { /* sin almacenamiento */ }
  }, [wide]);
  return [wide, setWide] as const;
}

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 15_000 } } });

export function App() {
  return <QueryClientProvider client={queryClient}><ScreenStateProvider><Shell /></ScreenStateProvider></QueryClientProvider>;
}

function Shell() {
  const [dark, setDark] = useDarkMode();
  const [wide, setWide] = useWideMenu();
  const [screen, go] = useScreen();
  const router = useRouter();
  const { today } = useScreenState();
  const me = useMe();
  const ingredients = useQuery({ queryKey: ['inventario'], queryFn: getIngredients, refetchInterval: 30_000 });
  const alerts = (ingredients.data ?? []).filter((i) => i.active && (isLow(i) || isExpiringSoon(i, today))).length;
  const nav = NAV.filter((n) => !n.owner || me.data?.rol === 'dueno');
  const reset = async () => { await logout(); queryClient.clear(); router.replace('/login'); router.refresh(); };
  const d = new Date().toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' });
  const dateLabel = d.charAt(0).toUpperCase() + d.slice(1);

  return (
    <div className="h-full flex bg-page text-ink font-sans">
      <ActivityIndicator />
      {/* Barra lateral: tablet y escritorio */}
      <aside className={cx('hidden sm:flex shrink-0 flex-col bg-forest text-forest-100 gap-6 transition-[width]', wide ? 'w-[232px] p-4' : 'w-[92px] p-3')}>
        <div className={cx('flex items-center pt-1', wide ? 'justify-between px-1' : 'flex-col gap-3')}>
          <Logo compact={!wide} place={false} />
          <button
            onClick={() => setWide(!wide)}
            className="h-11 w-11 grid place-items-center rounded-xl text-forest-300 hover:bg-white/10"
            aria-label={wide ? 'Achicar menú' : 'Expandir menú'}
            title={wide ? 'Achicar menú' : 'Expandir menú'}
          >
            {wide ? <PanelLeftClose size={20} /> : <PanelLeftOpen size={20} />}
          </button>
        </div>
        <nav className="flex flex-col gap-1.5">
          {nav.map(({ id, label, icon: Icon }) => (
            <a
              key={id}
              href={`#${id}`}
              onClick={(e) => { e.preventDefault(); go(id); }}
              aria-current={screen === id ? 'page' : undefined}
              title={label}
              className={cx(
                'relative min-h-[60px] rounded-2xl flex items-center font-semibold',
                wide ? 'flex-row gap-3 justify-start px-4 text-base' : 'flex-col justify-center text-[12px]',
                screen === id ? 'bg-white/[.12] text-white shadow-[inset_3px_0_0_#C86D51]' : 'text-forest-100/80 hover:bg-white/[.06] hover:text-white',
              )}
            >
              <Icon size={24} />
              <span className={wide ? '' : 'mt-1'}>{label}</span>
              {id === 'inventario' && alerts > 0 && (
                <span className={cx('grid h-6 min-w-6 px-1.5 place-items-center rounded-full bg-tomato text-white text-[12px]', wide ? 'ml-auto' : 'absolute top-1 right-1.5')}>{alerts}</span>
              )}
            </a>
          ))}
        </nav>
        <div className="mt-auto space-y-2">
          {wide && <div className="text-[13px] text-forest-300 px-1">{dateLabel}</div>}
          <button
            onClick={() => setDark(!dark)}
            aria-pressed={dark}
            title={dark ? 'Modo claro' : 'Modo oscuro'}
            className="w-full min-h-[44px] rounded-xl text-sm text-forest-300 hover:bg-white/10 flex items-center justify-center gap-2"
          >
            {dark ? <Sun size={16} /> : <Moon size={16} />} {wide && (dark ? 'Modo claro' : 'Modo oscuro')}
          </button>
          <button
            onClick={reset}
            className="w-full min-h-[44px] rounded-xl text-sm text-forest-300 hover:bg-white/10 flex items-center justify-center gap-2"
            title={me.data ? `Cerrar sesión de ${me.data.nombre}` : 'Cerrar sesión'}
          >
            <LogOut size={16} /> {wide && 'Cerrar sesión'}
          </button>
        </div>
      </aside>

      <main className="flex-1 min-h-0 h-full flex flex-col">
        {/* Encabezado móvil */}
        <div className="sm:hidden flex items-center justify-between bg-forest px-4 py-3">
          <Logo />
          <div className="flex">
            <button onClick={() => setDark(!dark)} className="h-11 w-11 grid place-items-center rounded-xl text-forest-300" aria-label={dark ? 'Modo claro' : 'Modo oscuro'}>{dark ? <Sun size={18} /> : <Moon size={18} />}</button>
            <button onClick={reset} className="h-11 w-11 grid place-items-center rounded-xl text-forest-300" aria-label="Cerrar sesión"><LogOut size={18} /></button>
          </div>
        </div>
        <div className="flex-1 min-h-0">
          {screen === 'vender' && <SellScreen go={go} />}
          {screen === 'ventas' && <VentasScreen />}
          {screen === 'carta' && <CartaScreen />}
          {screen === 'inventario' && <InventoryScreen />}
          {screen === 'dashboard' && <DashboardScreen />}
        </div>
      </main>

      {/* Barra inferior: móvil */}
      <nav className="sm:hidden fixed inset-x-0 bottom-0 z-40 grid bg-forest pb-[env(safe-area-inset-bottom)]" style={{ gridTemplateColumns: `repeat(${nav.length}, minmax(0, 1fr))` }}>
        {nav.map(({ id, label, icon: Icon }) => (
          <a
            key={id}
            href={`#${id}`}
            onClick={(e) => { e.preventDefault(); go(id); }}
            aria-current={screen === id ? 'page' : undefined}
            className={cx('relative min-h-[68px] flex flex-col items-center justify-center gap-1 text-[11px] font-semibold', screen === id ? 'text-white' : 'text-forest-300')}
          >
            <span className={cx('grid h-8 w-12 place-items-center rounded-full', screen === id && 'bg-copper text-white')}><Icon size={22} /></span>
            {label}
            {id === 'inventario' && alerts > 0 && (
              <span className="absolute top-1.5 right-[22%] grid h-5 min-w-5 px-1 place-items-center rounded-full bg-tomato text-white text-[11px]">{alerts}</span>
            )}
          </a>
        ))}
      </nav>
    </div>
  );
}
