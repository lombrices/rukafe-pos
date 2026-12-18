import { useMemo, useState } from 'react';
import type { PhotoTag } from '../../domain/types';
import { addDays, parseYmd, weekdayMon0, ymd } from '../../domain/rules/dates';
import { generateIdeas, planWeek, reminders, type Idea } from '../../domain/rules/suggestions';
import * as uc from '../usecases';
import { useStore } from '../store';

export const TAGS: { id: PhotoTag; name: string }[] = [
  { id: 'apertura', name: 'Apertura' },
  { id: 'producto', name: 'Producto' },
  { id: 'ambiente', name: 'Ambiente' },
  { id: 'promo', name: 'Promo' },
];

export function usePublications() {
  const { state, apply, today } = useStore();
  const [weekOffset, setWeekOffset] = useState(0);

  const weekStart = useMemo(() => {
    const t = parseYmd(today);
    return ymd(addDays(t, -weekdayMon0(t) + weekOffset * 7));
  }, [today, weekOffset]);

  const week = useMemo(
    () => planWeek(state.slots, state.photos, state.pause, weekStart, new Date()),
    [state.slots, state.photos, state.pause, weekStart],
  );

  const ideas = useMemo(() => generateIdeas(state, today), [state, today]);
  const notes = useMemo(() => reminders(state, today), [state, today]);
  const scheduledIdeaIds = new Set(state.slots.filter((s) => s.date).map((s) => s.id.replace(/^sl-/, '').replace(/-\d{4}-\d{2}-\d{2}$/, '')));

  return {
    today,
    weekStart,
    weekOffset,
    setWeekOffset,
    week,
    ideas,
    notes,
    photos: state.photos,
    pause: state.pause,
    weatherC: state.weatherC,
    isScheduled: (idea: Idea) => scheduledIdeaIds.has(idea.id),
    toggleSkip: (slotId: string, date: string) => apply((s) => uc.toggleSkip(s, slotId, date)),
    pinPhoto: (slotId: string, date: string, photoId?: string) => apply((s) => uc.pinPhoto(s, slotId, date, photoId)),
    setPause: (active: boolean, until?: string) => apply((s) => uc.setPause(s, active, until)),
    addPhoto: (title: string, tag: PhotoTag, src: string) => apply((s) => uc.addPhoto(s, { title, tag, src })),
    retagPhoto: (id: string, tag: PhotoTag) => apply((s) => uc.retagPhoto(s, id, tag)),
    removePhoto: (id: string) => apply((s) => uc.removePhoto(s, id)),
    updateSlotText: (id: string, text: string) => apply((s) => uc.updateSlotText(s, id, text)),
    scheduleIdea: (idea: Idea, text: string, date: string, time: string, kind: 'historia' | 'post') =>
      apply((s) => uc.scheduleIdea(s, idea, text, date, time, kind)),
    setWeather: (c: number) => apply((s) => uc.setWeather(s, c)),
  };
}
