import { Link } from 'react-router';
import type { Step, Recipe } from '../../shared/recipe.js';
import { formatDuration } from '../../shared/recipe.js';
import { remainingSeconds, formatClock } from '../../shared/timer.js';
import { useTimers } from '../lib/timers.js';

export function StepTimer({ recipe, step }: { recipe: Recipe; step: Step }) {
  const y = useTimers();
  if (!step.duration) return null;
  const id = `${recipe.id}:${step.order}`;
  const z = y.list.find((x) => x.id === id);
  const name = step.title || `${recipe.title}, ${step.order}. adım`;
  const start = () => y.start({ id, recipeId: recipe.id, name, total: step.duration! });

  if (!z) return <button className="button timer" onClick={start}>▶ {formatDuration(step.duration)} başlat</button>;
  if (z.done) return <button className="button timer done" onClick={() => y.dismiss(id)}>Süre doldu, sustur</button>;
  return (
    <div className="timer-row">
      <output className="countdown">{formatClock(remainingSeconds(z, y.now))}</output>
      {z.endsAt !== null
        ? <button className="button" onClick={() => y.pause(id)}>Duraklat</button>
        : <button className="button" onClick={start}>Sürdür</button>}
      <button className="button plain" onClick={() => y.dismiss(id)}>Sıfırla</button>
    </div>
  );
}

/** Active timers stay visible at the bottom of every screen */
export function TimerBar() {
  const y = useTimers();
  if (!y.list.length) return null;
  return (
    <aside className="timer-bar" aria-label="Zamanlayıcılar">
      {y.list.map((z) => (
        <div key={z.id} className={z.done ? 'timer-chip done' : 'timer-chip'} role={z.done ? 'alert' : undefined}>
          <Link to={`/recipes/${z.recipeId}`}>
            <b>{z.done ? 'Bitti' : formatClock(remainingSeconds(z, y.now))}</b> {z.name}
          </Link>
          {z.done ? <button className="button" onClick={() => y.dismiss(z.id)}>Sustur</button> : (
            <>
              {z.endsAt !== null
                ? <button className="button plain" aria-label={`Duraklat: ${z.name}`} onClick={() => y.pause(z.id)}>Duraklat</button>
                : <button className="button plain" aria-label={`Sürdür: ${z.name}`} onClick={() => y.start(z)}>Sürdür</button>}
              <button className="button plain" aria-label={`İptal et: ${z.name}`} onClick={() => y.dismiss(z.id)}>✕</button>
            </>
          )}
        </div>
      ))}
    </aside>
  );
}
