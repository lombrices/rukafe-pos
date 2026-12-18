import { useEffect, useState } from 'react';
import { BookOpen, Boxes, LayoutDashboard, Megaphone, Moon, PanelLeftClose, PanelLeftOpen, RotateCcw, ShoppingCart, Sun, type LucideIcon } from 'lucide-react';
import { useStore } from '../application/store';
import { isExpiringSoon, isLow } from '../domain/rules/inventory';
import { cx } from './components/ui';
import logoBlanco from '../assets/logo-blanco.png';
import { SellScreen } from './screens/SellScreen';
import { InventoryScreen } from './screens/InventoryScreen';
import { PublicationsScreen } from './screens/PublicationsScreen';
import { DashboardScreen } from './screens/DashboardScreen';
import { CartaScreen } from './screens/CartaScreen';

export type ScreenId = 'vender' | 'carta' | 'inventario' | 'publicaciones' | 'dashboard';

const NAV: { id: ScreenId; label: string; icon: LucideIcon }[] = [
  { id: 'vender', label: 'Vender', icon: ShoppingCart },
  { id: 'carta', label: 'Carta', icon: BookOpen },
  { id: 'inventario', label: 'Inventario', icon: Boxes },
  { id: 'publicaciones', label: 'Publicaciones', icon: Megaphone },
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
];

const fromHash = (): ScreenId => {
  const h = location.hash.slice(1);
  return NAV.some((n) => n.id === h) ? (h as ScreenId) : 'vender';
};

/** Enrutamiento por #hash: cada sección tiene su enlace (#vender, #inventario…). */
function useHashScreen() {
  const [screen, setScreen] = useState<ScreenId>(fromHash);
  useEffect(() => {
    const on = () => setScreen(fromHash());
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  const go = (id: ScreenId) => {
    if (location.hash !== `#${id}`) location.hash = id;
    setScreen(id);
  };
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

export function App() {
  const [dark, setDark] = useDarkMode();
  const [wide, setWide] = useWideMenu();
  const [screen, go] = useHashScreen();
  const { state, today, reset } = useStore();
  const alerts = state.ingredients.filter((i) => isLow(i) || isExpiringSoon(i, today)).length;
  const d = new Date().toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' });
  const dateLabel = d.charAt(0).toUpperCase() + d.slice(1);

  return (
    <div className="h-full flex bg-page text-ink font-sans">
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
          {NAV.map(({ id, label, icon: Icon }) => (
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
            title="Vuelve a los datos iniciales"
          >
            <RotateCcw size={16} /> {wide && 'Restablecer datos'}
          </button>
        </div>
      </aside>

      <main className="flex-1 min-h-0 h-full flex flex-col">
        {/* Encabezado móvil */}
        <div className="sm:hidden flex items-center justify-between bg-forest px-4 py-3">
          <Logo />
          <div className="flex">
            <button onClick={() => setDark(!dark)} className="h-11 w-11 grid place-items-center rounded-xl text-forest-300" aria-label={dark ? 'Modo claro' : 'Modo oscuro'}>{dark ? <Sun size={18} /> : <Moon size={18} />}</button>
            <button onClick={reset} className="h-11 w-11 grid place-items-center rounded-xl text-forest-300" aria-label="Restablecer datos"><RotateCcw size={18} /></button>
          </div>
        </div>
        <div className="flex-1 min-h-0">
          {screen === 'vender' && <SellScreen go={go} />}
          {screen === 'carta' && <CartaScreen />}
          {screen === 'inventario' && <InventoryScreen />}
          {screen === 'publicaciones' && <PublicationsScreen />}
          {screen === 'dashboard' && <DashboardScreen />}
        </div>
      </main>

      {/* Barra inferior: móvil */}
      <nav className="sm:hidden fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 bg-forest pb-[env(safe-area-inset-bottom)]">
        {NAV.map(({ id, label, icon: Icon }) => (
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
