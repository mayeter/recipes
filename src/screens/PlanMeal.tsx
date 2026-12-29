import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { matchRecipes, type Match } from '../../shared/matching.js';
import { formatMoment, localDate, scaleRecipe, startTimes } from '../../shared/planning.js';
import { createId, formatDuration, prepDuration } from '../../shared/recipe.js';
import { storage } from '../lib/api.js';
import { readStaples } from '../lib/staples.js';
import { useStore } from '../lib/store.js';

const DAYS = ['Bugün', 'Yarın', 'Öbür gün'];

export function PlanMeal() {
  const { recipes, inventory, plans, change } = useStore();
  const [day, setDay] = useState(1);
  const [time, setTime] = useState(() => storage.read('meal-time', '19:00'));
  const [people, setPeople] = useState(() => storage.read('meal-people', ''));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { storage.write('meal-time', time); }, [time]);
  useEffect(() => { storage.write('meal-people', people); }, [people]);

  const date = localDate(day);
  const servings = Math.min(100, Number(people)) || null;
  const matches = useMemo(
    () => matchRecipes(recipes.map((r) => scaleRecipe(r, servings ?? r.servings)), inventory, readStaples(), true),
    [recipes, inventory, servings],
  );
  const now = new Date();
  const timed = matches.map((match) => {
    const start = startTimes(match.recipe, date, time);
    return { match, start, late: (start.prep ?? start.cook) < now };
  });
  const sections: [string, typeof timed][] = [
    ['Önceden hazırlık isteyenler', timed.filter((x) => !x.late && prepDuration(x.match.recipe) > 0)],
    ['Diğerleri', timed.filter((x) => !x.late && prepDuration(x.match.recipe) === 0)],
    ['Bu saate yetişmeyebilir', timed.filter((x) => x.late)],
  ];

  const toggle = async (match: Match) => {
    const planned = plans.find((p) => p.recipeId === match.recipe.id && p.date === date);
    setBusy(true);
    setError('');
    try {
      const past = plans.filter((p) => p.date < localDate(-1)).map((p) => p.id);
      await change('plans', planned
        ? { remove: [planned.id, ...past] }
        : { save: [{ id: createId(), recipeId: match.recipe.id, date, time, servings: match.recipe.servings }], remove: past });
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  return (
    <main>
      <nav className="bar">
        <Link to="/" className="button plain">← Tarifler</Link>
        <Link to="/shopping" className="button plain">Alışveriş</Link>
      </nav>
      <h1>{DAYS[day]} ne yesem?</h1>
      <div className="chips" role="group" aria-label="Gün">
        {DAYS.map((name, i) => <button key={name} className="chip" aria-pressed={day === i} onClick={() => setDay(i)}>{name}</button>)}
      </div>
      <div className="plan-options">
        <label>Yemek saati<input type="time" value={time} onChange={(e) => { if (e.target.value) setTime(e.target.value); }} /></label>
        <label>Kaç kişilik<input inputMode="numeric" placeholder="Tarifteki" value={people} onChange={(e) => setPeople(e.target.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 3))} /></label>
      </div>
      <p className="hint">Planladığın yemeğin eksikleri alışveriş listesinde görünür.</p>
      {error && <p className="error" role="alert">{error}</p>}
      {recipes.length === 0 && <p className="empty">Henüz tarifin yok.</p>}

      {sections.filter(([, list]) => list.length).map(([title, list]) => (
        <section key={title}>
          <h2>{title}</h2>
          <ul className="recipe-list">
            {list.map(({ match, start }) => {
              const { recipe, missing, short } = match;
              const prep = prepDuration(recipe);
              const planned = plans.some((p) => p.recipeId === recipe.id && p.date === date);
              return (
                <li key={recipe.id} className="plan-item">
                  <Link to={`/recipes/${recipe.id}?servings=${recipe.servings}`}>
                    <h2>{recipe.title}</h2>
                    <div className={missing.length ? 'missing' : 'missing none'}>{missing.length ? `${missing.length} eksik: ${missing.join(', ')}` : short.length ? 'Eksik yok' : 'Her şey var'}</div>
                    {short.length > 0 && <div>Yetmeyebilir: {short.join(', ')}</div>}
                    <small>
                      {start.prep ? 'Hazırlığa' : 'Pişirmeye'} en geç: {formatMoment(start.prep ?? start.cook, now)}
                      {prep > 0 && <span className="prep-badge">{formatDuration(prep)} ön hazırlık</span>}
                    </small>
                  </Link>
                  <button className={planned ? 'button primary' : 'button'} aria-pressed={planned} aria-label={`${planned ? 'Planlandı' : 'Planla'}: ${recipe.title}`} disabled={busy} onClick={() => void toggle(match)}>{planned ? 'Planlandı ✓' : 'Planla'}</button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </main>
  );
}
