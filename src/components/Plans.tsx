import { useState } from 'react';
import { Link } from 'react-router';
import { formatMoment, startTimes, upcomingPlans } from '../../shared/planning.js';
import { useStore } from '../lib/store.js';

/** Planned meals with the latest times to start */
export function Plans() {
  const { plans, recipes, change } = useStore();
  const [error, setError] = useState('');
  const planned = upcomingPlans(plans, recipes);
  if (!planned.length) return null;
  return (
    <>
      <ul className="plans" aria-label="Planlanan yemekler">
        {planned.map(({ plan, recipe }) => {
          const { prep, cook } = startTimes(recipe, plan.date, plan.time);
          return (
            <li key={plan.id}>
              <Link to={`/recipes/${recipe.id}?servings=${plan.servings}`}>
                <strong>{recipe.title}</strong>
                <small>Sofrada: {formatMoment(new Date(`${plan.date}T${plan.time}`))}</small>
                {prep && <small><b>Hazırlığa en geç: {formatMoment(prep)}</b></small>}
                <small>Pişirmeye en geç: {formatMoment(cook)}</small>
              </Link>
              <button className="button plain" aria-label={`Plandan çıkar: ${recipe.title}`} onClick={() => change('plans', { remove: [plan.id] }).catch((e: Error) => setError(e.message))}>✕</button>
            </li>
          );
        })}
      </ul>
      {error && <p className="error" role="alert">{error}</p>}
    </>
  );
}
