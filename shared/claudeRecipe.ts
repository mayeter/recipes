import { UNIT_ALIASES, parseAmount, type Unit } from './units.js';
import { createId, formatDuration } from './recipe.js';
import { normalizeText } from './text.js';

const ARTIFACT_TYPE = 'application/vnd.ant.recipe';
type Raw = Record<string, unknown>;

const isObject = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);
const list = (x: unknown): Raw[] => (Array.isArray(x) ? x.filter(isObject) : []);
const str = (x: unknown) => (typeof x === 'string' ? x : '');

/** Waiting that is worth doing ahead of time, e.g. soaking beans or marinating meat */
const WAITING = /islat|marin|beklet|dinlendir|soak|chill/;
const OVERNIGHT = /aksamdan|bir gece|overnight/;
const MIN_WAIT = 30 * 60;

/**
 * Converts a recipe made by Claude's recipe widget to our input format, either the
 * bare recipe or the published artifact around it. Returns null for anything else.
 */
export function fromClaudeRecipe(input: unknown): Raw | null {
  if (!isObject(input)) return null;
  let raw: Raw = input;
  if (input.type === ARTIFACT_TYPE) {
    try {
      const content = typeof input.content === 'string' ? JSON.parse(input.content) : input.content;
      if (!isObject(content)) return null;
      raw = content;
    } catch {
      return null;
    }
  }
  if (raw !== input ? !Array.isArray(raw.ingredients) : !('base_servings' in raw)) return null;

  const ids = new Map<string, string>();
  const ingredients = list(raw.ingredients).map((m, i) => {
    const id = String(i + 1).padStart(4, '0');
    ids.set(String(m.id), id);
    return { id, ...readIngredient(m) };
  });

  const steps = list(raw.steps).map((s) => {
    const seconds = Math.round(Number(s.timer_seconds ?? 0));
    const duration = seconds > 0 ? seconds : null;
    return { title: str(s.title), text: readStepText(str(s.content), duration, ids), duration };
  });
  const lastWait = steps.findLastIndex((s) => {
    const text = normalizeText(`${s.title} ${s.text}`);
    return OVERNIGHT.test(text) || (WAITING.test(text) && (s.duration ?? 0) >= MIN_WAIT);
  });

  return {
    id: createId(),
    title: str(raw.title),
    description: str(raw.description),
    servings: Math.max(1, Math.round(Number(raw.base_servings) || 4)),
    notes: Array.isArray(raw.notes) ? raw.notes.map(str).join('\n') : str(raw.notes),
    ingredients,
    // Everything up to the last long wait has to happen ahead of time, unless nothing follows it
    steps: steps.map((s, i) => ({ ...s, phase: i <= lastWait && lastWait < steps.length - 1 ? 'prep' : 'cook' })),
  };
}

function readIngredient(m: Raw): { name: string; amount: number | null; unit: Unit } {
  const name = str(m.name).trim();
  const amount = parseAmount(String(m.amount ?? '')) ?? null;
  const rawUnit = str(m.unit).trim();
  if (rawUnit) {
    const unit = UNIT_ALIASES.get(normalizeText(rawUnit).replaceAll('_', ' '));
    // Keep a unit we do not know as part of the name instead of dropping it
    return unit === undefined ? { name: `${rawUnit} ${name}`, amount, unit: '' } : { name, amount, unit };
  }
  // The widget has no unit for cloves or glasses, so they lead the name: "diş sarımsak"
  if (amount !== null) {
    const words = name.split(/\s+/);
    for (const n of [2, 1]) {
      const unit = UNIT_ALIASES.get(normalizeText(words.slice(0, n).join(' ')));
      if (unit && words.length > n) return { name: words.slice(n).join(' '), amount, unit };
    }
  }
  return { name, amount, unit: '' };
}

function readStepText(content: string, duration: number | null, ids: Map<string, string>): string {
  return content
    // The timer button already shows the duration
    .replace(/\s*\(\s*\{timer\}\s*\)/g, '')
    .replace(/\{timer\}/g, duration ? formatDuration(duration) : '')
    .replace(/\{([A-Za-z0-9_-]+)\}/g, (all, id: string) => (ids.has(id) ? `{${ids.get(id)}}` : all))
    .trim();
}
