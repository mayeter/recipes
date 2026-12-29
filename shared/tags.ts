import { normalizeText } from './text.js';

/**
 * Ready-made tags. They are stored like any other tag; only the filters and the AI
 * import know about the groups, so a recipe can be both "Salata" and "Tavuk".
 */
export const TAG_GROUPS = [
  { name: 'Tür', tags: ['Ana yemek', 'Çorba', 'Salata', 'Meze', 'Pilav ve makarna', 'Hamur işi', 'Kahvaltılık', 'Atıştırmalık', 'Tatlı', 'İçecek', 'Sos'] },
  { name: 'Ana malzeme', tags: ['Tavuk', 'Kırmızı et', 'Balık', 'Sebze', 'Bakliyat', 'Yumurta', 'Meyve'] },
] as const;

export const READY_TAGS = TAG_GROUPS.flatMap((g): readonly string[] => g.tags);

export const sameTag = (a: string, b: string) => normalizeText(a) === normalizeText(b);

const groupOf = (tag: string) => TAG_GROUPS.find((g) => g.tags.some((t) => sameTag(t, tag)))?.name;

/** Tags split into the ready-made groups, in their fixed order, then the user's own tags */
export function groupTags(tags: string[]): { name: string; tags: string[] }[] {
  const own = tags.filter((t) => !groupOf(t)).sort((a, b) => a.localeCompare(b, 'tr'));
  return [
    ...TAG_GROUPS.map((g) => ({ name: g.name as string, tags: g.tags.flatMap((t) => tags.find((x) => sameTag(x, t)) ?? []) })),
    { name: 'Diğer', tags: own },
  ].filter((g) => g.tags.length > 0);
}

/** Any tag within a ready-made group, but every group: "Çorba or Salata" and "Tavuk". Own tags must all match. */
export function matchesTags(recipeTags: string[], selected: string[]): boolean {
  const has = (tag: string) => recipeTags.some((t) => sameTag(t, tag));
  return groupTags(selected).every((g) => (g.name === 'Diğer' ? g.tags.every(has) : g.tags.some(has)));
}
