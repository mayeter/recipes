import Anthropic from '@anthropic-ai/sdk';
import { expect, test } from 'vitest';
import { createApp } from '../server/app.js';
import { localDatabase } from '../server/database.js';
import { toRecipe, type Answer } from '../server/extract.js';
import { assertPublic, fetchPage, recipeText } from '../server/page.js';
import { groupTags, matchesTags } from '../shared/tags.js';

const pudding: Answer = {
  found: true, title: 'Ahududulu chia puding', description: '', servings: null,
  ingredients: [
    { name: 'ahududu', amount: 225, unit: 'g' },
    { name: 'chia tohumu', amount: 3, unit: 'tbsp' },
    { name: 'bitter çikolata (%70), eritilmiş', amount: 50, unit: 'g' },
    { name: 'granola (isteğe bağlı)', amount: null, unit: 'piece' },
  ],
  steps: [
    { ahead: false, title: 'Ez', text: '{1} çatalla ez, {2} ekle.', minutes: null },
    { ahead: true, title: 'Beklet', text: 'En az 4-6 saat ya da bir gece beklet.', minutes: 240 },
    { ahead: false, title: 'Kapla', text: '{3} üzerine dök, {9} ile süsle.', minutes: 0 },
  ],
  notes: '', tags: ['Tatlı', 'Meyve'],
};

/** An app whose Claude client talks to a stub; returns the requests it received */
function setup(reply: { status?: number; stop_reason?: string; answer?: unknown } = {}, page = '') {
  const requests: any[] = [];
  const anthropic = new Anthropic({
    apiKey: 'test', maxRetries: 0,
    fetch: async (_url, init) => {
      requests.push(JSON.parse(String(init?.body)));
      if (reply.status) return Response.json({ type: 'error', error: { type: 'x', message: 'x' } }, { status: reply.status });
      return Response.json({
        id: 'm', type: 'message', role: 'assistant', model: 'x', stop_reason: reply.stop_reason ?? 'end_turn', stop_sequence: null,
        content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'text', text: JSON.stringify(reply.answer ?? pudding) }],
        usage: { input_tokens: 1000, output_tokens: 1000 },
      });
    },
  });
  const app = createApp({ db: localDatabase, production: false, anthropic, loadPage: async () => page });
  const extract = async (body: unknown, path = '/recipes/extract') => {
    const r = await app.request(`/api${path}`, { method: 'POST', body: JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  return { requests, extract };
}

const jsonLd = (recipe: unknown) => `<html><head><script type="application/ld+json">${JSON.stringify(recipe)}</script></head><body><p>Reklam</p></body></html>`;

test('turns the answer into a recipe and keeps the step order', () => {
  const r = toRecipe(pudding);
  expect(r.servings).toBe(4);
  expect(r.notes).toContain('porsiyon yazmıyor');
  expect(r.ingredients[3]).toMatchObject({ id: '0004', amount: null, unit: '' });
  expect(r.steps.map((s) => [s.phase, s.title, s.duration])).toEqual([['prep', 'Ez', null], ['prep', 'Beklet', 14400], ['cook', 'Kapla', null]]);
  expect(r.steps[0]!.text).toBe('{0001} çatalla ez, {0002} ekle.');
  expect(r.steps[2]!.text).toBe('{0003} üzerine dök, 9 ile süsle.');
});

test('reads structured data in its common shapes', () => {
  const text = recipeText(jsonLd({
    '@graph': [{ '@type': 'WebPage' }, {
      '@type': ['Recipe'], name: 'K&ouml;fte', recipeIngredient: ['500 g k&#305;yma'],
      recipeInstructions: [{ '@type': 'HowToSection', name: 'Harç', itemListElement: [{ '@type': 'HowToStep', text: '<p>Yoğur.</p>' }] }, 'Pişir.'],
    }],
  }));
  expect(text).toBe('# Köfte\n## Ingredients\n- 500 g kıyma\n## Steps\n- (Harç)\n- Yoğur.\n- Pişir.');
});

test('falls back to the visible text', () => {
  const page = '<script type="application/ld+json">{bozuk</script><nav>Menü</nav><h1>Pilav</h1><ul><li>1 su barda&#287;ı pirin&ccedil;</li></ul><style>a{}</style><p>Haşla&nbsp;ve <b>dinlendir</b>.</p>';
  expect(recipeText(page)).toBe('Pilav\n- 1 su bardağı pirinç\nHaşla ve dinlendir .');
});

test('sends a link as short text and adds the source', async () => {
  const { requests, extract } = setup({}, jsonLd({ '@type': 'Recipe', name: 'A', recipeIngredient: ['1 su'], recipeInstructions: 'İç.' }));
  const r = await extract({ url: 'https://example.com/a' });
  expect(r.status).toBe(200);
  expect(r.body.recipe.notes).toContain('Kaynak: https://example.com/a');
  expect(requests[0].messages[0].content).toEqual([{ type: 'text', text: '# A\n## Ingredients\n- 1 su\n## Steps\n- İç.' }]);
  expect(requests[0]).toMatchObject({ model: 'claude-haiku-5-5', output_config: { effort: 'low', format: { type: 'json_schema' } } });
});

test('sends screenshots as images', async () => {
  const { requests, extract } = setup();
  expect((await extract({ images: [{ type: 'image/jpeg', data: 'QUJD' }] })).status).toBe(200);
  expect(requests[0].messages[0].content[0].source).toEqual({ type: 'base64', media_type: 'image/jpeg', data: 'QUJD' });
});

test('explains what went wrong', async () => {
  const error = async (reply: Parameters<typeof setup>[0], body: unknown = { text: 'x' }) => (await setup(reply).extract(body)).body.error;
  expect(await error({ answer: { ...pudding, found: false } })).toBe('Burada bir tarif bulunamadı.');
  expect(await error({ stop_reason: 'max_tokens' })).toContain('uzun');
  expect(await error({ stop_reason: 'refusal' })).toContain('işlemedi');
  expect(await error({ answer: { bad: 1 } })).toContain('okunamadı');
  expect(await error({ status: 401 })).toContain('ANTHROPIC_API_KEY');
  expect(await error({ status: 400 })).toContain('bakiye');
  expect(await error({ status: 529 })).toContain('yanıt vermiyor');
  expect(await error({}, { text: 'x'.repeat(100_001) })).toContain('çok uzun');
  expect(await error({}, { images: [] })).toContain('en fazla 6');
  expect(await error({}, { url: 'https://example.com' })).toContain('okunabilir metin yok');
});

test('needs a session and a key', async () => {
  const locked = createApp({ db: localDatabase, password: 'cok-gizli-parola', production: true });
  expect((await locked.request('/api/recipes/extract', { method: 'POST', body: '{}' })).status).toBe(401);
  const open = createApp({ db: localDatabase, production: false });
  expect((await open.request('/api/recipes/extract', { method: 'POST', body: '{"text":"a"}' })).status).toBe(503);
});

test('does not open internal addresses', async () => {
  for (const u of ['http://127.0.0.1/', 'http://localhost:5173/', 'http://[::1]/', 'http://[::ffff:10.0.0.1]/', 'http://2130706433/', 'http://169.254.169.254/', 'file:///etc/passwd']) {
    await expect(fetchPage(u), u).rejects.toThrow(/internete açık değil|Yalnızca http/);
  }
  await assertPublic(new URL('https://104.20.42.35/'));
  await assertPublic(new URL('https://[2606:4700::6812:1]/'));
  await expect(fetchPage('https://www.instagram.com/p/x/')).rejects.toThrow('giriş yapmadan');
});

test('filters tags: any within a group, every group', () => {
  const recipe = ['Salata', 'tavuk', 'akşam'];
  expect(matchesTags(recipe, [])).toBe(true);
  expect(matchesTags(recipe, ['Çorba', 'Salata'])).toBe(true);
  expect(matchesTags(recipe, ['Salata', 'Tavuk'])).toBe(true);
  expect(matchesTags(recipe, ['Salata', 'Balık'])).toBe(false);
  expect(matchesTags(recipe, ['akşam', 'pratik'])).toBe(false);
  expect(groupTags(recipe).map((g) => [g.name, g.tags])).toEqual([['Tür', ['Salata']], ['Ana malzeme', ['tavuk']], ['Diğer', ['akşam']]]);
});

test('reads groceries from a receipt', async () => {
  const image = { images: [{ type: 'image/jpeg', data: 'QUJD' }] };
  const { extract } = setup({ answer: { items: [{ name: 'süt', amount: 2, unit: 'l' }, { name: 'yumurta', amount: 15, unit: 'piece' }, { name: ' ', amount: 1, unit: 'g' }, { name: 'maydanoz', amount: 0, unit: 'bunch' }] } });
  const r = await extract(image, '/inventory/extract');
  expect(r.body.items.map((i: any) => [i.name, i.amount, i.unit])).toEqual([['süt', 2, 'l'], ['yumurta', 15, ''], ['maydanoz', null, 'bunch']]);
  expect((await setup({ answer: { items: [] } }).extract(image, '/inventory/extract')).body.error).toContain('yiyecek bulunamadı');
});
