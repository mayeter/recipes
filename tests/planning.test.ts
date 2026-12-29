import { expect, test } from 'vitest';
import type { InventoryItem } from '../shared/inventory.js';
import { shoppingNames } from '../shared/matching.js';
import { boughtItems, formatMoment, localDate, plannedNeeds, startTimes, upcomingPlans, type Plan } from '../shared/planning.js';
import { RecipeSchema } from '../shared/recipe.js';
import type { Unit } from '../shared/units.js';

type Short = [name: string, amount: number | null, unit?: Unit];
const item = ([name, amount, unit = '']: Short, i = 0): InventoryItem => ({ id: `i${i}`, name, amount, unit });
const recipe = (title: string, list: Short[], steps: object[] = []) =>
  RecipeSchema.parse({ id: title, title, servings: 2, ingredients: list.map((x, i) => item(x, i)), steps });
const plan = (recipeId: string, servings = 2, date = '2026-12-30'): Plan => ({ id: recipeId + date, recipeId, date, time: '19:00', servings });
const show = (l: InventoryItem[]) => l.map((i) => [i.name, i.amount, i.unit]);

test('works back from the meal to the latest start', () => {
  const beans = recipe('Fasulye', [], [{ phase: 'prep', text: 'Islat', duration: 12 * 3600 }, { text: 'Doğra' }, { text: 'Pişir', duration: 5400 }]);
  const { prep, cook } = startTimes(beans, '2026-12-30', '19:00');
  const now = new Date(2026, 11, 29, 20, 0);
  expect([formatMoment(prep!, now), formatMoment(cook, now)]).toEqual(['yarın 05:25', 'yarın 17:25']);
  expect(formatMoment(new Date(2027, 0, 2, 8, 5), now)).toBe('2 Ocak 08:05');
  expect(startTimes(recipe('x', []), '2026-12-30', '19:00').prep).toBeNull();
  expect(localDate(3, now)).toBe('2027-01-01');
});

test('lists what planned meals lack, using the kitchen up in turn', () => {
  const pilaf = recipe('Pilav', [['pirinç', 200, 'g'], ['tuz ve karabiber', null], ['dereotu (isteğe bağlı)', 1, 'bunch']]);
  const soup = recipe('Corba', [['pirinç, yıkanmış', 100, 'g'], ['rendelenmiş parmesan veya eski kaşar', 50, 'g'], ['küçük soğan', 1]]);
  const meals = (...p: Plan[]) => upcomingPlans(p, [pilaf, soup], new Date(2026, 11, 29));
  const needs = plannedNeeds(meals(plan('Corba', 2, '2026-12-31'), plan('Pilav', 4)), [item(['pirinç', 450, 'g'])], ['tuz']);
  expect(show(needs)).toEqual([['karabiber', null, ''], ['pirinç', 50, 'g'], ['parmesan veya kaşar', 50, 'g'], ['soğan', 1, '']]);
  expect(plannedNeeds(meals(plan('Corba')), [item(['pirinç', null], 1), item(['kaşar', null], 2), item(['soğan', null], 3)], [])).toEqual([]);
  expect(meals(plan('Pilav', 2, '2026-12-28'), plan('silinmiş'))).toEqual([]);
});

test('sums the same need of two meals', () => {
  const a = recipe('A', [['soğan', 2]]);
  const b = recipe('B', [['soğan, doğranmış', 1]]);
  const needs = plannedNeeds([{ plan: plan('A'), recipe: a }, { plan: plan('B'), recipe: b }], [], []);
  expect(needs).toMatchObject([{ name: 'soğan', amount: 3, recipes: ['A', 'B'] }]);
});

test('keeps words that matter in shopping names', () => {
  expect(shoppingNames('taze soğan, ince doğranmış')).toEqual(['taze soğan']);
  expect(shoppingNames('domates salçası')).toEqual(['domates salçası']);
  expect(shoppingNames('tuz ve karabiber')).toEqual(['tuz', 'karabiber']);
});

test('bought things reach the kitchen, household goods do not', () => {
  const kitchen = [item(['un', 100, 'g'], 1)];
  const bought = boughtItems(kitchen, ['un', 'kaşar'], [item(['elma', 1, 'kg'], 2), item(['bulaşık deterjanı', 1], 3), item(['tuvalet kağıdı', null], 4)]);
  expect(show(bought).sort()).toEqual([['elma', 1, 'kg'], ['kaşar', null, ''], ['un', null, 'g']]);
});
