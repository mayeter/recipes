export interface Timer {
  /** recipeId:stepOrder */
  id: string;
  recipeId: string;
  name: string;
  total: number;
  /** Seconds left while paused */
  remaining: number;
  /** End time (ms) while running, so the countdown stays right even if the phone sleeps. */
  endsAt: number | null;
  done: boolean;
}

export const remainingSeconds = (z: Timer, now: number) =>
  z.endsAt === null ? z.remaining : Math.max(0, Math.ceil((z.endsAt - now) / 1000));

export const start = (z: Timer, now: number): Timer =>
  z.endsAt !== null || z.done ? z : { ...z, endsAt: now + z.remaining * 1000 };

export const pause = (z: Timer, now: number): Timer =>
  z.endsAt === null ? z : { ...z, remaining: remainingSeconds(z, now), endsAt: null };

export const tick = (z: Timer, now: number): Timer =>
  z.endsAt !== null && now >= z.endsAt ? { ...z, remaining: 0, endsAt: null, done: true } : z;

export function formatClock(totalSeconds: number): string {
  const s = Math.floor(totalSeconds / 3600);
  const pad = (n: number) => n.toString().padStart(2, '0');
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  return `${s ? `${s}:${pad(minutes)}` : minutes}:${pad(totalSeconds % 60)}`;
}
