import { beforeEach, expect, test } from 'vitest';
import { createApp } from '../server/app.js';
import { localDatabase, type Query } from '../server/database.js';

const PASSWORD = 'cok-gizli-parola';
const dbPromise = localDatabase();
const db = (): Promise<Query> => dbPromise;
const app = createApp({ db, password: PASSWORD, production: true });
const recipe = (id: string) => ({ id, title: `Tarif ${id}`, ingredients: [{ id: '1', name: 'su', amount: 1, unit: 'l' }], steps: [{ text: '{1} kaynat' }] });

const send = (method: string, path: string, body?: unknown, cookie = '', a = app) =>
  a.request(`/api${path}`, {
    method: method,
    headers: { 'content-type': 'application/json', cookie: cookie, 'x-real-ip': '1.1.1.1' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const login = async () => (await send('POST', '/login', { password: PASSWORD })).headers.get('set-cookie')!.split(';')[0]!;

beforeEach(async () => {
  await (await dbPromise)('TRUNCATE recipes, login_attempts');
});

test('every recipe endpoint requires a session', async () => {
  for (const [y, path, g] of [['GET', '/recipes'], ['PUT', '/recipes/a', recipe('a')], ['DELETE', '/recipes/a'], ['POST', '/recipes/import', [recipe('a')]]] as const) {
    expect((await send(y, path, g)).status, `${y} ${path}`).toBe(401);
  }
  const forged = `session=${Date.now() + 1e9}.${'0'.repeat(64)}`;
  expect((await send('GET', '/recipes', undefined, forged)).status).toBe(401);
});

test('creates, updates and deletes', async () => {
  const c = await login();
  expect((await send('PUT', '/recipes/a', recipe('a'), c)).status).toBe(200);
  await send('PUT', '/recipes/a', { ...recipe('a'), title: 'Yeni ad' }, c);
  const { recipes } = await (await send('GET', '/recipes', undefined, c)).json();
  expect(recipes).toHaveLength(1);
  expect(recipes[0]).toMatchObject({ title: 'Yeni ad', steps: [{ order: 1, phase: 'cook' }] });
  await send('DELETE', '/recipes/a', undefined, c);
  expect((await (await send('GET', '/recipes', undefined, c)).json()).recipes).toEqual([]);
});

test('writes nothing when an import has errors', async () => {
  const c = await login();
  const y = await send('POST', '/recipes/import', { version: 1, recipes: [recipe('a'), { ...recipe('b'), title: '' }] }, c);
  expect(y.status).toBe(400);
  expect((await (await send('GET', '/recipes', undefined, c)).json()).recipes).toEqual([]);
  expect(await (await send('POST', '/recipes/import', [recipe('a'), recipe('b')], c)).json()).toEqual({ count: 2 });
});

test('locks after too many wrong passwords', async () => {
  for (let i = 0; i < 10; i++) expect((await send('POST', '/login', { password: 'x' })).status).toBe(401);
  expect((await send('POST', '/login', { password: PASSWORD })).status).toBe(429);
});

test('refuses to run in production without a password', async () => {
  const unprotectedApp = createApp({ db, production: true });
  expect((await send('GET', '/recipes', undefined, '', unprotectedApp)).status).toBe(503);
});

test('Vercel entry point forwards requests to the app', async () => {
  const { GET } = await import('../api/index.js');
  const y = await GET(new Request('https://example.test/api/recipes'));
  expect(y.status).toBe(503);
  expect((await y.json()).error).toContain('APP_PASSWORD');
});

test('keeps the kitchen inventory', async () => {
  expect((await send('POST', '/inventory', {})).status).toBe(401);
  const c = await login();
  const item = (id: string, amount: number | null) => ({ id, name: `süt ${id}`, amount, unit: 'l' });
  await send('POST', '/inventory', { save: [item('a', 1), item('b', null)] }, c);
  const y = await send('POST', '/inventory', { save: [item('a', 0.5)], remove: ['b'] }, c);
  expect((await y.json()).items).toEqual([item('a', 0.5)]);
  expect((await send('POST', '/inventory', { save: [item('a', -1)], remove: ['a'] }, c)).status).toBe(400);
  expect((await (await send('GET', '/recipes', undefined, c)).json()).inventory).toEqual([item('a', 0.5)]);
  expect((await (await send('POST', '/inventory', { remove: ['a'] }, c)).json()).items).toEqual([]);
  expect((await send('POST', '/inventory/extract', { images: [] }, c)).status).toBe(503);
});

test('keeps plans and the shopping list', async () => {
  expect((await send('POST', '/plans', {})).status).toBe(401);
  expect((await send('POST', '/shopping', {})).status).toBe(401);
  const c = await login();
  const plan = { id: 'p', recipeId: 'a', date: '2026-12-30', time: '19:00', servings: 4 };
  expect((await (await send('POST', '/plans', { save: [plan] }, c)).json()).items).toEqual([plan]);
  expect((await send('POST', '/plans', { save: [{ ...plan, date: 'yarın' }] }, c)).status).toBe(400);
  await send('POST', '/shopping', { save: [{ id: 's', name: 'ekmek' }] }, c);
  expect(await (await send('GET', '/recipes', undefined, c)).json()).toMatchObject({ plans: [plan], shopping: [{ name: 'ekmek' }] });
});
