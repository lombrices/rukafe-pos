import { useState } from 'react';
import { CalendarDays, Download } from 'lucide-react';
import type { DashboardOverview } from '@rukafe/domain/api';
import { fmtDay, WEEKDAYS } from '@rukafe/domain/rules/dates';
import { MAX_PERIOD_DAYS, rangeDays, type DateRange, type PeriodPreset } from '@rukafe/domain/rules/periods';
import { useDashboard, type DashboardState, type DashboardTab } from '../../application/hooks/useDashboard';
import { useScreenState } from '../../application/session';
import { ErrorBanner, GhostButton, PrimaryButton, ScreenHeader, Segmented, Sheet } from '../components/ui';
import { inputCls } from '../components/form';
import { CartaTab } from './dashboard/CartaTab';
import { InventarioTab } from './dashboard/InventarioTab';
import { Loaded } from './dashboard/parts';
import { ResumenTab } from './dashboard/ResumenTab';

const PERIOD_WORD: Record<PeriodPreset, string> = { hoy: 'hoy', semana: 'esta semana', mes: 'este mes', fechas: 'en estas fechas' };

const rangeText = (r: DateRange) => (r.from === r.to ? fmtDay(r.from) : `${fmtDay(r.from)} a ${fmtDay(r.to)}`);

function headline(d: DashboardState, o?: DashboardOverview) {
  const when = PERIOD_WORD[d.preset];
  if (!o) return { title: 'Dashboard', subtitle: undefined };
  if (!o.star) return { title: `Aún no hay ventas ${when}`, subtitle: undefined };
  const peak = o.byHour.reduce((m, h) => (h.revenue > m.revenue ? h : m), o.byHour[0]);
  const slow = o.slowWeekday == null ? '' : ` El día más flojo es el ${WEEKDAYS[o.slowWeekday].toLowerCase()}.`;
  return { title: `${o.star.name} lidera ${when}`, subtitle: `Venta más fuerte a las ${peak.hour}:00.${slow}` };
}

export function DashboardScreen() {
  const d = useDashboard();
  const { today } = useScreenState();
  const [picking, setPicking] = useState(false);
  const { title, subtitle } = headline(d, d.overview.data);

  const choosePreset = (p: PeriodPreset) => (p === 'fechas' ? setPicking(true) : d.setPreset(p));

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 pt-4 pb-28 sm:pb-8">
      <ScreenHeader
        title={title}
        subtitle={subtitle}
        actions={
          <>
            <Segmented<PeriodPreset>
              id="rango"
              value={d.preset}
              onChange={choosePreset}
              options={[
                { value: 'hoy', label: 'Hoy' },
                { value: 'semana', label: 'Semana' },
                { value: 'mes', label: 'Mes' },
                { value: 'fechas', label: <><CalendarDays size={16} />Fechas</> },
              ]}
            />
            <GhostButton onClick={d.exportSales} disabled={d.exporting} title="Descargar las ventas del período (CSV para Excel)">
              <Download size={18} />
              {d.exporting ? 'Exportando…' : 'Exportar'}
            </GhostButton>
          </>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <Segmented<DashboardTab>
          id="pestana"
          value={d.tab}
          onChange={d.setTab}
          options={[{ value: 'resumen', label: 'Resumen' }, { value: 'carta', label: 'Carta' }, { value: 'inventario', label: 'Inventario' }]}
        />
        <p className="text-sm text-muted tnum">
          {rangeText(d.period)}
          {d.tab === 'resumen' && <> · {d.period.compareLabel} ({rangeText({ from: d.period.compareFrom, to: d.period.compareTo })})</>}
        </p>
      </div>

      <ErrorBanner message={d.exportError} onClose={d.dismissExport} />
      {d.exportCapped && (
        <ErrorBanner message="El archivo trae solo las 10.000 ventas más recientes del período. Elige un rango más corto para exportar todo." onClose={d.dismissExport} />
      )}

      {d.tab === 'resumen' && <Loaded query={d.overview}>{(o) => <ResumenTab d={d} o={o} inv={d.inventory.data} />}</Loaded>}
      {d.tab === 'carta' && <Loaded query={d.menu}>{(m) => <CartaTab m={m} />}</Loaded>}
      {d.tab === 'inventario' && <Loaded query={d.inventory}>{(inv) => <InventarioTab inv={inv} today={today} />}</Loaded>}

      <DatesSheet open={picking} initial={d.preset === 'fechas' ? d.custom : { from: d.period.from, to: d.period.to }} today={today}
        onClose={() => setPicking(false)}
        onApply={(r) => { d.setCustom(r); d.setPreset('fechas'); setPicking(false); }} />
    </div>
  );
}

/** Calendario del filtro "Fechas": desde y hasta, ambos incluidos. */
function DatesSheet({ open, initial, today, onClose, onApply }: {
  open: boolean; initial: DateRange; today: string; onClose: () => void; onApply: (r: DateRange) => void;
}) {
  const [range, setRange] = useState(initial);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) { setWasOpen(open); if (open) setRange(initial); }
  const valid = !!range.from && !!range.to && range.from <= range.to && rangeDays(range) <= MAX_PERIOD_DAYS;
  return (
    <Sheet open={open} onClose={onClose} title="Elegir fechas"
      footer={<PrimaryButton className="w-full" disabled={!valid} onClick={() => onApply(range)}>Ver estas fechas</PrimaryButton>}>
      <div className="grid grid-cols-2 gap-3 pb-2">
        <label className="text-sm font-semibold">Desde
          <input type="date" className={`${inputCls} mt-1`} value={range.from} max={today}
            onChange={(e) => setRange({ ...range, from: e.target.value })} />
        </label>
        <label className="text-sm font-semibold">Hasta
          <input type="date" className={`${inputCls} mt-1`} value={range.to} max={today}
            onChange={(e) => setRange({ ...range, to: e.target.value })} />
        </label>
      </div>
      <p className="text-sm text-muted pb-2">
        {valid ? `${rangeDays(range)} ${rangeDays(range) === 1 ? 'día' : 'días'}. Se compara con la misma cantidad de días justo antes.`
          : `Elige un rango válido de hasta ${MAX_PERIOD_DAYS} días.`}
      </p>
    </Sheet>
  );
}
