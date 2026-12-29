import { findStock } from './matching.js';
import { createId, type Ingredient, type Recipe } from './recipe.js';
import { normalizeText } from './text.js';
import { convert, convertIngredient, parseAmount, UNIT_ALIASES, type Unit } from './units.js';

/** Same shape as a recipe ingredient. Without an amount it only means "there is some". */
export type InventoryItem = Ingredient;

const NUMBER_WORDS = new Map(Object.entries({
  bir: 1, iki: 2, uc: 3, dort: 4, bes: 5, alti: 6, yedi: 7, sekiz: 8, dokuz: 9, on: 10, yarim: 0.5, ceyrek: 0.25,
}));
/** Said around a list, not part of a name */
const FILLERS = new Set(['var', 'aldim', 'kaldi', 'tane', 'adet']);

const readNumber = (word: string) => NUMBER_WORDS.get(normalizeText(word)) ?? parseAmount(word) ?? null;

/**
 * Reads "2 süt, yarım kilo kıyma, un 500 gr" without AI. A number also starts a new item,
 * because dictation has no commas: "iki süt altı yumurta".
 */
export function parseItems(text: string): InventoryItem[] {
  const items: InventoryItem[] = [];
  // A comma between digits is a decimal: "1,5 lt süt"
  for (const part of text.split(/[;\n]|(?<!\d),|,(?!\d)|\s+ve\s+/i)) {
    const words = part.replace(/(\d)\s*([a-zçğıöşü]+)/gi, (all, digit: string, word: string) => (UNIT_ALIASES.has(normalizeText(word)) ? `${digit} ${word}` : all))
      .split(/\s+/).filter(Boolean);
    let amount: number | null = null;
    let unit: Unit = '';
    let name: string[] = [];
    const finish = () => {
      if (name.length) items.push({ id: createId(), name: name.join(' ').toLocaleLowerCase('tr').slice(0, 200), amount, unit });
      amount = null;
      unit = '';
      name = [];
    };
    /** The unit after position i, and the last position it takes up */
    const readUnit = (i: number): [Unit, number] => {
      for (const n of [2, 1]) {
        const found = i + n < words.length ? UNIT_ALIASES.get(normalizeText(words.slice(i + 1, i + 1 + n).join(' '))) : undefined;
        if (found !== undefined) return [found, i + n];
      }
      return ['', i];
    };
    for (let i = 0; i < words.length; i++) {
      const word = words[i]!;
      let value = readNumber(word);
      if (value === null) {
        if (!FILLERS.has(normalizeText(word))) name.push(word);
        continue;
      }
      while (i + 1 < words.length && (normalizeText(words[i + 1]!) === 'bucuk' || /^(\d\/\d|[½¼¾⅓⅔])$/.test(words[i + 1]!))) {
        value += readNumber(words[i + 1]!) ?? 0.5;
        i++;
      }
      const [nextUnit, end] = readUnit(i);
      const trailing = name.length > 0 && amount === null && words.slice(end + 1).every((w) => FILLERS.has(normalizeText(w)));
      if (!trailing) finish();
      amount = value;
      unit = nextUnit;
      i = end;
    }
    finish();
  }
  return items;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/** Items to save after adding: the same product in a comparable unit is summed up instead of listed twice */
export function addItems(inventory: InventoryItem[], added: InventoryItem[]): InventoryItem[] {
  const changed = new Map<string, InventoryItem>();
  for (const item of added) {
    const current = [...inventory.filter((x) => !changed.has(x.id)), ...changed.values()]
      .filter((x) => normalizeText(x.name) === normalizeText(item.name));
    const same = current.find((x) => x.amount === null || item.amount === null || convert(item.amount, item.unit, x.unit) !== null);
    if (!same) changed.set(item.id, item);
    else if (item.amount === null) changed.set(same.id, same);
    else if (same.amount === null) changed.set(same.id, { ...same, amount: item.amount, unit: item.unit });
    else changed.set(same.id, { ...same, amount: round(same.amount + convert(item.amount, item.unit, same.unit)!) });
  }
  return [...changed.values()];
}

export interface Use {
  item: InventoryItem;
  /** What is left after cooking, 0 when used up; null when it cannot be worked out */
  left: number | null;
  /** Relies on average densities or piece weights */
  approximate: boolean;
}

/** What cooking a recipe takes from the kitchen. Nothing is changed here; the user confirms it first. */
export function planCooking(recipe: Recipe, scale: number, inventory: InventoryItem[]): Use[] {
  const uses = new Map<string, Use>();
  for (const ingredient of recipe.ingredients) {
    const { items, single } = findStock(ingredient.name, inventory);
    let need = single && ingredient.amount !== null ? ingredient.amount * scale : 0;
    let counted = false;
    for (const item of items) {
      if (need <= 0 || item.amount === null) continue;
      const wanted = convertIngredient(need, ingredient.unit, item.unit, [ingredient.name, item.name]);
      if (wanted === null) continue;
      counted = true;
      const before = uses.get(item.id);
      const available = before?.left ?? item.amount;
      const taken = Math.min(available, wanted);
      const left = available - taken;
      uses.set(item.id, {
        item,
        left: left < item.amount * 0.01 ? 0 : round(left),
        approximate: (before?.approximate ?? false) || convert(1, ingredient.unit, item.unit) === null,
      });
      need *= 1 - taken / wanted;
    }
    const first = items[0];
    if (!counted && first && !uses.has(first.id)) uses.set(first.id, { item: first, left: null, approximate: false });
  }
  return [...uses.values()];
}
