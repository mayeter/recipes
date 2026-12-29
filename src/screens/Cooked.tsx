import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { planCooking, type Use } from '../../shared/inventory.js';
import { findPlan } from '../../shared/planning.js';
import type { Recipe } from '../../shared/recipe.js';
import { useStore } from '../lib/store.js';
import { amountText } from './Kitchen.js';

type Choice = 'deduct' | 'gone' | 'keep';

export function Cooked() {
  const { id } = useParams();
  const recipe = useStore().recipes.find((r) => r.id === id);
  return recipe ? <Content recipe={recipe} /> : <Navigate to="/" replace />;
}

function Content({ recipe }: { recipe: Recipe }) {
  const { inventory, plans, change } = useStore();
  const [plan] = useState(() => findPlan(plans, recipe.id));
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const servings = Number(params.get('servings')) || recipe.servings;
  // Worked out once, so the list does not change under the user's finger
  const [uses] = useState(() => planCooking(recipe, servings / recipe.servings, inventory));
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const choice = (u: Use): Choice => choices[u.item.id] ?? (u.left === null ? 'keep' : u.left === 0 ? 'gone' : 'deduct');
  const back = `/recipes/${recipe.id}?servings=${servings}`;

  const confirm = async () => {
    setBusy(true);
    try {
      if (uses.length) await change('inventory', {
        save: uses.filter((u) => choice(u) === 'deduct').map((u) => ({ ...u.item, amount: u.left })),
        remove: uses.filter((u) => choice(u) === 'gone').map((u) => u.item.id),
      });
      if (plan) await change('plans', { remove: [plan.id] });
      void navigate(uses.length ? '/kitchen' : '/', { replace: true });
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <main>
      <nav className="bar"><Link to={back} replace className="button plain">← Tarif</Link></nav>
      <h1>Afiyet olsun!</h1>
      {uses.length === 0 ? (
        <>
          <p>Bu tarifin malzemeleri mutfak listende yok, düşülecek bir şey de yok.</p>
          {plan
            ? <button className="button primary wide" disabled={busy} onClick={() => void confirm()}>Plandan çıkar</button>
            : <Link to="/kitchen" className="button">Mutfağıma git</Link>}
          {error && <p className="error" role="alert">{error}</p>}
        </>
      ) : (
        <>
          <p>{recipe.title}, {servings} porsiyon. Mutfağından şunlar düşülecek:</p>
          <ul className="kitchen uses">
            {uses.map((u) => {
              const options: [Choice, string][] = [
                ...(u.left ? [['deduct', `${u.approximate ? '≈ ' : ''}${amountText({ ...u.item, amount: u.left })} kaldı`] as [Choice, string]] : []),
                ['gone', 'Bitti'],
                ['keep', u.left === null ? 'Hâlâ var' : 'Düşme'],
              ];
              return (
                <li key={u.item.id}>
                  <div className="bar"><span>{u.item.name}</span><b>{amountText(u.item)}</b></div>
                  <div className="chips" role="group" aria-label={u.item.name}>
                    {options.map(([value, label]) => (
                      <button key={value} className="chip" aria-pressed={choice(u) === value} onClick={() => setChoices((c) => ({ ...c, [u.item.id]: value }))}>{label}</button>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="button primary wide" disabled={busy} onClick={() => void confirm()}>Mutfağı güncelle</button>
        </>
      )}
    </main>
  );
}
