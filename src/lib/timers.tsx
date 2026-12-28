import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { start, pause, tick, type Timer } from '../../shared/timer.js';
import { storage } from './api.js';
import { playBeep, unlockAudio } from './sound.js';

const STORAGE_KEY = 'timers';
const ALARM_INTERVAL = 1600;

interface TimerControls {
  list: Timer[];
  now: number;
  start(z: Pick<Timer, 'id' | 'recipeId' | 'name' | 'total'>): void;
  pause(id: string): void;
  dismiss(id: string): void;
}

const TimersContext = createContext<TimerControls | null>(null);
export const useTimers = () => useContext(TimersContext)!;

export function TimerProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Timer[]>(() => storage.read(STORAGE_KEY, []));
  const [now, setNow] = useState(Date.now);

  useEffect(() => { storage.write(STORAGE_KEY, list); }, [list]);

  const running = list.some((z) => z.endsAt !== null);
  useEffect(() => {
    if (!running) return;
    const update = () => {
      const t = Date.now();
      setNow(t);
      setList((l) => (l.some((z) => z.endsAt !== null && t >= z.endsAt) ? l.map((z) => tick(z, t)) : l));
    };
    update();
    const no = setInterval(update, 250);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(no);
      document.removeEventListener('visibilitychange', update);
    };
  }, [running]);

  // Rings until dismissed
  const ringing = list.some((z) => z.done);
  useEffect(() => {
    if (!ringing) return;
    playBeep();
    const no = setInterval(playBeep, ALARM_INTERVAL);
    return () => clearInterval(no);
  }, [ringing]);

  const controls = useMemo<TimerControls>(() => ({
    list, now,
    start(next) {
      unlockAudio();
      const t = Date.now();
      setNow(t);
      setList((l) => {
        const existing = l.find((z) => z.id === next.id);
        if (existing && !existing.done) return l.map((z) => (z === existing ? start(z, t) : z));
        return [...l.filter((z) => z !== existing), start({ ...next, remaining: next.total, endsAt: null, done: false }, t)];
      });
    },
    pause: (id) => setList((l) => l.map((z) => (z.id === id ? pause(z, Date.now()) : z))),
    dismiss: (id) => setList((l) => l.filter((z) => z.id !== id)),
  }), [list, now]);

  return <TimersContext value={controls}>{children}</TimersContext>;
}
