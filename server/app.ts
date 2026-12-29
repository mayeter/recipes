import Anthropic from '@anthropic-ai/sdk';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import { PlanSchema } from '../shared/planning.js';
import { formatErrors, IngredientSchema, parseImport, RecipeSchema, type Recipe } from '../shared/recipe.js';
import { COLLECTIONS, type Query } from './database.js';
import { extractItems, extractRecipe, ImageSchema, MAX_TEXT, type RecipeSource } from './extract.js';
import { fetchPage, ImportError, recipeText } from './page.js';

const SESSION_COOKIE = 'session';
const SESSION_SECONDS = 180 * 86400;
const MAX_ATTEMPTS = 10;

interface AppOptions {
  db: () => Promise<Query>;
  /** When empty the app needs no password; only allowed locally */
  password?: string;
  production: boolean;
  /** Without it everything but the AI import works */
  anthropic?: Anthropic | undefined;
  /** Replaced in tests */
  loadPage?: (url: string) => Promise<string>;
}

const ExtractSchema = z.union([
  z.object({ url: z.string().max(2000) }),
  z.object({ text: z.string().trim().min(1) }),
  z.object({ images: z.array(ImageSchema).min(1).max(6) }),
]);

const ReceiptSchema = z.object({ images: z.array(ImageSchema).min(1).max(6) });
const changeSchema = <T extends z.ZodType>(item: T) => z.object({
  save: z.array(item).max(500).default([]),
  remove: z.array(z.string().max(40)).max(500).default([]),
});
const ChangeSchemas = { inventory: changeSchema(IngredientSchema), shopping: changeSchema(IngredientSchema), plans: changeSchema(PlanSchema) };

/** Uses ANTHROPIC_API_KEY; one retry and a short timeout, since someone is waiting for the answer */
export const anthropicFromEnv = () =>
  process.env.ANTHROPIC_API_KEY ? new Anthropic({ timeout: 60_000, maxRetries: 1 }) : undefined;

const sha256 = (s: string) => createHash('sha256').update(s).digest();
const safeEqual = (a: string, b: string) => timingSafeEqual(sha256(a), sha256(b));

export function createApp({ db, password, production, anthropic, loadPage = fetchPage }: AppOptions) {
  // The key derives from the password, so changing it ends every open session
  const sign = (expiresAt: string) => createHmac('sha256', `recipes-session:${password}`).update(expiresAt).digest('hex');
  const hasSession = (c: Context) => {
    if (!password) return true;
    const [expiresAt = '', signature = ''] = (getCookie(c, SESSION_COOKIE) ?? '').split('.');
    return Number(expiresAt) > Date.now() && safeEqual(signature, sign(expiresAt));
  };

  const app = new Hono().basePath('/api');

  app.onError((e, c) => {
    console.error(e);
    return c.json({ error: 'Sunucuda bir sorun oluştu. Biraz sonra yeniden dene.' }, 500);
  });
  app.notFound((c) => c.json({ error: 'Bulunamadı' }, 404));

  app.use(async (c, next) => {
    c.header('Cache-Control', 'no-store');
    if (production && (!password || password.length < 12)) {
      return c.json({ error: 'Sunucuda APP_PASSWORD ayarı eksik ya da 12 karakterden kısa.' }, 503);
    }
    return next();
  });

  app.post('/login', async (c) => {
    const body = (await c.req.json().catch(() => null)) as { password?: unknown } | null;
    if (typeof body?.password !== 'string') return c.json({ error: 'Parola gerekli' }, 400);
    if (password) {
      const query = await db();
      const ip = c.req.header('x-real-ip') ?? 'local';
      await query(`DELETE FROM login_attempts WHERE created_at < now() - interval '15 minutes'`);
      const [row] = await query('SELECT count(*)::int AS count FROM login_attempts WHERE ip = $1', [ip]);
      if (Number(row?.count) >= MAX_ATTEMPTS) return c.json({ error: 'Çok fazla deneme yapıldı. 15 dakika sonra yeniden dene.' }, 429);
      if (!safeEqual(body.password, password)) {
        await query('INSERT INTO login_attempts (ip) VALUES ($1)', [ip]);
        return c.json({ error: 'Parola yanlış' }, 401);
      }
      const expiresAt = String(Date.now() + SESSION_SECONDS * 1000);
      setCookie(c, SESSION_COOKIE, `${expiresAt}.${sign(expiresAt)}`, {
        httpOnly: true, secure: production, sameSite: 'Lax', path: '/', maxAge: SESSION_SECONDS,
      });
    }
    return c.json({ ok: true });
  });

  app.post('/logout', (c) => {
    deleteCookie(c, SESSION_COOKIE, { path: '/' });
    return c.json({ ok: true });
  });

  for (const path of ['recipes', ...COLLECTIONS].map((name) => `/${name}/*`)) {
    app.use(path, async (c, next) => (hasSession(c) ? next() : c.json({ error: 'Giriş gerekli' }, 401)));
  }

  app.get('/recipes', async (c) => {
    const query = await db();
    const [rows, ...lists] = await Promise.all([
      query('SELECT data FROM recipes ORDER BY updated_at DESC, id'),
      ...COLLECTIONS.map((name) => readCollection(query, name)),
    ]);
    return c.json({ recipes: rows.map((s) => s.data as Recipe), ...Object.fromEntries(COLLECTIONS.map((name, i) => [name, lists[i]])), passwordProtected: Boolean(password) });
  });

  app.put('/recipes/:id', async (c) => {
    const body = await c.req.json().catch(() => null);
    const result = RecipeSchema.safeParse(body);
    if (!result.success) return c.json({ error: formatErrors(result.error).join('\n') }, 400);
    if (result.data.id !== c.req.param('id')) return c.json({ error: 'Tarif kimliği uyuşmuyor' }, 400);
    await write(await db(), [result.data]);
    return c.json({ recipe: result.data });
  });

  app.post('/recipes/import', async (c) => {
    const { recipes, errors } = parseImport(await c.req.json().catch(() => null));
    if (errors.length) return c.json({ error: errors.join('\n') }, 400);
    await write(await db(), recipes);
    return c.json({ count: recipes.length });
  });

  /** Reads a recipe from a link, text or screenshots. Nothing is saved; the user checks it in the form first. */
  app.post('/recipes/extract', async (c) => {
    if (!anthropic) return c.json({ error: 'AI ile içe aktarma için sunucuda ANTHROPIC_API_KEY ayarı gerekli.' }, 503);
    const body = ExtractSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'Link, metin ya da en fazla 6 görüntü gönder.' }, 400);
    return aiAnswer(c, async () => {
      const source: RecipeSource = 'url' in body.data ? { text: recipeText(await loadPage(body.data.url)) } : body.data;
      if ('text' in source && !source.text) throw new ImportError('Bu sayfada okunabilir metin yok. Ekran görüntüsünü yükle.');
      if ('text' in source && source.text.length > MAX_TEXT) throw new ImportError('Bu metin çok uzun. Yalnızca tarif kısmını kopyalayıp yapıştır.');
      const recipe = await extractRecipe(anthropic, source);
      if ('url' in body.data) recipe.notes = [recipe.notes, `Kaynak: ${body.data.url}`].filter(Boolean).join('\n');
      return { recipe };
    });
  });

  /** Saves and removes in one go, so cooking never updates only half of the kitchen */
  for (const name of COLLECTIONS) {
    app.post(`/${name}`, async (c) => {
      const change = ChangeSchemas[name].safeParse(await c.req.json().catch(() => null));
      if (!change.success) return c.json({ error: formatErrors(change.error).join('\n') }, 400);
      const query = await db();
      await query(
        `WITH removed AS (DELETE FROM ${name} WHERE id IN (SELECT jsonb_array_elements_text($2::jsonb)))
         INSERT INTO ${name} (id, data)
         SELECT t->>'id', t FROM jsonb_array_elements($1::jsonb) AS t
         ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
        [JSON.stringify(change.data.save), JSON.stringify(change.data.remove)],
      );
      return c.json({ items: await readCollection(query, name) });
    });
  }

  /** Reads a receipt or groceries. Nothing is saved; the user checks the list first. */
  app.post('/inventory/extract', async (c) => {
    if (!anthropic) return c.json({ error: 'Fotoğraf okumak için sunucuda ANTHROPIC_API_KEY ayarı gerekli.' }, 503);
    const body = ReceiptSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'En fazla 6 görüntü gönder.' }, 400);
    return aiAnswer(c, async () => ({ items: await extractItems(anthropic, body.data.images) }));
  });

  app.delete('/recipes/:id', async (c) => {
    await (await db())('DELETE FROM recipes WHERE id = $1', [c.req.param('id')]);
    return c.json({ ok: true });
  });

  return app;
}

const readCollection = async (query: Query, name: (typeof COLLECTIONS)[number]) =>
  (await query(`SELECT data FROM ${name} ORDER BY id`)).map((s) => s.data);

/** Runs a job that calls Claude and explains failures in words the user can act on */
async function aiAnswer(c: Context, job: () => Promise<object>) {
  try {
    return c.json(await job());
  } catch (e) {
    if (e instanceof ImportError) return c.json({ error: e.message }, 422);
    if (!(e instanceof Anthropic.APIError)) throw e;
    console.error(e);
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
      return c.json({ error: 'API anahtarı kabul edilmedi. Vercel\'deki ANTHROPIC_API_KEY ayarını kontrol et.' }, 502);
    }
    if (e instanceof Anthropic.BadRequestError) return c.json({ error: 'AI isteği kabul etmedi. Claude Console\'da bakiye ve harcama sınırını kontrol et.' }, 502);
    return c.json({ error: 'AI şu an yanıt vermiyor. Biraz sonra yeniden dene.' }, 502);
  }
}

/** A single query, so either every recipe is saved or none */
async function write(query: Query, recipes: Recipe[]) {
  await query(
    `INSERT INTO recipes (id, data)
     SELECT t->>'id', t FROM jsonb_array_elements($1::jsonb) AS t
     ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
    [JSON.stringify(recipes)],
  );
}
