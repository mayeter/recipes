import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';

/** A problem the user can act on; the message is shown as is */
export class ImportError extends Error {}

const MAX_BYTES = 5_000_000;
const MAX_REDIRECTS = 5;
const TIMEOUT = 15_000;

const COPY_INSTEAD = 'Tarifin metnini kopyalayıp yapıştır ya da ekran görüntüsünü yükle.';

// Addresses that only make sense inside a network. The app fetches links given by the user,
// so it must not be usable to look around the machine or network it runs in.
// BlockList also applies the IPv4 rules to IPv4 addresses written as IPv6.
const internal = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3],
] as const) internal.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [['::', 96], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const) {
  internal.addSubnet(net, bits, 'ipv6');
}

export async function assertPublic(url: URL) {
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new ImportError('Yalnızca http ve https adresleri açılabilir.');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => [])).map((a) => a.address);
  if (!addresses.length) throw new ImportError('Bu adres bulunamadı. Linki kontrol et.');
  if (addresses.some((a) => internal.check(a, isIP(a) === 6 ? 'ipv6' : 'ipv4'))) throw new ImportError('Bu adres internete açık değil.');
}

export async function fetchPage(address: string): Promise<string> {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    throw new ImportError('Bu link anlaşılmadı.');
  }
  if (/(^|\.)(instagram|facebook|tiktok)\.com$/.test(url.hostname)) {
    throw new ImportError(`Bu site gönderileri giriş yapmadan göstermiyor. ${COPY_INSTEAD}`);
  }
  const signal = AbortSignal.timeout(TIMEOUT);
  try {
    for (let i = 0; i <= MAX_REDIRECTS; i++) {
      await assertPublic(url);
      const response = await fetch(url, {
        signal,
        redirect: 'manual',
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; RecipeBook/1.0)', accept: 'text/html', 'accept-language': 'tr,en;q=0.8' },
      });
      const location = response.headers.get('location');
      if (response.status >= 300 && response.status < 400 && location) {
        await response.body?.cancel();
        url = new URL(location, url);
        continue;
      }
      if (response.status === 404 || response.status === 410) throw new ImportError('Bu sayfa bulunamadı. Linki kontrol et.');
      if (!response.ok) throw new ImportError(`Site sayfanın okunmasına izin vermedi. ${COPY_INSTEAD}`);
      if (!/html/.test(response.headers.get('content-type') ?? 'html')) throw new ImportError(`Bu link bir web sayfası değil. ${COPY_INSTEAD}`);
      return decode(await readBody(response), response.headers.get('content-type') ?? '');
    }
  } catch (e) {
    if (e instanceof ImportError) throw e;
    throw new ImportError(`Sayfa açılamadı. ${COPY_INSTEAD}`);
  }
  throw new ImportError(`Sayfa açılamadı. ${COPY_INSTEAD}`);
}

async function readBody(response: Response): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = response.body?.getReader();
  for (let part = await reader?.read(); part && !part.done; part = await reader!.read()) {
    size += part.value.length;
    if (size > MAX_BYTES) {
      await reader!.cancel();
      throw new ImportError(`Bu sayfa çok büyük. ${COPY_INSTEAD}`);
    }
    chunks.push(part.value);
  }
  return Buffer.concat(chunks);
}

/** Older Turkish sites still use windows-1254 */
function decode(body: Buffer, contentType: string): string {
  const charset = /charset=["']?([\w-]+)/i.exec(contentType) ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(body.toString('latin1', 0, 4096));
  try {
    return new TextDecoder(charset?.[1] ?? 'utf-8').decode(body);
  } catch {
    return body.toString('utf8');
  }
}

/**
 * The smallest text that still holds the recipe. Most recipe sites describe it for search
 * engines in a JSON-LD block, which is about 1% of the page; otherwise the visible text is used.
 */
export function recipeText(html: string): string {
  return structuredRecipe(html) ?? visibleText(html);
}

type Json = Record<string, unknown>;
const isObject = (x: unknown): x is Json => typeof x === 'object' && x !== null && !Array.isArray(x);
const asList = (x: unknown): unknown[] => (Array.isArray(x) ? x : x === undefined || x === null ? [] : [x]);
const plain = (x: unknown) => (typeof x === 'string' || typeof x === 'number' ? visibleText(String(x)).replace(/\s+/g, ' ') : '');

function structuredRecipe(html: string): string | null {
  for (const [, source] of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let json: unknown;
    try {
      // Raw line breaks inside strings are a common mistake on recipe sites
      json = JSON.parse(source!.replace(/[\u0000-\u001f]+/g, ' '));
    } catch {
      continue;
    }
    const nodes = asList(json).flatMap((x) => (isObject(x) ? [x, ...asList(x['@graph']), ...asList(x.mainEntity)] : []));
    const recipe = nodes.find((x): x is Json => isObject(x) && asList(x['@type']).includes('Recipe'));
    if (!recipe) continue;
    const ingredients = asList(recipe.recipeIngredient).map(plain).filter(Boolean);
    const steps = asList(recipe.recipeInstructions).flatMap(instructions).filter(Boolean);
    if (!ingredients.length || !steps.length) continue;
    return [
      `# ${plain(recipe.name)}`,
      plain(recipe.description),
      ...([['Yield', recipe.recipeYield], ['Category', recipe.recipeCategory], ['Prep time', recipe.prepTime], ['Cook time', recipe.cookTime]] as const)
        .map(([name, value]) => [name, asList(value).map(plain).filter(Boolean).join(', ')])
        .filter(([, value]) => value).map(([name, value]) => `${name}: ${value}`),
      '## Ingredients', ...ingredients.map((x) => `- ${x}`),
      '## Steps', ...steps.map((x) => `- ${x}`),
    ].filter(Boolean).join('\n');
  }
  return null;
}

/** Steps come as one text, a list of texts, HowToStep objects or sections of them */
function instructions(x: unknown): string[] {
  if (typeof x === 'string') return visibleText(x).split('\n');
  if (!isObject(x)) return [];
  if (x.itemListElement) return [x.name ? `(${plain(x.name)})` : '', ...asList(x.itemListElement).flatMap(instructions)];
  return [plain(x.text ?? x.name)];
}

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', deg: '°', frac12: '½', frac14: '¼', frac34: '¾', times: '×',
  ndash: '–', mdash: '—', hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', bull: '•',
  ccedil: 'ç', Ccedil: 'Ç', ouml: 'ö', Ouml: 'Ö', uuml: 'ü', Uuml: 'Ü', acirc: 'â', icirc: 'î', eacute: 'é', egrave: 'è',
};

function visibleText(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|template|svg|nav|footer|aside|iframe|select|button)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<\/?(p|div|br|h[1-6]|ul|ol|tr|table|section|article|header|title|dt|dd)\b[^>]*>/gi, '\n')
    .replace(/<\/?[a-z][^>]*>/gi, ' ')
    .replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec?: string, hex?: string, name?: string) => {
      if (name) return ENTITIES[name] ?? all;
      const code = dec ? Number(dec) : parseInt(hex!, 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ';
    })
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n[\s-]*(?=\n|$)/g, '\n')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}
