/** Folds case and diacritics for search and matching: "Işkın Çorbası" -> "iskin corbasi" */
export function normalizeText(text: string): string {
  return text
    .toLocaleLowerCase('tr')
    .replaceAll('ı', 'i')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .trim();
}
