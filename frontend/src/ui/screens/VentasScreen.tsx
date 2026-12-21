// Ventas: acceso directo a las ventas cobradas (ver, revisar y anular) sin pasar por el Dashboard.

import { useState } from 'react';
import { CalendarDays } from 'lucide-react';
import type { PeriodPreset } from '@rukafe/domain/rules/periods';
import { useDashboard } from '../../application/hooks/useDashboard';
import { useMe, useScreenState } from '../../application/session';
import { ScreenHeader, Segmented } from '../components/ui';
import { RecentSales } from './dashboard/ResumenTab';
import { DatesSheet, rangeText } from './DashboardScreen';

export function VentasScreen() {
  const d = useDashboard({ salesOnly: true });
  const { today } = useScreenState();
  const me = useMe();
  const [picking, setPicking] = useState(false);
  const choosePreset = (p: PeriodPreset) => (p === 'fechas' ? setPicking(true) : d.setPreset(p));
  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 pt-4 pb-28 sm:pb-8">
      <ScreenHeader
        title="Ventas"
        subtitle={`${rangeText(d.period)} · Lo cobrado, con productos, mesa, medio de pago y propina.`}
        actions={
          <Segmented<PeriodPreset>
            id="rango-ventas"
            value={d.preset}
            onChange={choosePreset}
            options={[
              { value: 'hoy', label: 'Hoy' },
              { value: 'semana', label: 'Semana' },
              { value: 'mes', label: 'Mes' },
              { value: 'fechas', label: <><CalendarDays size={16} />Fechas</> },
            ]}
          />
        }
      />
      {/* Anular es solo de la dueña (la API también lo exige). */}
      <RecentSales d={d} alwaysOpen canCancel={me.data?.rol === 'dueno'} />
      <DatesSheet open={picking} initial={d.preset === 'fechas' ? d.custom : { from: d.period.from, to: d.period.to }} today={today}
        onClose={() => setPicking(false)}
        onApply={(r) => { d.setCustom(r); d.setPreset('fechas'); setPicking(false); }} />
    </div>
  );
}
