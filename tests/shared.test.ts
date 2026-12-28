import { describe, expect, it, test } from 'vitest';
import { convert, parseAmount, formatAmount, adaptMeasure } from '../shared/units.js';
import { normalizeText } from '../shared/text.js';
import { stepParts, exportRecipes, findJson, prepDuration, parseImport, ingredientAmount, formatDuration, searchRecipes, RecipeSchema } from '../shared/recipe.js';
import { start, pause, tick, remainingSeconds, formatClock, type Timer } from '../shared/timer.js';

const sample = () => ({
  id: 'fasulye',
  title: 'Kuru Fasulye',
  servings: 4,
  tags: ['Akşam', 'akşam', 'bakliyat'],
  ingredients: [
    { id: '0001', name: 'kuru fasulye', amount: 500, unit: 'g' },
    { id: '0002', name: 'zeytinyağı', amount: 1, unit: 'yk' },
    { id: '0003', name: 'tuz' },
  ],
  steps: [
    { text: 'Tavada {0002} ısıt, {0003} ekle', duration: 300 },
    { phase: 'prep', text: '{0001} ıslat', duration: 43200 },
  ],
});
const renderStep = (scale: number, text: string) =>
  stepParts(text, RecipeSchema.parse(sample()).ingredients, { scale, mode: 'original' }).map((p) => p.text).join('');

test.each([
  [0.5, '', '½'], [1.5, 'yk', '1½'], [1.33, 'sb', '1⅓'], [0.98, 'ck', '1'], [2.95, '', '3'], [0.05, 'tk', '⅛'],
  [133.3, 'g', '135'], [47.4, 'ml', '47'], [2.5, 'g', '2½'], [1333, 'g', '1330'], [1.25, 'kg', '1,25'], [12.4, '', '12½'], [0.99, 'g', '1'],
] as const)('miktarYaz(%s, "%s") = %s', (m, b, result) => expect(formatAmount(m, b)).toBe(result));

test.each([
  ['', null], ['1,5', 1.5], ['1.5', 1.5], ['1/2', 0.5], ['1 1/2', 1.5], ['1½', 1.5], ['½', 0.5], ['abc', undefined], ['1/0', undefined], ['0', undefined], ['-2', undefined],
])('miktarOku(%j) = %s', (g, s) => expect(parseAmount(g)).toBe(s));

describe('unit conversion', () => {
  it('converts within a dimension only', () => {
    expect(convert(1, 'tbsp', 'tsp')).toBe(3);
    expect(convert(2, 'sb', 'ml')).toBe(400);
    expect(convert(1, 'yk', 'g')).toBeNull();
    expect(convert(1, 'clove', 'bunch')).toBeNull();
  });
  it('converts foreign measures to Turkish ones', () => {
    expect(adaptMeasure(2, 'tsp', 'salt', 'turkish')).toEqual({ amount: 2, unit: 'ck', approximate: false });
    expect(adaptMeasure(1, 'cup', 'milk', 'turkish')).toEqual({ amount: 1.2, unit: 'sb', approximate: false });
    expect(adaptMeasure(1, 'sb', 'un', 'turkish').unit).toBe('sb');
  });
  it('uses grams for known ingredients and ml otherwise', () => {
    const un = adaptMeasure(1, 'cup', 'Tam buğday unu', 'metric');
    expect(un.unit).toBe('g');
    expect(un.amount).toBeCloseTo(127, 0);
    expect(un.approximate).toBe(true);
    expect(adaptMeasure(1, 'cup', 'Yunan yoğurdu', 'metric')).toEqual({ amount: 240, unit: 'ml', approximate: false });
    expect(adaptMeasure(1, 'cup', 'pudra şekeri', 'metric').amount).toBe(120);
    expect(adaptMeasure(3, 'clove', 'sarımsak', 'metric').unit).toBe('clove');
  });
});

describe('recipe', () => {
  it('scales step text with servings', () => {
    expect(renderStep(1, 'Tavada {0002} ısıt')).toBe('Tavada 1 yk zeytinyağı ısıt');
    expect(renderStep(0.5, 'Tavada {0002} ısıt, {0003} ekle')).toBe('Tavada ½ yk zeytinyağı ısıt, tuz ekle');
  });
  it('puts prep first and normalizes order and tags', () => {
    const t = RecipeSchema.parse(sample());
    expect(t.steps.map((a) => [a.order, a.phase])).toEqual([[1, 'prep'], [2, 'cook']]);
    expect(t.tags).toEqual(['Akşam', 'bakliyat']);
    expect(formatDuration(prepDuration(t))).toBe('12 sa');
    expect(ingredientAmount(t.ingredients[2]!, { scale: 3, mode: 'original' })).toBe('');
  });
  it('rejects references to unknown ingredients', () => {
    const { recipes, errors } = parseImport([{ ...sample(), steps: [{ text: '{9999} ekle' }] }]);
    expect(recipes).toHaveLength(0);
    expect(errors[0]).toContain('{9999}');
  });
  it('round-trips an exported backup', () => {
    const t = RecipeSchema.parse(sample());
    expect(parseImport(JSON.parse(JSON.stringify(exportRecipes([t]))))).toEqual({ recipes: [t], errors: [] });
  });
  it('ignores Turkish diacritics in search and combines tags', () => {
    const t = [RecipeSchema.parse(sample())];
    expect(normalizeText('IŞKIN İĞDE')).toBe('iskin igde');
    expect(searchRecipes(t, 'ZEYTINYAGI fasulye', [])).toHaveLength(1);
    expect(searchRecipes(t, '', ['bakliyat', 'akşam'])).toHaveLength(1);
    expect(searchRecipes(t, '', ['bakliyat', 'tatlı'])).toHaveLength(0);
  });
});

test('timer pauses, resumes and finishes correctly after sleep', () => {
  const z: Timer = { id: 'a:1', recipeId: 'a', name: '', total: 60, remaining: 60, endsAt: null, done: false };
  const d = pause(start(z, 0), 20_000);
  expect(remainingSeconds(d, 999_000)).toBe(40);
  const b = start(d, 100_000);
  expect(tick(b, 139_999).done).toBe(false);
  expect(tick(b, 5_000_000)).toMatchObject({ done: true, remaining: 0, endsAt: null });
  expect([formatClock(65), formatClock(3665)]).toEqual(['1:05', '1:01:05']);
});

describe('recipes made by Claude', () => {
  const content = {
    title: 'Fırında tavuk', description: '', base_servings: 2, notes: 'Dinlendir.',
    ingredients: [
      { id: 'i1', name: 'zeytinyağı', amount: 1, unit: 'tbsp' },
      { id: 'i2', name: 'diş sarımsak, ezilmiş', amount: 2 },
      { id: 'i3', name: 'su bardağı yoğurt', amount: 0.5 },
      { id: 'i4', name: 'kekik', amount: 3, unit: 'sprig' },
      { id: 'i5', name: 'tuz' },
    ],
    steps: [
      { id: 's1', title: 'Marine et', content: '{i1}, {i2} ve {i3} ile kapla, beklet. ({timer})', timer_seconds: 7200 },
      { id: 's2', title: 'Pişir', content: 'Fırında {timer} pişir, {i4} ekle.', timer_seconds: 2400 },
    ],
  };
  const artifact = { type: 'application/vnd.ant.recipe', title: 'x', language: null, content: JSON.stringify(content) };

  it('converts units, references and timers', () => {
    const { recipes: [r], errors } = parseImport(artifact);
    expect(errors).toEqual([]);
    expect(r).toMatchObject({ title: 'Fırında tavuk', servings: 2, notes: 'Dinlendir.' });
    expect(r!.ingredients.map((m) => [m.id, m.amount, m.unit, m.name])).toEqual([
      ['0001', 1, 'yk', 'zeytinyağı'], ['0002', 2, 'clove', 'sarımsak, ezilmiş'], ['0003', 0.5, 'sb', 'yoğurt'],
      ['0004', 3, '', 'sprig kekik'], ['0005', null, '', 'tuz'],
    ]);
    expect(r!.steps.map((s) => [s.phase, s.duration, s.text])).toEqual([
      ['prep', 7200, '{0001}, {0002} ve {0003} ile kapla, beklet.'],
      ['cook', 2400, 'Fırında 40 dk pişir, {0004} ekle.'],
    ]);
  });
  it('accepts the bare recipe, also inside a chat message', () => {
    const text = 'İşte tarifin:\n```json\n' + JSON.stringify(content, null, 2) + '\n```\nAfiyet olsun!';
    expect(parseImport(findJson(text)).recipes[0]!.ingredients).toHaveLength(5);
    expect(findJson('sadece yazı')).toBeUndefined();
    expect(findJson('42')).toBeUndefined();
  });
  it('reports a broken recipe instead of guessing', () => {
    expect(parseImport({ ...content, title: '' }).errors[0]).toContain('Başlık');
    expect(parseImport({ ...artifact, content: '{bozuk' }).recipes).toEqual([]);
  });
});
