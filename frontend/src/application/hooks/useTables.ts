'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { addTable, removeTable } from '../../infrastructure/api';
import { errorText, useIsOwner } from '../session';

/** Agregar y quitar mesas (solo el dueño). Quitar desactiva la mesa: sus ventas pasadas se conservan. */
export function useTables() {
  const client = useQueryClient();
  const canEdit = useIsOwner();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true); setError(null);
    try { await action(); return true; }
    catch (e) { setError(errorText(e)); return false; }
    finally { setBusy(false); await client.invalidateQueries({ queryKey: ['mesas'] }); }
  };
  return {
    canEdit, busy, error, clearError: () => setError(null),
    add: () => run(addTable),
    remove: (id: string) => run(() => removeTable(id)),
  };
}
