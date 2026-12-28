import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { formatErrors, parseImport, RecipeSchema, type Recipe } from '../shared/recipe.js';
import type { Query } from './database.js';

const SESSION_COOKIE = 'session';
const SESSION_SECONDS = 180 * 86400;
const MAX_ATTEMPTS = 10;

interface AppOptions {
  db: () => Promise<Query>;
  /** When empty the app needs no password; only allowed locally */
  password?: string;
  production: boolean;
}

const sha256 = (s: string) => createHash('sha256').update(s).digest();
const safeEqual = (a: string, b: string) => timingSafeEqual(sha256(a), sha256(b));

export function createApp({ db, password, production }: AppOptions) {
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

  app.use('/recipes/*', async (c, next) => (hasSession(c) ? next() : c.json({ error: 'Giriş gerekli' }, 401)));

  app.get('/recipes', async (c) => {
    const rows = await (await db())('SELECT data FROM recipes ORDER BY updated_at DESC, id');
    return c.json({ recipes: rows.map((s) => s.data as Recipe), passwordProtected: Boolean(password) });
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

  app.delete('/recipes/:id', async (c) => {
    await (await db())('DELETE FROM recipes WHERE id = $1', [c.req.param('id')]);
    return c.json({ ok: true });
  });

  return app;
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
