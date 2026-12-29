import { z } from 'zod';
import { addItems, planCooking, type InventoryItem } from './inventory.js';
import { matchRecipes, sameIngredient, shoppingNames } from './matching.js';
import { createId, type Recipe } from './recipe.js';
import { normalizeText } from './text.js';

export const PlanSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/),
  recipeId: z.string().max(60),
  /** Local calendar day and time of the meal */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  servings: z.number().int().min(1).max(100),
});
export type Plan = z.output<typeof PlanSchema>;

/** Steps without a duration still take a moment */
const UNTIMED_STEP = 5 * 60;
const ROUND_TO = 5 * 60_000;

/** "2026-12-30" in the local time zone, `days` from now */
export function localDate(days = 0, now = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

/** Latest times to start, counting steps one after another. Prep is null when the recipe has none. */
export function startTimes(recipe: Recipe, date: string, time: string): { prep: Date | null; cook: Date } {
  const work = (phase: 'prep' | 'cook') =>
    recipe.steps.reduce((s, x) => s + (x.phase === phase ? (x.duration ?? UNTIMED_STEP) : 0), 0) * 1000;
  const before = (t: number, ms: number) => new Date(Math.floor((t - ms) / ROUND_TO) * ROUND_TO);
  const cook = before(new Date(`${date}T${time}`).getTime(), work('cook'));
  return { prep: work('prep') ? before(cook.getTime(), work('prep')) : null, cook };
}

/** "bugün 22:30", "yarın 08:00" or "2 Ocak 08:00" */
export function formatMoment(moment: Date, now = new Date()): string {
  const day = localDate(0, moment);
  const names = new Map([[localDate(-1, now), 'dün'], [localDate(0, now), 'bugün'], [localDate(1, now), 'yarın']]);
  const label = names.get(day) ?? moment.toLocaleDateString('tr', { day: 'numeric', month: 'long' });
  return `${label} ${String(moment.getHours()).padStart(2, '0')}:${String(moment.getMinutes()).padStart(2, '0')}`;
}

export const scaleRecipe = (recipe: Recipe, servings: number): Recipe => ({
  ...recipe,
  servings,
  ingredients: recipe.ingredients.map((i) => ({ ...i, amount: i.amount === null ? null : (i.amount * servings) / recipe.servings })),
});

/** Plans from today on whose recipe still exists, soonest first */
export function upcomingPlans(plans: Plan[], recipes: Recipe[], now = new Date()): { plan: Plan; recipe: Recipe }[] {
  return plans
    .filter((p) => p.date >= localDate(0, now))
    .sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))
    .flatMap((plan) => {
      const recipe = recipes.find((r) => r.id === plan.recipeId);
      return recipe ? [{ plan, recipe }] : [];
    });
}

/** The next planned meal with this recipe */
export const findPlan = (plans: Plan[], recipeId: string) =>
  plans.filter((p) => p.recipeId === recipeId && p.date >= localDate()).sort((a, b) => a.date.localeCompare(b.date))[0];

export interface Need extends InventoryItem {
  /** Titles of the planned recipes that ask for it */
  recipes: string[];
}

/**
 * What the planned meals still need. Worked out from the kitchen every time, so it is
 * right again as soon as a plan or the kitchen changes. Meals use up the same stock in turn.
 */
export function plannedNeeds(planned: { plan: Plan; recipe: Recipe }[], inventory: InventoryItem[], staples: string[]): Need[] {
  let stock = inventory;
  let needs: Need[] = [];
  for (const { plan, recipe } of planned) {
    const meal = scaleRecipe(recipe, plan.servings);
    for (const { ingredient, lacking } of matchRecipes([meal], stock, staples, true)[0]!.needs) {
      const names = shoppingNames(ingredient.name);
      for (const name of names) {
        // Of "tuz ve karabiber" only one may be lacking
        if (names.length > 1 && [...staples, ...stock.map((i) => i.name)].some((x) => sameIngredient(x, name))) continue;
        const item = { id: createId(), name, amount: names.length === 1 ? lacking : null, unit: ingredient.unit };
        for (const next of addItems(needs, [item])) {
          const old = needs.find((n) => n.id === next.id);
          needs = [...needs.filter((n) => n !== old), { ...next, recipes: [...new Set([...(old?.recipes ?? []), recipe.title])] }];
        }
      }
    }
    const uses = new Map(planCooking(meal, 1, stock).map((u) => [u.item.id, u.left]));
    stock = stock.flatMap((i) => {
      const left = uses.get(i.id);
      return left === 0 ? [] : [left ? { ...i, amount: left } : i];
    });
  }
  return needs;
}

const NOT_FOOD = /\b(deterjan|pecete|havlu|tuvalet|cop (poseti|torbasi)|sampuan|sabun|macunu|sunger|folyo|strec|yumusatici|camasir|bulasik|islak mendil|pil|ampul|mama|kopek|kedi)/;

/**
 * Kitchen items to save after shopping. How much was bought is not known from a list that
 * says "200 g un", so bought things only count as "there is some" unless the user typed an amount.
 */
export function boughtItems(inventory: InventoryItem[], planned: string[], typed: InventoryItem[]): InventoryItem[] {
  const food = typed.filter((i) => !NOT_FOOD.test(normalizeText(i.name)));
  const changed = new Map(addItems(inventory, food.map(({ id: _, ...i }) => ({ ...i, id: createId() }))).map((i) => [i.id, i]));
  for (const name of planned) {
    const own = [...changed.values(), ...inventory.filter((i) => !changed.has(i.id))].find((i) => normalizeText(i.name) === normalizeText(name));
    const item = own ? { ...own, amount: null } : { id: createId(), name, amount: null, unit: '' as const };
    changed.set(item.id, item);
  }
  return [...changed.values()];
}
