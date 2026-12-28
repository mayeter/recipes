import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { matchRecipes, suggestIngredients } from '../../shared/matching.js';
import { formatDuration, prepDuration } from '../../shared/recipe.js';
import { normalizeText } from '../../shared/text.js';
import { storage } from '../lib/api.js';
import { useStore } from '../lib/store.js';

const DEFAULT_STAPLES = ['su', 'tuz', 'karabiber'];
const MAX_SUGGESTIONS = 12;
/** Once something is chosen, leave room for the results on a phone */
const FEWER_SUGGESTIONS = 5;

export function UseIngredients() {
  const { recipes } = useStore();
  const [onHand, setOnHand] = useState<string[]>(() => storage.read('on-hand', []));
  const [staples, setStaples] = useState<string[]>(() => storage.read('staples', DEFAULT_STAPLES));
  const [text, setText] = useState('');

  useEffect(() => { storage.write('on-hand', onHand); }, [onHand]);
  useEffect(() => { storage.write('staples', staples); }, [staples]);

  const results = useMemo(() => matchRecipes(recipes, onHand, staples), [recipes, onHand, staples]);
  const suggestions = useMemo(() => suggestIngredients(recipes, [...onHand, ...staples]), [recipes, onHand, staples]);
  const typed = normalizeText(text.split(',').at(-1)!);
  const shown = suggestions.filter((s) => normalizeText(s).includes(typed)).slice(0, onHand.length && !typed ? FEWER_SUGGESTIONS : MAX_SUGGESTIONS);

  return (
    <main>
      <nav className="bar"><Link to="/" className="button plain">← Tarifler</Link></nav>
      <h1>Elimde ne var?</h1>
      <AddForm label="Malzeme" placeholder="somon, krema" text={text} setText={setText} add={(names) => setOnHand((l) => merge(l, names))} />
      <Chips label="Elimdeki malzemeler" names={onHand} remove={(name) => setOnHand((l) => l.filter((x) => x !== name))} />
      {onHand.length > 1 && <button className="button plain" onClick={() => setOnHand([])}>Hepsini temizle</button>}
      {shown.length > 0 && (
        <>
          <p className="hint">Tariflerindeki malzemeler</p>
          <div className="chips" role="group" aria-label="Öneriler">
            {shown.map((s) => <button key={s} className="chip suggestion" onClick={() => { setOnHand((l) => merge(l, [s])); setText(''); }}>+ {s}</button>)}
          </div>
        </>
      )}
      <Staples staples={staples} setStaples={setStaples} />

      {onHand.length > 0 && (
        <section aria-live="polite">
          <h2>{results.length ? `${results.length} tarif` : 'Uygun tarif yok'}</h2>
          {results.length === 0 && <p>Kayıtlı tariflerinin hiçbiri bu malzemeleri kullanmıyor.</p>}
          <ul className="recipe-list">
            {results.map(({ recipe, used, missing }) => {
              const prep = prepDuration(recipe);
              return (
                <li key={recipe.id}>
                  <Link to={`/recipes/${recipe.id}`}>
                    <h2>{recipe.title}</h2>
                    <div className={missing.length ? 'missing' : 'missing none'}>{missing.length ? `${missing.length} eksik: ${missing.join(', ')}` : 'Her şey var'}</div>
                    <small>
                      Elindekilerden: {used.join(', ')}
                      {prep > 0 && <span className="prep-badge">{formatDuration(prep)} ön hazırlık</span>}
                    </small>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </main>
  );
}

const merge = (list: string[], names: string[]) =>
  names.reduce((l, n) => (l.some((x) => normalizeText(x) === normalizeText(n)) ? l : [...l, n]), list);

function Staples({ staples, setStaples }: { staples: string[]; setStaples(l: string[]): void }) {
  const [text, setText] = useState('');
  return (
    <details>
      <summary>Evde hep var: {staples.join(', ') || 'liste boş'}</summary>
      <p className="hint">Bunlar eksik sayılmaz.</p>
      <Chips label="Evde hep olan malzemeler" names={staples} remove={(name) => setStaples(staples.filter((x) => x !== name))} />
      <AddForm label="Evde hep olan malzeme" placeholder="zeytinyağı" text={text} setText={setText} add={(names) => setStaples(merge(staples, names))} />
    </details>
  );
}

function AddForm({ label, placeholder, text, setText, add }: { label: string; placeholder: string; text: string; setText(t: string): void; add(names: string[]): void }) {
  const submit = (e: FormEvent) => {
    e.preventDefault();
    add(text.split(',').map((n) => n.trim().toLocaleLowerCase('tr')).filter(Boolean));
    setText('');
  };
  return (
    <form className="add-row" onSubmit={submit}>
      <input aria-label={label} placeholder={placeholder} autoComplete="off" autoCapitalize="none" enterKeyHint="done" value={text} onChange={(e) => setText(e.target.value)} />
      <button className="button" disabled={!text.trim()}>Ekle</button>
    </form>
  );
}

function Chips({ label, names, remove }: { label: string; names: string[]; remove(name: string): void }) {
  if (!names.length) return null;
  return (
    <div className="chips" role="group" aria-label={label}>
      {names.map((n) => <button key={n} className="chip" data-on aria-label={`Çıkar: ${n}`} onClick={() => remove(n)}>{n} ✕</button>)}
    </div>
  );
}
