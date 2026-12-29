import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import type { MeasureMode } from '../../shared/units.js';
import { prepDuration, ingredientAmount, formatDuration, type Step, type ViewOptions, type Recipe } from '../../shared/recipe.js';
import { StepText } from '../components/StepText.js';
import { StepTimer } from '../components/Timers.js';
import { storage } from '../lib/api.js';
import { planCooking } from '../../shared/inventory.js';
import { findPlan } from '../../shared/planning.js';
import { useStore } from '../lib/store.js';
import { CookingMode } from './CookingMode.js';

const MODES: [MeasureMode, string][] = [['original', 'Tarifteki gibi'], ['turkish', 'Kaşık, bardak'], ['metric', 'Gram, ml']];

export function RecipeScreen() {
  const { id } = useParams();
  const { recipes } = useStore();
  const recipe = recipes.find((t) => t.id === id);
  if (!recipe) {
    return (
      <main className="empty">
        <h1>Tarif bulunamadı</h1>
        <p>Silinmiş olabilir.</p>
        <Link to="/" className="button">Tariflere dön</Link>
      </main>
    );
  }
  return <Content key={recipe.id} recipe={recipe} />;
}

function Content({ recipe }: { recipe: Recipe }) {
  const { remove, inventory, plans } = useStore();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [mode, setMode] = useState<MeasureMode>(() => storage.read('measure-mode', 'original'));
  const [error, setError] = useState('');

  const requested = Number(params.get('servings'));
  const servings = Number.isInteger(requested) && requested >= 1 && requested <= 100 ? requested : recipe.servings;
  const view: ViewOptions = { scale: servings / recipe.servings, mode };
  const prep = recipe.steps.filter((a) => a.phase === 'prep');
  const cook = recipe.steps.filter((a) => a.phase === 'cook');
  const prepTime = prepDuration(recipe);

  const setView = (changes: Record<string, string | null>, push = false) =>
    setParams((p) => {
      const next = new URLSearchParams(p);
      for (const [k, v] of Object.entries(changes)) v === null ? next.delete(k) : next.set(k, v);
      return next;
    }, { replace: !push });
  const setServings = (n: number) => setView({ servings: String(n) });

  const cooked = `/recipes/${recipe.id}/cooked?servings=${servings}`;
  const finish = () => {
    if (planCooking(recipe, 1, inventory).length || findPlan(plans, recipe.id)) void navigate(cooked, { replace: true });
    else setView({ step: null });
  };

  const stepNumber = Number(params.get('step'));
  if (params.has('step') && recipe.steps[stepNumber - 1]) {
    return <CookingMode recipe={recipe} view={view} order={stepNumber} setOrder={(n) => setView({ step: String(n) })} close={() => setView({ step: null })} finish={finish} />;
  }

  const steps = (title: string, list: Step[]) => list.length > 0 && (
    <section>
      <h2>{title}</h2>
      <ol className="steps">
        {list.map((a) => (
          <li key={a.order} value={a.order}>
            {a.title && <h3>{a.title}</h3>}
            <StepText text={a.text} ingredients={recipe.ingredients} view={view} />
            <StepTimer recipe={recipe} step={a} />
          </li>
        ))}
      </ol>
    </section>
  );

  return (
    <main>
      <nav className="bar">
        <Link to="/" className="button plain">← Tarifler</Link>
        <Link to={`/recipes/${recipe.id}/edit`} className="button plain">Düzenle</Link>
      </nav>
      <h1>{recipe.title}</h1>
      {recipe.description && <p className="description">{recipe.description}</p>}
      {recipe.tags.length > 0 && <p className="tags">{recipe.tags.join(', ')}</p>}
      {prepTime > 0 && <p className="notice"><strong>{formatDuration(prepTime)} önceden başla.</strong> Bu tarifin ön hazırlığı var.</p>}

      {recipe.steps.length > 0 && (
        <div className="actions">
          {prep.length > 0 && <button className="button" onClick={() => setView({ step: '1' }, true)}>Hazırlığa başla</button>}
          {cook.length > 0 && <button className="button primary" onClick={() => setView({ step: String(cook[0]!.order) }, true)}>Pişirmeye başla</button>}
        </div>
      )}

      <section>
        <div className="bar">
          <h2>Malzemeler</h2>
          <div className="servings" role="group" aria-label="Porsiyon">
            <button className="button" aria-label="Porsiyonu azalt" disabled={servings <= 1} onClick={() => setServings(servings - 1)}>−</button>
            <output>{servings} porsiyon</output>
            <button className="button" aria-label="Porsiyonu artır" disabled={servings >= 100} onClick={() => setServings(servings + 1)}>+</button>
          </div>
        </div>
        <ul className="ingredients">
          {recipe.ingredients.map((m) => (
            <li key={m.id}><span>{m.name}</span><b>{ingredientAmount(m, view)}</b></li>
          ))}
        </ul>
        <div className="chips" role="group" aria-label="Ölçü birimleri">
          {MODES.map(([k, name]) => (
            <button key={k} className="chip" aria-pressed={mode === k} onClick={() => { setMode(k); storage.write('measure-mode', k); }}>{name}</button>
          ))}
        </div>
      </section>

      {steps('Hazırlık', prep)}
      {steps('Pişirme', cook)}
      {recipe.notes && <section><h2>Notlar</h2><p className="notes">{recipe.notes}</p></section>}

      {inventory.length > 0 && <Link to={cooked} className="button wide">Pişirdim, mutfaktan düş</Link>}

      {error && <p className="error" role="alert">{error}</p>}
      <button className="button danger" onClick={async () => {
        if (!confirm(`"${recipe.title}" kalıcı olarak silinsin mi?`)) return;
        try {
          await remove(recipe.id);
          void navigate('/', { replace: true });
        } catch (e) {
          setError((e as Error).message);
        }
      }}>Tarifi sil</button>
    </main>
  );
}
