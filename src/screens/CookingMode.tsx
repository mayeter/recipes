import { useEffect } from 'react';
import type { ViewOptions, Recipe } from '../../shared/recipe.js';
import { StepText } from '../components/StepText.js';
import { StepTimer } from '../components/Timers.js';
import { useWakeLock } from '../lib/wakeLock.js';

interface Props {
  recipe: Recipe;
  view: ViewOptions;
  order: number;
  setOrder(n: number): void;
  close(): void;
  finish(): void;
}

export function CookingMode({ recipe, view, order, setOrder, close, finish }: Props) {
  const awake = useWakeLock();
  const step = recipe.steps[order - 1]!;
  const total = recipe.steps.length;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' && order < total) setOrder(order + 1);
      if (e.key === 'ArrowLeft' && order > 1) setOrder(order - 1);
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  useEffect(() => { window.scrollTo(0, 0); }, [order]);

  return (
    <main className="cook">
      <header className="bar">
        <span>{step.phase === 'prep' ? 'Hazırlık' : 'Pişirme'}, adım {order} / {total}</span>
        <button className="button plain" onClick={close}>Kapat</button>
      </header>
      <progress value={order} max={total} aria-label="İlerleme" />
      {!awake && <p className="notice">Bu tarayıcı ekranı açık tutamıyor. Telefonunun otomatik kilit süresini uzatabilirsin.</p>}
      <section aria-live="polite">
        {step.title && <h1>{step.title}</h1>}
        <StepText text={step.text} ingredients={recipe.ingredients} view={view} />
        <StepTimer recipe={recipe} step={step} />
      </section>
      <footer>
        <button className="button" disabled={order === 1} onClick={() => setOrder(order - 1)}>Geri</button>
        {order < total
          ? <button className="button primary" onClick={() => setOrder(order + 1)}>İleri</button>
          : <button className="button primary" onClick={finish}>Bitir</button>}
      </footer>
    </main>
  );
}
