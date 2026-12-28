import { describe, expect, it, test } from 'vitest';
import { matchRecipes, plainNames, sameIngredient, suggestIngredients } from '../shared/matching.js';
import { RecipeSchema } from '../shared/recipe.js';

const recipe = (title: string, names: string[]) =>
  RecipeSchema.parse({ title, ingredients: names.map((name, i) => ({ id: String(i), name })), steps: [] });

test.each([
  ['soğan', 'küçük soğan, ince doğranmış'], ['SOĞAN', 'kırmızı soğan'], ['domates', 'domatesler'], ['somon', 'somon fileto (çözülmüş)'],
  ['tavuk', 'tavuk göğsü'], ['limon', 'limon suyu'], ['yumurta', 'yumurta sarısı'], ['un', 'buğday unu'], ['ayçiçek yağı', 'sıvı yağ'],
  ['domates salçası', 'salça'], ['salça', 'biber salçası'], ['kaşar', 'rendelenmiş kaşar peyniri'], ['peynir', 'beyaz peynir'],
  ['süzme yoğurt', 'yoğurt'], ['şeker', 'toz şeker'], ['fasulye', 'kuru fasulye'], ['fıstık içi', 'fıstık'], ['kivi', 'olgun kivi'],
])('"%s" covers "%s"', (a, b) => expect(sameIngredient(a, b)).toBe(true));

test.each([
  ['domates', 'domates salçası'], ['domates', 'kuru domates'], ['süt', 'süt kreması'], ['süt', 'badem sütü'], ['şeker', 'pudra şekeri'],
  ['un', 'mısır unu'], ['biber', 'karabiber'], ['biber', 'pul biber'], ['tavuk', 'tavuk suyu'], ['su', 'tavuk suyu'], ['su', 'maden suyu'],
  ['yağ', 'zeytinyağı'], ['soğan', 'yeşil soğan'], ['taze fasulye', 'kuru fasulye'], ['patates', 'tatlı patates'], ['bal', 'balık'], ['et', 'et suyu'],
  ['zeytin', 'zeytinyağı'], ['nar', 'nar ekşisi'], ['kaşar peyniri', 'beyaz peynir'],
])('"%s" does not cover "%s"', (a, b) => expect(sameIngredient(a, b)).toBe(false));

describe('ranking', () => {
  const recipes = [
    recipe('Orzo', ['somon fileto', 'sıcak su veya sebze/tavuk suyu', 'sıvı krema', 'arpa şehriye', 'tuz']),
    recipe('Izgara', ['somon', 'tuz ve karabiber', 'dereotu (isteğe bağlı)']),
    recipe('Çorba', ['krema', 'mantar', 'tavuk suyu', 'süt']),
    recipe('Pilav', ['pirinç', 'tereyağı']),
  ];
  const staples = ['su', 'tuz', 'karabiber'];

  it('puts the fewest missing first and leaves out unrelated recipes', () => {
    const result = matchRecipes(recipes, ['somon', 'krema'], staples);
    expect(result.map((r) => [r.recipe.title, r.used, r.missing])).toEqual([
      ['Izgara', ['somon'], []], ['Orzo', ['somon', 'krema'], ['arpa şehriye']], ['Çorba', ['krema'], ['mantar', 'tavuk suyu', 'süt']],
    ]);
  });
  it('needs every part of "ve" and any part of "veya"', () => {
    expect(matchRecipes([recipes[1]!], ['somon'], ['tuz'])[0]!.missing).toEqual(['tuz ve karabiber']);
    expect(matchRecipes([recipe('x', ['sebze/tavuk suyu', 'su'])], ['tavuk suyu'], [])[0]!.missing).toEqual(['su']);
  });
  it('does not list a recipe for staples alone', () => expect(matchRecipes(recipes, [], staples)).toEqual([]));
  it('offers short names that are not chosen yet', () => {
    expect(plainNames('rendelenmiş parmesan veya eski kaşar')).toEqual(['parmesan', 'kaşar']);
    expect(suggestIngredients(recipes, ['somon', ...staples])).not.toContain('somon');
    expect(suggestIngredients(recipes, []).slice(0, 3)).toEqual(['somon', 'tavuk suyu', 'tuz']);
  });
});
