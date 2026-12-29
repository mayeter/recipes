import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import type { InventoryItem } from '../../shared/inventory.js';
import { matchRecipes, suggestIngredients } from '../../shared/matching.js';
import { formatDuration, prepDuration } from '../../shared/recipe.js';
import { normalizeText } from '../../shared/text.js';
import { storage } from '../lib/api.js';
import { useStore } from '../lib/store.js';

const DEFAULT_STAPLES = ['su', 'tuz', 'karabiber'];
const MAX_SUGGESTIONS = 12;
const NOTHING: InventoryItem[] = [];
/** Once something is chosen, leave room for the results on a phone */
const FEWER_SUGGESTIONS = 5;

export function UseIngredients() {
  const { recipes, inventory } = useStore();
  const [onHand, setOnHand] = useState<string[]>(() => storage.read('on-hand', []));
  const [staples, setStaples] = useState<string[]>(() => storage.read('staples', DEFAULT_STAPLES));
  const [withKitchen, setWithKitchen] = useState(() => storage.read('with-kitchen', true));
  const [text, setText] = useState('');

  useEffect(() => { storage.write('with-kitchen', withKitchen); }, [withKitchen]);
  useEffect(() => { storage.write('on-hand', onHand); }, [onHand]);
  useEffect(() => { storage.write('staples', staples); }, [staples]);

  const kitchen = withKitchen ? inventory : NOTHING;
  const results = useMemo(() => {
    // What is typed here is what the user wants to use up, so it has to be in the recipe
    const own = (name: string) => kitchen.some((k) => normalizeText(k.name) === normalizeText(name));
    return matchRecipes(recipes, [...onHand.filter((n) => !own(n)), ...kitchen], staples)
      .filter((r) => !onHand.length || r.used.some((u) => onHand.some((n) => normalizeText(n) === normalizeText(u))));
  }, [recipes, onHand, staples, kitchen]);
  const suggestions = useMemo(() => {
    const names = inventory.map((i) => i.name);
    return [...merge([], names).filter((n) => !merge([], onHand).some((x) => normalizeText(x) === normalizeText(n))), ...suggestIngredients(recipes, [...onHand, ...staples, ...names])];
  }, [recipes, onHand, staples, inventory]);
  const typed = normalizeText(text.split(',').at(-1)!);
  const shown = suggestions.filter((s) => normalizeText(s).includes(typed)).slice(0, onHand.length && !typed ? FEWER_SUGGESTIONS : MAX_SUGGESTIONS);

  return (
    <main>
      <nav className="bar">
        <Link to="/" className="button plain">← Tarifler</Link>
        <Link to="/kitchen" className="button plain">Mutfağım</Link>
      </nav>
      <h1>Ne pişirsem?</h1>
      {inventory.length > 0 && (
        <label className="check"><input type="checkbox" checked={withKitchen} onChange={(e) => setWithKitchen(e.target.checked)} /> Mutfağımdakileri de say ({inventory.length} malzeme)</label>
      )}
      <p className="hint">{kitchen.length ? 'Mutlaka kullanmak istediğin bir şey varsa ekle.' : 'Elindeki malzemeleri ekle.'}</p>
      <AddForm label="Malzeme" placeholder="somon, krema" text={text} setText={setText} add={(names) => setOnHand((l) => merge(l, names))} />
      <Chips label="Elimdeki malzemeler" names={onHand} remove={(name) => setOnHand((l) => l.filter((x) => x !== name))} />
      {onHand.length > 1 && <button className="button plain" onClick={() => setOnHand([])}>Hepsini temizle</button>}
      {shown.length > 0 && (
        <>
                    <div className="chips" role="group" aria-label="Öneriler">
            {shown.map((s) => <button key={s} className="chip suggestion" onClick={() => { setOnHand((l) => merge(l, [s])); setText(''); }}>+ {s}</button>)}
          </div>
        </>
      )}
      <Staples staples={staples} setStaples={setStaples} />

      {onHand.length + kitchen.length > 0 && (
        <section aria-live="polite">
          <h2>{results.length ? `${results.length} tarif` : 'Uygun tarif yok'}</h2>
          {results.length === 0 && <p>Kayıtlı tariflerinin hiçbiri bu malzemeleri kullanmıyor.</p>}
          <ul className="recipe-list">
            {results.map(({ recipe, used, short, missing }) => {
              const prep = prepDuration(recipe);
              return (
                <li key={recipe.id}>
                  <Link to={`/recipes/${recipe.id}`}>
                    <h2>{recipe.title}</h2>
                    <div className={missing.length ? 'missing' : 'missing none'}>{missing.length ? `${missing.length} eksik: ${missing.join(', ')}` : short.length ? 'Eksik yok' : 'Her şey var'}</div>
                    {short.length > 0 && <div>Yetmeyebilir: {short.join(', ')}</div>}
                    <small>
                      Evdekilerden: {used.join(', ')}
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
