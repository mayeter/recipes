import { expect, test } from 'vitest';
import { addItems, parseItems, planCooking, type InventoryItem } from '../shared/inventory.js';
import { matchRecipes } from '../shared/matching.js';
import { RecipeSchema } from '../shared/recipe.js';
import type { Unit } from '../shared/units.js';

type Short = [name: string, amount: number | null, unit?: Unit];
const item = ([name, amount, unit = '']: Short): InventoryItem => ({ id: name.replace(/[^a-z]/g, '_') + unit, name, amount, unit });
const recipe = (...list: Short[]) => RecipeSchema.parse({ title: 'T', ingredients: list.map(([name, amount, unit = ''], i) => ({ id: String(i), name, amount, unit })), steps: [] });

test.each<[string, Short[]]>([
  ['süt', [['süt', null, '']]],
  ['2 süt, yarım kilo kıyma, 6 yumurta', [['süt', 2, ''], ['kıyma', 0.5, 'kg'], ['yumurta', 6, '']]],
  ['iki süt yarım kilo kıyma altı yumurta', [['süt', 2, ''], ['kıyma', 0.5, 'kg'], ['yumurta', 6, '']]],
  ['1,5 lt süt,500gr un', [['süt', 1.5, 'l'], ['un', 500, 'g']]],
  ['Un 500 gr\nZeytinyağı 1 litre', [['un', 500, 'g'], ['zeytinyağı', 1, 'l']]],
  ['bir buçuk kilo patates ve 3 paket makarna', [['patates', 1.5, 'kg'], ['makarna', 3, 'package']]],
  ['1 1/2 su bardağı pirinç', [['pirinç', 1.5, 'sb']]],
  ['yumurta 10 tane, soğan var', [['yumurta', 10, ''], ['soğan', null, '']]],
  ['%70 çikolata 80 g', [['%70 çikolata', 80, 'g']]],
  ['kırmızı biber 2 domates', [['kırmızı biber', null, ''], ['domates', 2, '']]],
  [' , ', []],
])('reads "%s"', (text, expected) => expect(parseItems(text).map((i) => [i.name, i.amount, i.unit])).toEqual(expected));

test('adding sums comparable amounts and keeps the rest apart', () => {
  const kitchen = [['süt', 1, 'l'], ['domates', 3], ['un', null]].map((x) => item(x as Short));
  const add = (...l: Short[]) => addItems(kitchen, l.map(([n, a, u = ''], i) => ({ id: `n${i}`, name: n, amount: a, unit: u }))).map((i) => [i.id, i.amount, i.unit]);
  expect(add(['Süt', 500, 'ml'], ['süt', 1, 'l'])).toEqual([['s_tl', 2.5, 'l']]);
  expect(add(['domates', 1, 'kg'])).toEqual([['n0', 1, 'kg']]);
  expect(add(['un', 2, 'kg'])).toEqual([['un', 2, 'kg']]);
  expect(add(['süt', null])).toEqual([['s_tl', 1, 'l']]);
  expect(add(['pirinç', 1, 'kg'], ['pirinç', 1, 'kg'])).toEqual([['n0', 2, 'kg']]);
});

test('cooking takes the scaled amounts, across units', () => {
  const kitchen = ([['un', 1, 'kg'], ['soğan', 1, 'kg'], ['süt', 1, 'l'], ['sarımsak', 1], ['makarna', 1, 'package'], ['tuz', null], ['krema', 200, 'ml'], ['pirinç', 1, 'kg']] as Short[]).map(item);
  const uses = planCooking(recipe(['un', 1, 'sb'], ['küçük soğan, doğranmış', 2], ['ılık süt', 1, 'sb'], ['sarımsak', 5, 'clove'], ['makarna', 250, 'g'], ['tuz ve karabiber', null], ['krema', 1, 'sb']), 2, kitchen);
  expect(uses.map((u) => [u.item.name, u.left, u.approximate])).toEqual([
    ['un', 0.788, true], ['soğan', 0.56, true], ['süt', 0.6, false], ['sarımsak', 0, true], ['makarna', null, false], ['tuz', null, false], ['krema', 0, false],
  ]);
});

test('one product is used from several rows, and repeated ingredients add up', () => {
  const rows = [item(['kırmızı soğan', 1]), item(['soğan', 2])];
  expect(planCooking(recipe(['soğan', 2.5]), 1, rows).map((u) => [u.item.name, u.left])).toEqual([['soğan', 0], ['kırmızı soğan', 0.5]]);
  expect(planCooking(recipe(['yağ', 1, 'yk'], ['yağ', 1, 'yk']), 1, [item(['yağ', 100, 'ml'])])[0]!.left).toBe(70);
});

test('matching reports what is not enough', () => {
  const match = (...stock: Short[]) => matchRecipes([recipe(['un', 500, 'g'], ['yumurta', 2])], stock.map(item), [])[0]!;
  expect(match(['un', 200, 'g'], ['yumurta', 6])).toMatchObject({ missing: [], short: ['un'] });
  expect(match(['un', 200, 'g'], ['un', 1, 'kg'], ['yumurta', 1])).toMatchObject({ short: ['yumurta'] });
  expect(match(['un', null], ['yumurta', 1, 'package'])).toMatchObject({ missing: [], short: [] });
});
