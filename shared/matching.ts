import type { Recipe } from './recipe.js';
import { normalizeText } from './text.js';

/*
 * Matches the ingredients at hand with recipe ingredients, without AI.
 *
 * Turkish puts the noun last, so "kırmızı soğan" is a kind of "soğan". When that
 * noun has a possessive ending ("domates salçası", "pudra şekeri") the words form a
 * different product, so neither "domates" nor "şeker" may stand in for it.
 *
 * All word lists below are normalized: lowercase ASCII without diacritics.
 */

/** Phrases that mean something else than their words suggest. Longer ones first. */
const PHRASES: [RegExp, string][] = ([
  ['tam bugday unu', 'tambugdayunu'], ['bugday unu', 'un'],
  ['sivi yag|aycicek yagi|aycicekyagi|misir ?ozu yagi|misir yagi|kanola yagi', 'siviyag'],
  ['zeytin yagi', 'zeytinyagi'], ['tere yagi', 'tereyagi'], ['kara biber', 'karabiber'], ['sarmisak', 'sarimsak'],
  ['kirmizi pul biber|pul biber', 'pulbiber'], ['toz kirmizi biber|kirmizi toz biber|toz biber', 'tozbiber'],
  ['taze sogan|yesil sogan', 'yesilsogan'], ['taze fasulye|yesil fasulye', 'tazefasulye'], ['tatli patates', 'tatlipatates'],
  ['kuru domates|kurutulmus domates', 'kurudomates'], ['kuru uzum', 'kuruuzum'], ['kuru kayisi', 'kurukayisi'], ['kuru incir', 'kuruincir'],
  ['(limon|portakal) (?:suyu|kabugu rendesi|kabugu)', '$1'], ['yumurta (?:sarisi|aki|beyazi)', 'yumurta'],
  ['(tavuk|hindi) eti', '$1'], ['([a-z]{3,}) peyniri', '$1'],
] as [string, string][]).map(([from, to]) => [new RegExp(`\\b(?:${from})\\b`, 'g'), to]);

/** Size, cut, state and counting words that do not change which ingredient it is */
const DESCRIPTORS = new Set(
  `fileto filetosu gogsu gogus but butu baget pirzola pirzolasi kanat kanadi kusbasi parca parcasi
   sicak soguk ilik taze kucuk buyuk orta boy iri ince kalin olgun yumusak sert yagli yagsiz yarim tam az biraz bol
   adet tane tanesi dis demet dal dali yaprak yapragi tutam paket dilim ici kabuklu kabuksuz derili derisiz kemikli kemiksiz
   ev yapimi eski ekstra saf dogal organik toz`.split(/\s+/),
);

/** Nouns whose kinds can replace each other in most recipes: "elma sirkesi" works as "sirke" */
const GENERIC = new Set(['salca', 'sirke', 'et', 'kiyma', 'zeytin']);
/** Ends like a possessive but is not one */
const NOT_POSSESSIVE = new Set(['kivi', 'tofu', 'kaju', 'kuzu', 'sushi']);

const OPTIONAL = /istege bagli|opsiyonel|arzuya gore|istege gore/;

/** Words of one ingredient, most specific last */
type Term = string[];

const isParticiple = (w: string) => w.length > 5 && /m[iu]s$/.test(w);
const isDescriptor = (w: string) => DESCRIPTORS.has(w) || isParticiple(w) || /\d/.test(w);

function toTerm(text: string): Term {
  let t = normalizeText(text).replace(/[^a-z0-9]+/g, ' ').trim();
  for (const [from, to] of PHRASES) t = t.replace(from, to);
  const words = t.split(' ').filter(Boolean);
  const core = words.filter((w) => !isDescriptor(w));
  return core.length ? core : words;
}

/** Possible dictionary forms: "salcasi" -> salcasi, salcas, salca */
function forms(word: string): string[] {
  const base = [word, word.replace(/l[ae]r[iu]?$/, '')];
  const all = base.flatMap((w) => {
    const out = [w];
    if (w.length > 2 && /[iu]$/.test(w)) out.push(w.slice(0, -1));
    if (w.length > 3 && /[aeiou][sy][iu]$/.test(w)) out.push(w.slice(0, -2));
    return out;
  });
  // Final consonants soften before a vowel: "yogurdu" -> yogurt, "fistigi" -> fistik
  const hard: Record<string, string> = { b: 'p', d: 't', g: 'k' };
  return all.filter((w) => w.length > 1).map((w) => w.replace(/[bdg]$/, (c) => hard[c]!));
}

const sameWord = (a: string, b: string) => {
  const other = forms(b);
  return forms(a).some((f) => other.includes(f));
};
const within = (a: Term, b: Term) => a.every((x) => b.some((y) => sameWord(x, y)));

function isCompound(t: Term): boolean {
  const head = t.at(-1)!;
  return t.length > 1 && /[iu]$/.test(head) && !NOT_POSSESSIVE.has(head) && !forms(head).some((f) => GENERIC.has(f));
}

function matches(a: Term, b: Term): boolean {
  if (!a.length || !b.length || !sameWord(a.at(-1)!, b.at(-1)!)) return false;
  if (isCompound(a) || isCompound(b)) return within(a, b) && within(b, a);
  return within(a, b) || within(b, a);
}

/** "sebze/tavuk suyu" -> "sebze suyu", "tavuk suyu" */
function expandSlash(text: string): string[] {
  const m = /(\S+)\/(\S+)/.exec(text);
  if (!m) return [text];
  return [m[1]!, m[2]!].flatMap((w) => expandSlash(text.slice(0, m.index) + w + text.slice(m.index + m[0].length)));
}

/** Alternatives ("veya"), each with parts that are all needed ("ve"); original spelling */
function split(name: string): string[][] {
  const main = name.replace(/\([^)]*\)/g, ' ').split(',')[0]!.replace(/\s*\/\s*/g, '/').trim();
  return main.split(/\s+(?:veya|ya da|yahut)\s+/i).flatMap(expandSlash).map((alt) => alt.split(/\s+ve\s+/i));
}

/** Short names to offer as suggestions: "küçük soğan, ince doğranmış" -> "soğan" */
export function plainNames(name: string): string[] {
  return split(name).flat().map((part) => {
    const words = part.split(/\s+/).filter(Boolean);
    const core = words.filter((w) => !isDescriptor(normalizeText(w)));
    return (core.length ? core : words).join(' ').toLocaleLowerCase('tr');
  }).filter(Boolean);
}

export const sameIngredient = (a: string, b: string) => matches(toTerm(a), toTerm(b));

export interface Match {
  recipe: Recipe;
  /** Names from the user's list that this recipe uses */
  used: string[];
  /** Recipe ingredients the user still needs */
  missing: string[];
}

/** Recipes that use something from `onHand`, fewest missing ingredients first */
export function matchRecipes(recipes: Recipe[], onHand: string[], staples: string[]): Match[] {
  const have = onHand.map((name) => ({ name, term: toTerm(name) }));
  const stapleTerms = staples.map(toTerm);
  return recipes
    .map((recipe): Match => {
      const used = new Set<string>();
      const missing = new Set<string>();
      for (const { name } of recipe.ingredients) {
        let found = false;
        for (const alternative of split(name)) {
          const hits: string[] = [];
          const complete = alternative.every((part) => {
            const term = toTerm(part);
            const own = have.filter((h) => matches(h.term, term)).map((h) => h.name);
            hits.push(...own);
            return own.length > 0 || stapleTerms.some((s) => matches(s, term));
          });
          if (complete) {
            found = true;
            hits.forEach((h) => used.add(h));
          }
        }
        if (!found && !OPTIONAL.test(normalizeText(name))) missing.add(name.replace(/\([^)]*\)/g, '').split(',')[0]!.trim() || name);
      }
      return { recipe, used: [...used], missing: [...missing] };
    })
    .filter((m) => m.used.length > 0)
    .sort((a, b) => a.missing.length - b.missing.length || b.used.length - a.used.length || a.recipe.title.localeCompare(b.recipe.title, 'tr'));
}

/** Ingredient names from the saved recipes, most common first, without the ones already listed */
export function suggestIngredients(recipes: Recipe[], exclude: string[]): string[] {
  const counts = new Map<string, { name: string; count: number }>();
  for (const name of recipes.flatMap((r) => r.ingredients.flatMap((i) => plainNames(i.name)))) {
    const key = normalizeText(name);
    const entry = counts.get(key) ?? { name, count: 0 };
    entry.count += 1;
    counts.set(key, entry);
  }
  return [...counts.values()]
    .filter(({ name }) => !exclude.some((e) => sameIngredient(e, name)))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'tr'))
    .map(({ name }) => name);
}
