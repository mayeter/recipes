import { normalizeText } from './text.js';

type Dimension = 'volume' | 'weight' | 'count';
interface UnitInfo {
  name: string;
  short: string;
  dimension: Dimension;
  /** Equivalent in ml for volume, g for weight */
  factor: number;
  foreign?: boolean;
}

/**
 * Spoon and glass sizes follow common Turkish kitchen conventions.
 * yk = tablespoon (15 ml), tk = dessert spoon (10 ml), ck = teaspoon (5 ml),
 * sb = water glass (200 ml), cb = tea glass (100 ml).
 */
export const UNITS = {
  '': { name: 'adet', short: '', dimension: 'count', factor: 1 },
  g: { name: 'gram', short: 'g', dimension: 'weight', factor: 1 },
  kg: { name: 'kilogram', short: 'kg', dimension: 'weight', factor: 1000 },
  ml: { name: 'mililitre', short: 'ml', dimension: 'volume', factor: 1 },
  l: { name: 'litre', short: 'l', dimension: 'volume', factor: 1000 },
  yk: { name: 'yemek kaşığı', short: 'yk', dimension: 'volume', factor: 15 },
  tk: { name: 'tatlı kaşığı', short: 'tk', dimension: 'volume', factor: 10 },
  ck: { name: 'çay kaşığı', short: 'çk', dimension: 'volume', factor: 5 },
  sb: { name: 'su bardağı', short: 'su bardağı', dimension: 'volume', factor: 200 },
  cb: { name: 'çay bardağı', short: 'çay bardağı', dimension: 'volume', factor: 100 },
  clove: { name: 'diş', short: 'diş', dimension: 'count', factor: 1 },
  bunch: { name: 'demet', short: 'demet', dimension: 'count', factor: 1 },
  pinch: { name: 'tutam', short: 'tutam', dimension: 'count', factor: 1 },
  slice: { name: 'dilim', short: 'dilim', dimension: 'count', factor: 1 },
  package: { name: 'paket', short: 'paket', dimension: 'count', factor: 1 },
  tsp: { name: 'teaspoon', short: 'tsp', dimension: 'volume', factor: 5, foreign: true },
  tbsp: { name: 'tablespoon', short: 'tbsp', dimension: 'volume', factor: 15, foreign: true },
  cup: { name: 'cup', short: 'cup', dimension: 'volume', factor: 240, foreign: true },
  floz: { name: 'fluid ounce', short: 'fl oz', dimension: 'volume', factor: 30, foreign: true },
  oz: { name: 'ounce', short: 'oz', dimension: 'weight', factor: 28.35, foreign: true },
  lb: { name: 'pound', short: 'lb', dimension: 'weight', factor: 453.6, foreign: true },
} as const satisfies Record<string, UnitInfo>;

export type Unit = keyof typeof UNITS;
export const UNIT_CODES = Object.keys(UNITS) as Unit[];
export const unitInfo = (b: Unit): UnitInfo => UNITS[b];

/** Spellings found in imported recipes, normalized. tsp and tbsp equal çk and yk, so they become Turkish. */
export const UNIT_ALIASES = new Map<string, Unit>([
  ...UNIT_CODES.filter((u) => u !== '').flatMap((u): [string, Unit][] => [[u, u], [normalizeText(UNITS[u].name), u]]),
  ['adet', ''], ['piece', ''], ['pieces', ''], ['whole', ''],
  ['tsp', 'ck'], ['teaspoon', 'ck'], ['teaspoons', 'ck'], ['cay kasigi', 'ck'],
  ['tbsp', 'yk'], ['tablespoon', 'yk'], ['tablespoons', 'yk'],
  ['cups', 'cup'], ['fl oz', 'floz'], ['ounces', 'oz'], ['lbs', 'lb'], ['pounds', 'lb'],
  ['kilo', 'kg'], ['gr', 'g'], ['lt', 'l'], ['tane', ''], ['bas', ''], ['kutu', 'package'], ['poset', 'package'], ['kavanoz', 'package'], ['sise', 'package'],
  ['cloves', 'clove'], ['bunches', 'bunch'], ['pinches', 'pinch'], ['slices', 'slice'], ['packages', 'package'],
]);

export type MeasureMode = 'original' | 'turkish' | 'metric';
export interface Measure {
  amount: number;
  unit: Unit;
  /** True when the conversion relies on ingredient density; shown with "≈" */
  approximate: boolean;
}

/** g/ml. Order matters: specific names come before generic ones. */
const DENSITIES: [string[], number][] = [
  [['pudra seker', 'powdered sugar', 'icing sugar'], 0.5],
  [['esmer seker', 'brown sugar'], 0.85],
  [['seker', 'sugar'], 0.85],
  [['un', 'unu', 'flour'], 0.53],
  [['nisasta', 'nisastasi', 'cornstarch'], 0.53],
  [['kakao', 'cocoa'], 0.42],
  [['tereyagi', 'butter'], 0.95],
  [['zeytinyagi', 'siviyag', 'sivi yag', 'aycicek yagi', 'olive oil', 'oil'], 0.92],
  [['bal', 'honey'], 1.42],
  [['pirinc', 'rice'], 0.85],
  [['bulgur'], 0.8],
  [['mercimek', 'lentils', 'nohut', 'chickpeas'], 0.8],
  [['yulaf', 'oats'], 0.38],
];

/** Only for counting stock: recipes keep showing these liquids in ml */
const LIQUID_DENSITIES: [string[], number][] = [
  [['yogurt', 'yogurdu', 'sut', 'sutu', 'krema', 'kremasi', 'salca', 'salcasi', 'sirke', 'sirkesi', 'su', 'suyu', 'ayran', 'kefir'], 1.03],
];

function density(name: string, table = DENSITIES): number | null {
  // Match whole words so "un" (flour) does not match inside "yunan"
  const text = ` ${normalizeText(name).replace(/[^a-z0-9]+/g, ' ')} `;
  for (const [names, d] of table) {
    if (names.some((a) => text.includes(` ${a} `) || (a.endsWith('seker') && text.includes(` ${a}i `)))) return d;
  }
  return null;
}

/** Only converts within one dimension (volume to volume, weight to weight). */
export function convert(amount: number, source: Unit, target: Unit): number | null {
  const a = unitInfo(source);
  const b = unitInfo(target);
  if (source === target) return amount;
  if (a.dimension !== b.dimension || a.dimension === 'count') return null;
  return (amount * a.factor) / b.factor;
}

/** Average weight in grams of one piece; shops sell by weight what recipes count */
const PIECE_WEIGHTS: [string, number][] = [
  ['ceri domates', 15], ['kiraz domates', 15], ['sogan', 110], ['domates', 120], ['patates', 150], ['havuc', 80], ['limon', 100],
  ['kabak', 200], ['patlican', 250], ['salatalik', 130], ['pancar', 130], ['elma', 170], ['armut', 170], ['muz', 120], ['portakal', 180],
  ['kapya biber', 120], ['dolmalik biber', 60], ['sivri biber', 15], ['avokado', 170], ['yumurta', 55], ['sarimsak', 40],
];
const GARLIC_CLOVE = 4;

function pieceWeight(name: string, unit: Unit): number | null {
  // Only the noun itself counts: "kuru soğan, doğranmış" but not "yeşil soğan" or "domates salçası"
  const text = normalizeText(name.replace(/\([^)]*\)/g, ' ').split(',')[0]!).replace(/[^a-z0-9]+/g, ' ').trim();
  if (/\b(yesil|taze) sogan$|\btatli patates$|\bkuru domates$/.test(text)) return null;
  if (unit === 'clove') return /\bsarimsak$/.test(text) ? GARLIC_CLOVE : null;
  return unit === '' ? (PIECE_WEIGHTS.find(([n]) => ` ${text}`.endsWith(` ${n}`))?.[1] ?? null) : null;
}

function grams(unit: Unit, name: string): number | null {
  const { dimension, factor } = unitInfo(unit);
  if (dimension === 'weight') return factor;
  if (dimension === 'count') return pieceWeight(name, unit);
  const d = density(name) ?? density(name, LIQUID_DENSITIES);
  return d === null ? null : factor * d;
}

/** Like convert, but also crosses dimensions with average weights. `names` are spellings of the same ingredient. */
export function convertIngredient(amount: number, source: Unit, target: Unit, names: string[]): number | null {
  const exact = convert(amount, source, target);
  if (exact !== null) return exact;
  for (const name of names) {
    const a = grams(source, name);
    const b = grams(target, name);
    if (a !== null && b !== null) return (amount * a) / b;
  }
  return null;
}

export function adaptMeasure(amount: number, unit: Unit, name: string, mode: MeasureMode): Measure {
  const info = unitInfo(unit);
  const same: Measure = { amount, unit, approximate: false };
  if (mode === 'original' || info.dimension === 'count') return same;
  const base = amount * info.factor;

  if (mode === 'metric') {
    if (info.dimension === 'weight') return { amount: base, unit: 'g', approximate: false };
    const d = unit === 'ml' || unit === 'l' ? null : density(name);
    return d === null
      ? { amount: base, unit: 'ml', approximate: false }
      : { amount: base * d, unit: 'g', approximate: true };
  }

  if (!info.foreign) return same;
  if (info.dimension === 'weight') return { amount: base, unit: 'g', approximate: false };
  if (unit === 'tsp') return { amount, unit: 'ck', approximate: false };
  if (unit === 'tbsp') return { amount, unit: 'yk', approximate: false };
  const target: Unit = base >= 50 ? 'sb' : 'yk';
  return { amount: base / unitInfo(target).factor, unit: target, approximate: false };
}

const FRACTIONS: [number, string][] = [
  [0, ''], [1 / 4, '¼'], [1 / 3, '⅓'], [1 / 2, '½'], [2 / 3, '⅔'], [3 / 4, '¾'], [1, ''],
];

/** Rounds to something you can measure in a kitchen: 0.5 -> "½", 133.3 g -> "135" */
export function formatAmount(amount: number, unit: Unit): string {
  if (amount <= 0) return '0';
  if (unit === 'g' || unit === 'ml') {
    if (amount >= 1000) return (Math.round(amount / 10) * 10).toString();
    if (amount >= 100) return (Math.round(amount / 5) * 5).toString();
    if (amount >= 10) return Math.round(amount).toString();
    return formatFraction(Math.max(0.5, Math.round(amount * 2) / 2));
  }
  if (unit === 'kg' || unit === 'l') {
    return Math.max(0.01, Math.round(amount * 100) / 100).toString().replace('.', ',');
  }
  return formatFraction(amount);
}

function formatFraction(value: number): string {
  if (value < 0.1875) return '⅛';
  if (value >= 10) return toFraction(Math.round(value * 2) / 2);
  return toFraction(value);
}

function toFraction(value: number): string {
  let whole = Math.floor(value);
  const remaining = value - whole;
  let nearest = FRACTIONS[0]!;
  for (const k of FRACTIONS) if (Math.abs(k[0] - remaining) < Math.abs(nearest[0] - remaining)) nearest = k;
  if (nearest[0] === 1) whole += 1;
  return `${whole || ''}${nearest[1]}` || '0';
}

/** "½" when the fraction is exact, otherwise a decimal: an input never shows a rounded value */
export function amountForInput(n: number | null, unit: Unit): string {
  if (n === null) return '';
  const formatted = formatAmount(n, unit);
  const parsed = parseAmount(formatted);
  return parsed && Math.abs(parsed - n) < 0.001 ? formatted : String(Math.round(n * 1000) / 1000).replace('.', ',');
}

const FRACTION_CHARS: Record<string, number> = {
  '⅛': 1 / 8, '¼': 1 / 4, '⅓': 1 / 3, '½': 1 / 2, '⅔': 2 / 3, '¾': 3 / 4,
};

/** Parses form input: "1,5", "1/2", "1 1/2", "1½". Empty -> null, invalid -> undefined */
export function parseAmount(input: string): number | null | undefined {
  let text = input.trim().replace(',', '.');
  if (!text) return null;
  let total = 0;
  const last = FRACTION_CHARS[text.at(-1)!];
  if (last !== undefined) {
    total = last;
    text = text.slice(0, -1).trim();
    if (!text) return total;
    return /^\d+$/.test(text) ? Number(text) + total : undefined;
  }
  const fraction = /^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/.exec(text);
  if (fraction) {
    const denominator = Number(fraction[3]);
    if (!denominator) return undefined;
    total = Number(fraction[1] ?? 0) + Number(fraction[2]) / denominator;
  } else if (/^\d*\.?\d+$/.test(text)) {
    total = Number(text);
  } else return undefined;
  return total > 0 && total <= 100000 ? total : undefined;
}
