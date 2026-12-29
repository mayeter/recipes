export type Row = Record<string, unknown>;
/** Small interface shared by Neon and PGlite */
export type Query = (sql: string, params?: unknown[]) => Promise<Row[]>;

/** Small shared lists that are loaded together and changed item by item */
export const COLLECTIONS = ['inventory', 'shopping', 'plans'] as const;

const TABLES = [
  `CREATE TABLE IF NOT EXISTS recipes (
    id text PRIMARY KEY,
    data jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  ...COLLECTIONS.map((name) => `CREATE TABLE IF NOT EXISTS ${name} (
    id text PRIMARY KEY,
    data jsonb NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`),
  `CREATE TABLE IF NOT EXISTS login_attempts (
    ip text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
];

export async function createTables(query: Query): Promise<Query> {
  for (const sql of TABLES) await query(sql);
  return query;
}

async function connect(): Promise<Query> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { neon } = await import('@neondatabase/serverless');
    const sql = neon(url);
    return createTables(async (text, params) => (await sql.query(text, params)) as Row[]);
  }
  if (process.env.VERCEL) throw new Error('DATABASE_URL tanımlı değil');
  return localDatabase(process.env.DATA_DIR ?? '.data');
}

/** Embedded Postgres for local development and tests; in-memory without a directory */
export async function localDatabase(directory?: string): Promise<Query> {
  // Imported through a variable to keep PGlite out of the Vercel bundle
  const moduleName = '@electric-sql/pglite';
  const { PGlite } = (await import(/* @vite-ignore */ moduleName)) as typeof import('@electric-sql/pglite');
  const db = directory ? new PGlite(directory) : new PGlite();
  return createTables(async (text, params) => (await db.query<Row>(text, params)).rows);
}

// globalThis: the directory must not be opened twice when Vite reloads its config
const globals = globalThis as { __recipeDb?: Promise<Query> };
export function database(): Promise<Query> {
  globals.__recipeDb ??= connect().catch((e) => {
    globals.__recipeDb = undefined; // retry on the next request
    throw e;
  });
  return globals.__recipeDb;
}
