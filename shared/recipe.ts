import { z } from 'zod';
import { UNIT_CODES, unitInfo, formatAmount, adaptMeasure, type Unit, type MeasureMode } from './units.js';
import { fromClaudeRecipe } from './claudeRecipe.js';
import { normalizeText } from './text.js';

z.config(z.locales.tr());

/** crypto.randomUUID needs HTTPS; this also works over plain HTTP on a local network */
export function createId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
}

export const IngredientSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/, 'Malzeme kimliği harf, rakam, - ve _ içerebilir'),
  name: z.string().trim().min(1, 'Malzeme adı boş olamaz').max(200),
  amount: z.number().positive('Miktar sıfırdan büyük olmalı').max(100000).nullable().default(null),
  unit: z.enum(UNIT_CODES as [Unit, ...Unit[]], 'Bilinmeyen birim').default(''),
});

export const StepSchema = z.object({
  order: z.number().int().optional(),
  phase: z.enum(['prep', 'cook']).default('cook'),
  title: z.string().trim().max(200).default(''),
  text: z.string().trim().min(1, 'Adım metni boş olamaz').max(5000),
  /** Seconds */
  duration: z.number().int().positive().max(7 * 86400).nullable().default(null),
});

const REFERENCE = /\{([A-Za-z0-9_-]+)\}/g;

export const RecipeSchema = z
  .object({
    id: z.string().regex(/^[A-Za-z0-9_-]{1,60}$/).default(createId),
    title: z.string().trim().min(1, 'Başlık boş olamaz').max(200),
    description: z.string().trim().max(2000).default(''),
    servings: z.number().int().min(1, 'Porsiyon en az 1 olmalı').max(100).default(4),
    notes: z.string().trim().max(10000).default(''),
    tags: z.array(z.string().trim().min(1).max(50)).max(30).default([]),
    ingredients: z.array(IngredientSchema).max(200),
    steps: z.array(StepSchema).max(200),
  })
  .superRefine((t, ctx) => {
    const ids = new Set<string>();
    t.ingredients.forEach((m, i) => {
      if (ids.has(m.id)) ctx.addIssue({ code: 'custom', path: ['ingredients', i], message: `"${m.id}" kimliği iki kez kullanılmış` });
      ids.add(m.id);
    });
    t.steps.forEach((a, i) => {
      for (const [, id] of a.text.matchAll(REFERENCE)) {
        if (!ids.has(id!)) ctx.addIssue({ code: 'custom', path: ['steps', i], message: `Adımda geçen {${id}} malzeme listesinde yok` });
      }
    });
  })
  .transform((t) => ({
    ...t,
    tags: normalizeTags(t.tags),
    steps: sortSteps(t.steps),
  }));

export type Recipe = z.output<typeof RecipeSchema>;
export type Ingredient = z.output<typeof IngredientSchema>;
export type Step = Recipe['steps'][number];

/** Prep steps always come first; "order" is renumbered from 1 on save. */
function sortSteps(steps: z.output<typeof StepSchema>[]) {
  return steps
    .map((a, i) => ({ a, key: a.order ?? i + 1 }))
    .sort((x, y) => Number(x.a.phase === 'cook') - Number(y.a.phase === 'cook') || x.key - y.key)
    .map(({ a }, i) => ({ ...a, order: i + 1 }));
}

function normalizeTags(tags: string[]) {
  const seen = new Map<string, string>();
  for (const e of tags) if (!seen.has(normalizeText(e))) seen.set(normalizeText(e), e);
  return [...seen.values()];
}

export function formatErrors(error: z.ZodError): string[] {
  const names: Record<string, string> = {
    ingredients: 'Malzeme', steps: 'Adım', title: 'Başlık', servings: 'Porsiyon', tags: 'Etiket', notes: 'Notlar', description: 'Açıklama',
  };
  return error.issues.map((s) => {
    const [field, index] = s.path;
    const location = [names[String(field)], typeof index === 'number' ? index + 1 : ''].filter(Boolean).join(' ');
    return location ? `${location}: ${s.message}` : s.message;
  });
}

export interface ViewOptions {
  /** target servings / base servings */
  scale: number;
  mode: MeasureMode;
}

/** "≈ 125 g", "1 yk", "½"; empty when the ingredient has no amount */
export function ingredientAmount(m: Ingredient, { scale, mode }: ViewOptions): string {
  if (m.amount === null) return '';
  const o = adaptMeasure(m.amount * scale, m.unit, m.name, mode);
  return [o.approximate && '≈', formatAmount(o.amount, o.unit), unitInfo(o.unit).short].filter(Boolean).join(' ');
}

export type Part = { kind: 'text'; text: string } | { kind: 'ingredient'; text: string };

/** "Tavada {0002} ısıt" -> [Tavada ][1 yk zeytinyağı][ ısıt] */
export function stepParts(text: string, ingredients: Ingredient[], view: ViewOptions): Part[] {
  const parts: Part[] = [];
  let last = 0;
  for (const e of text.matchAll(REFERENCE)) {
    const m = ingredients.find((x) => x.id === e[1]);
    if (!m) continue;
    if (e.index > last) parts.push({ kind: 'text', text: text.slice(last, e.index) });
    parts.push({ kind: 'ingredient', text: [ingredientAmount(m, view), m.name].filter(Boolean).join(' ') });
    last = e.index + e[0].length;
  }
  if (last < text.length) parts.push({ kind: 'text', text: text.slice(last) });
  return parts;
}

export const references = (text: string) => [...text.matchAll(REFERENCE)].map((e) => e[1]!);

/** Total duration of prep steps, i.e. how far ahead to start */
export const prepDuration = (t: Recipe) =>
  t.steps.reduce((s, a) => s + (a.phase === 'prep' ? (a.duration ?? 0) : 0), 0);

export function formatDuration(totalSeconds: number): string {
  const s = Math.floor(totalSeconds / 3600);
  const d = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [s && `${s} sa`, d && `${d} dk`, seconds && `${seconds} sn`].filter(Boolean).join(' ') || '0 sn';
}

export function searchRecipes(recipes: Recipe[], query: string, tags: string[]): Recipe[] {
  const words = normalizeText(query).split(/\s+/).filter(Boolean);
  return recipes.filter((t) => {
    if (!tags.every((e) => t.tags.some((x) => normalizeText(x) === normalizeText(e)))) return false;
    const text = normalizeText([t.title, t.description, ...t.tags, ...t.ingredients.map((m) => m.name)].join(' '));
    return words.every((k) => text.includes(k));
  });
}

export const exportRecipes = (recipes: Recipe[]) => ({ version: 1, recipes });

/** Reads pasted text: bare JSON, or JSON inside a code block or a chat message. Undefined if there is none. */
export function findJson(text: string): unknown {
  const start = text.search(/[{[]/);
  const end = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'));
  for (const part of [text, text.slice(start, end + 1)]) {
    try {
      const json: unknown = JSON.parse(part);
      if (typeof json === 'object' && json !== null) return json;
    } catch { /* try the next one */ }
  }
  return undefined;
}

/** Accepts a backup file, a plain array of recipes, a single recipe or a recipe made by Claude. */
export function parseImport(json: unknown): { recipes: Recipe[]; errors: string[] } {
  const raw =
    Array.isArray(json) ? json
    : json && typeof json === 'object' && 'recipes' in json && Array.isArray(json.recipes) ? json.recipes
    : [json];
  const recipes: Recipe[] = [];
  const errors: string[] = [];
  const ids = new Set<string>();
  raw.forEach((item: unknown, i) => {
    const h = fromClaudeRecipe(item) ?? item;
    const s = RecipeSchema.safeParse(h);
    const name = h && typeof h === 'object' && 'title' in h && h.title ? `"${String(h.title)}"` : `${i + 1}. tarif`;
    if (!s.success) errors.push(`${name}: ${formatErrors(s.error).join('; ')}`);
    else if (ids.has(s.data.id)) errors.push(`${name}: aynı kimlik dosyada iki kez var`);
    else {
      ids.add(s.data.id);
      recipes.push(s.data);
    }
  });
  return { recipes, errors };
}
