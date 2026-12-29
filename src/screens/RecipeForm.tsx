import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { UNITS, UNIT_CODES, unitInfo, parseAmount, formatAmount, type Unit } from '../../shared/units.js';
import { references, formatErrors, RecipeSchema, createId, type Ingredient, type Recipe } from '../../shared/recipe.js';
import { sameTag, TAG_GROUPS } from '../../shared/tags.js';
import { StepText } from '../components/StepText.js';
import { storage } from '../lib/api.js';
import { useStore } from '../lib/store.js';

interface IngredientDraft { id: string; name: string; amount: string; initialAmount: number | null; initialText: string; unit: Unit }
interface StepDraft { key: string; phase: 'prep' | 'cook'; title: string; text: string; hours: string; minutes: string; seconds: string }
interface Draft {
  id: string; title: string; description: string; servings: string; notes: string; tags: string;
  ingredients: IngredientDraft[]; steps: StepDraft[];
}

const splitTags = (text: string) => text.split(',').map((e) => e.trim()).filter(Boolean);

const emptyIngredient = (list: IngredientDraft[]): IngredientDraft => {
  const highest = Math.max(0, ...list.map((m) => (/^\d+$/.test(m.id) ? Number(m.id) : 0)));
  return { id: String(highest + 1).padStart(4, '0'), name: '', amount: '', initialAmount: null, initialText: '', unit: '' };
};
const emptyStep = (phase: StepDraft['phase']): StepDraft => ({ key: createId(), phase, title: '', text: '', hours: '', minutes: '', seconds: '' });

function toDraft(t?: Recipe): Draft {
  if (!t) return { id: createId(), title: '', description: '', servings: '4', notes: '', tags: '', ingredients: [emptyIngredient([])], steps: [emptyStep('cook')] };
  const y = (n: number) => (n ? String(n) : '');
  return {
    ...t,
    servings: String(t.servings),
    tags: t.tags.join(', '),
    ingredients: t.ingredients.map((m) => {
      const formatted = m.amount === null ? '' : amountForInput(m.amount, m.unit);
      return { ...m, amount: formatted, initialAmount: m.amount, initialText: formatted };
    }),
    steps: t.steps.map((a) => ({
      key: createId(), phase: a.phase, title: a.title, text: a.text,
      hours: y(Math.floor((a.duration ?? 0) / 3600)), minutes: y(Math.floor(((a.duration ?? 0) % 3600) / 60)), seconds: y((a.duration ?? 0) % 60),
    })),
  };
}

/** "½" when the fraction is exact, otherwise a decimal: the input never shows a rounded value */
function amountForInput(n: number, b: Unit): string {
  const formatted = formatAmount(n, b);
  const parsed = parseAmount(formatted);
  return parsed && Math.abs(parsed - n) < 0.001 ? formatted : String(Math.round(n * 1000) / 1000).replace('.', ',');
}

function parseDraft(t: Draft): { recipe?: Recipe; errors: string[] } {
  const errors: string[] = [];
  const used = new Set(t.steps.flatMap((a) => references(a.text)));
  const ingredients = t.ingredients.filter((m) => m.name.trim() || m.amount.trim() || used.has(m.id)).map((m, i) => {
    const amount = m.amount === m.initialText ? m.initialAmount : parseAmount(m.amount);
    if (amount === undefined) errors.push(`Malzeme ${i + 1}: "${m.amount}" miktarı anlaşılmadı. 1,5 veya 1/2 gibi yaz.`);
    return { id: m.id, name: m.name, amount: amount ?? null, unit: m.unit };
  });
  const steps = t.steps.filter((a) => a.text.trim() || a.title.trim()).map((a) => {
    const duration = Number(a.hours || 0) * 3600 + Number(a.minutes || 0) * 60 + Number(a.seconds || 0);
    return { phase: a.phase, title: a.title, text: a.text, duration: duration || null };
  });
  const s = RecipeSchema.safeParse({
    id: t.id, title: t.title, description: t.description, servings: Number(t.servings), notes: t.notes,
    tags: splitTags(t.tags), ingredients, steps,
  });
  if (!s.success) errors.push(...formatErrors(s.error));
  return s.success && !errors.length ? { recipe: s.data, errors } : { errors };
}

function move<T>(list: T[], i: number, direction: -1 | 1): T[] {
  const j = i + direction;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j]!, next[i]!];
  return next;
}

export function RecipeForm() {
  const { id } = useParams();
  const { recipes } = useStore();
  // Set by the import screen; nothing is stored until the user saves
  const state = useLocation().state as { recipe?: Recipe; fromAi?: boolean } | null;
  const imported = state?.recipe;
  const recipe = recipes.find((t) => t.id === id);
  if (id && !recipe) return <main className="empty"><h1>Tarif bulunamadı</h1><Link to="/" className="button">Tariflere dön</Link></main>;
  if (!id) return <Content key={imported?.id ?? 'new'} recipe={imported} isNew fromAi={state?.fromAi} />;
  return <Content key={id} recipe={recipe} />;
}

function Content({ recipe, isNew = false, fromAi = false }: { recipe: Recipe | undefined; isNew?: boolean; fromAi?: boolean | undefined }) {
  const { save } = useStore();
  const navigate = useNavigate();
  const draftKey = `draft:${recipe?.id ?? 'new'}`;
  const [savedDraft] = useState(() => storage.read<Draft | null>(draftKey, null));
  const [t, setT] = useState<Draft>(() => savedDraft ?? toDraft(recipe));
  const [restored, setRestored] = useState(savedDraft !== null);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const dirty = useRef(savedDraft !== null);
  const textBoxes = useRef(new Map<string, HTMLTextAreaElement>());
  const errorBox = useRef<HTMLDivElement>(null);

  // Keep the draft if the phone closes the tab
  useEffect(() => { if (dirty.current) storage.write(draftKey, t); }, [t, draftKey]);
  useEffect(() => { if (errors.length) errorBox.current?.scrollIntoView({ block: 'center' }); }, [errors]);

  const update = (d: Partial<Draft> | ((t: Draft) => Partial<Draft>)) => {
    dirty.current = true;
    setT((o) => ({ ...o, ...(typeof d === 'function' ? d(o) : d) }));
  };
  const ingredient = (i: number, d: Partial<IngredientDraft>) => update((o) => ({ ingredients: o.ingredients.map((m, j) => (j === i ? { ...m, ...d } : m)) }));
  const step = (i: number, d: Partial<StepDraft>) => update((o) => ({ steps: o.steps.map((a, j) => (j === i ? { ...a, ...d } : a)) }));

  const removeIngredient = (i: number) => {
    const m = t.ingredients[i]!;
    if (t.steps.some((a) => references(a.text).includes(m.id))) {
      return alert(`"${m.name}" bir adımda kullanılıyor. Önce adımın metninden {${m.id}} ifadesini çıkar.`);
    }
    update({ ingredients: t.ingredients.filter((_, j) => j !== i) });
  };

  const insertReference = (i: number, ingredientId: string) => {
    const a = t.steps[i]!;
    const box = textBoxes.current.get(a.key);
    const start = box?.selectionStart ?? a.text.length;
    const last = box?.selectionEnd ?? start;
    const before = a.text.slice(0, start);
    const insertion = `${before && !/\s$/.test(before) ? ' ' : ''}{${ingredientId}} `;
    step(i, { text: before + insertion + a.text.slice(last).replace(/^ /, '') });
    requestAnimationFrame(() => {
      box?.focus();
      box?.setSelectionRange(start + insertion.length, start + insertion.length);
    });
  };

  const preview: Ingredient[] = t.ingredients.map((m) => ({ id: m.id, name: m.name, unit: m.unit, amount: parseAmount(m.amount) ?? null }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const s = parseDraft(t);
    setErrors(s.errors);
    if (!s.recipe) return;
    setSaving(true);
    try {
      await save(s.recipe);
      storage.remove(draftKey);
      void navigate(`/recipes/${s.recipe.id}`, { replace: true });
    } catch (h) {
      setErrors([(h as Error).message]);
      setSaving(false);
    }
  };

  const cancel = () => {
    if (dirty.current && !confirm('Değişiklikler kaydedilmeden silinsin mi?')) return;
    storage.remove(draftKey);
    void navigate(recipe && !isNew ? `/recipes/${recipe.id}` : '/', { replace: true });
  };

  return (
    <main>
      <form onSubmit={submit} noValidate>
        <header className="bar">
          <h1>{isNew ? 'Yeni tarif' : 'Tarifi düzenle'}</h1>
          <button type="button" className="button plain" onClick={cancel}>Vazgeç</button>
        </header>
        {restored && (
          <p className="notice">
            Kaydedilmemiş değişikliklerin geri yüklendi.{' '}
            <button type="button" className="button" onClick={() => { dirty.current = false; storage.remove(draftKey); setT(toDraft(recipe)); setRestored(false); }}>Baştan başla</button>
          </p>
        )}

        {fromAi && !restored && <p className="notice">Bu tarifi AI okudu. Kaydetmeden önce miktarları ve süreleri kaynakla karşılaştır.</p>}

        <label>Başlık<input value={t.title} onChange={(e) => update({ title: e.target.value })} placeholder="Kuru fasulye" /></label>
        <label>Açıklama<textarea rows={2} value={t.description} onChange={(e) => update({ description: e.target.value })} /></label>
        <label>Porsiyon<input className="short" inputMode="numeric" value={t.servings} onChange={(e) => update({ servings: e.target.value })} /></label>
        <label>Etiketler<input value={t.tags} onChange={(e) => update({ tags: e.target.value })} placeholder="Ana yemek, Tavuk, akşam" /></label>
        <details>
          <summary>Hazır etiketlerden seç</summary>
          {TAG_GROUPS.map((g) => (
            <div key={g.name} className="chips" role="group" aria-label={g.name}>
              {g.tags.map((tag) => {
                const current = splitTags(t.tags);
                const active = current.some((x) => sameTag(x, tag));
                return (
                  <button type="button" key={tag} className="chip" aria-pressed={active}
                    onClick={() => update({ tags: (active ? current.filter((x) => !sameTag(x, tag)) : [...current, tag]).join(', ') })}>{tag}</button>
                );
              })}
            </div>
          ))}
        </details>

        <h2>Malzemeler</h2>
        <p className="hint">Göz kararı malzemelerde miktarı boş bırak.</p>
        {t.ingredients.map((m, i) => (
          <fieldset key={m.id} className="ingredient-row" aria-label={`Malzeme ${i + 1}`}>
            <input className="name" aria-label="Malzeme adı" placeholder="Malzeme" value={m.name} onChange={(e) => ingredient(i, { name: e.target.value })} />
            <input className="amount" aria-label="Miktar" placeholder="Miktar" autoComplete="off" value={m.amount} onChange={(e) => ingredient(i, { amount: e.target.value })} />
            <select aria-label="Birim" value={m.unit} onChange={(e) => ingredient(i, { unit: e.target.value as Unit })}>
              {[false, true].map((foreign) => (
                <optgroup key={String(foreign)} label={foreign ? 'Yabancı ölçüler' : 'Ölçüler'}>
                  {UNIT_CODES.filter((b) => Boolean(unitInfo(b).foreign) === foreign).map((b) => (
                    <option key={b} value={b}>{UNITS[b].name}</option>
                  ))}
                </optgroup>
              ))}
            </select>
            <RowButtons itemLabel="Malzemeyi" i={i} count={t.ingredients.length} move={(y) => update({ ingredients: move(t.ingredients, i, y) })} remove={() => removeIngredient(i)} />
          </fieldset>
        ))}
        <button type="button" className="button" onClick={() => update((o) => ({ ingredients: [...o.ingredients, emptyIngredient(o.ingredients)] }))}>+ Malzeme</button>

        <h2>Adımlar</h2>
        <p className="hint">Islatma, marine etme gibi işleri "Hazırlık" seç. Hazırlık adımları kaydedince başa alınır.</p>
        {t.steps.map((a, i) => (
          <fieldset key={a.key} className="step-row" aria-label={`Adım ${i + 1}`}>
            <div className="bar">
              <div className="chips" role="group" aria-label="Aşama">
                {(['prep', 'cook'] as const).map((s) => (
                  <button type="button" key={s} className="chip" aria-pressed={a.phase === s} onClick={() => step(i, { phase: s })}>{s === 'prep' ? 'Hazırlık' : 'Pişirme'}</button>
                ))}
              </div>
              <RowButtons itemLabel="Adımı" i={i} count={t.steps.length} move={(y) => update({ steps: move(t.steps, i, y) })} remove={() => update({ steps: t.steps.filter((_, j) => j !== i) })} />
            </div>
            <input aria-label="Adım başlığı" placeholder="Kısa başlık (isteğe bağlı)" value={a.title} onChange={(e) => step(i, { title: e.target.value })} />
            <textarea aria-label="Adım metni" rows={3} placeholder="Ne yapılacak?" value={a.text}
              ref={(el) => { if (el) textBoxes.current.set(a.key, el); else textBoxes.current.delete(a.key); }}
              onChange={(e) => step(i, { text: e.target.value })} />
            {t.ingredients.some((m) => m.name.trim()) && (
              <div className="chips" role="group" aria-label="Metne malzeme ekle">
                {t.ingredients.filter((m) => m.name.trim()).map((m) => <button type="button" key={m.id} className="chip" onClick={() => insertReference(i, m.id)}>+ {m.name}</button>)}
              </div>
            )}
            {references(a.text).length > 0 && <div className="preview"><StepText text={a.text} ingredients={preview} view={{ scale: 1, mode: 'original' }} /></div>}
            <div className="duration" role="group" aria-label="Süre">
              <span>Süre</span>
              {([['hours', 'sa'], ['minutes', 'dk'], ['seconds', 'sn']] as const).map(([field, short]) => (
                <label key={field}><input inputMode="numeric" value={a[field]} onChange={(e) => step(i, { [field]: e.target.value.replace(/\D/g, '').slice(0, 3) })} />{short}</label>
              ))}
            </div>
          </fieldset>
        ))}
        <div className="actions">
          <button type="button" className="button" onClick={() => update((o) => ({ steps: [...o.steps, emptyStep('prep')] }))}>+ Hazırlık adımı</button>
          <button type="button" className="button" onClick={() => update((o) => ({ steps: [...o.steps, emptyStep('cook')] }))}>+ Pişirme adımı</button>
        </div>

        <label>Notlar<textarea rows={3} value={t.notes} onChange={(e) => update({ notes: e.target.value })} /></label>
        {errors.length > 0 && <div className="error" role="alert" ref={errorBox}>{errors.map((h) => <p key={h}>{h}</p>)}</div>}
        <button className="button primary wide" disabled={saving}>{saving ? 'Kaydediliyor…' : 'Kaydet'}</button>
      </form>
    </main>
  );
}

function RowButtons({ itemLabel, i, count, move, remove }: { itemLabel: string; i: number; count: number; move(y: -1 | 1): void; remove(): void }) {
  return (
    <div className="row-buttons">
      <button type="button" className="button plain" aria-label={`${itemLabel} yukarı taşı`} disabled={i === 0} onClick={() => move(-1)}>↑</button>
      <button type="button" className="button plain" aria-label={`${itemLabel} aşağı taşı`} disabled={i === count - 1} onClick={() => move(1)}>↓</button>
      <button type="button" className="button plain" aria-label={`${itemLabel} sil`} onClick={remove}>✕</button>
    </div>
  );
}
