import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { InventoryItem } from '../../shared/inventory.js';
import type { Plan } from '../../shared/planning.js';
import type { Recipe } from '../../shared/recipe.js';
import { api, ApiError } from './api.js';

const CACHE_NAME = 'recipe-data';
const RECIPES_URL = '/offline/recipes.json';
const LISTS_URL = '/offline/lists.json';

export interface Lists { inventory: InventoryItem[]; shopping: InventoryItem[]; plans: Plan[] }
const EMPTY: Lists = { inventory: [], shopping: [], plans: [] };

/** Keeps the last seen recipes and kitchen on the device for offline use */
const cache = {
  async read<T>(url: string): Promise<T | null> {
    try {
      return (await (await (await caches.open(CACHE_NAME)).match(url))?.json()) ?? null;
    } catch {
      return null;
    }
  },
  async write(url: string, data: unknown) {
    try {
      await (await caches.open(CACHE_NAME)).put(url, new Response(JSON.stringify(data)));
    } catch { /* no cache without HTTPS */ }
  },
  async remove() {
    try {
      await caches.delete(CACHE_NAME);
    } catch { /* same as above */ }
  },
};

type Status = 'loading' | 'login' | 'ready' | 'error';
interface Store extends Lists {
  status: Status;
  error: string;
  offline: boolean;
  passwordProtected: boolean;
  recipes: Recipe[];
  refresh(): Promise<void>;
  save(t: Recipe): Promise<void>;
  remove(id: string): Promise<void>;
  importRecipes(t: Recipe[]): Promise<void>;
  /** Adds or replaces and removes items of one shared list */
  change<K extends keyof Lists>(list: K, change: { save?: Lists[K]; remove?: string[] }): Promise<void>;
  logout(): Promise<void>;
}

const StoreContext = createContext<Store | null>(null);
export const useStore = () => useContext(StoreContext)!;

export function StoreProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(false);
  const [passwordProtected, setPasswordProtected] = useState(false);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [lists, setLists] = useState(EMPTY);

  const apply = useCallback((t: Recipe[]) => {
    setRecipes(t);
    void cache.write(RECIPES_URL, t);
  }, []);
  // Written from here, as changes to two lists may overlap
  useEffect(() => { if (lists !== EMPTY) void cache.write(LISTS_URL, lists); }, [lists]);

  const refresh = useCallback(async () => {
    try {
      const v = await api<Lists & { recipes: Recipe[]; passwordProtected: boolean }>('GET', '/recipes');
      apply(v.recipes);
      setLists({ inventory: v.inventory, shopping: v.shopping, plans: v.plans });
      setPasswordProtected(v.passwordProtected);
      setOffline(false);
      setStatus('ready');
    } catch (e) {
      const h = e as ApiError;
      if (h.status === 401) return setStatus('login');
      const cached = await cache.read<Recipe[]>(RECIPES_URL);
      if (cached) {
        setRecipes(cached);
        setLists((await cache.read<Lists>(LISTS_URL)) ?? EMPTY);
        setOffline(true);
        setStatus('ready');
      } else {
        setError(h.message);
        setStatus((d) => (d === 'ready' ? d : 'error'));
      }
    }
  }, [apply]);

  useEffect(() => {
    // Show the local copy first instead of waiting on slow kitchen Wi-Fi
    void Promise.all([cache.read<Recipe[]>(RECIPES_URL), cache.read<Lists>(LISTS_URL)]).then(([k, saved]) => {
      if (k) {
        setLists((l) => (l === EMPTY ? (saved ?? EMPTY) : l));
        setRecipes((t) => (t.length ? t : k));
        setStatus((d) => (d === 'loading' ? 'ready' : d));
      }
      return refresh();
    });
    const onOnline = () => void refresh();
    // Someone else may have changed the lists, or a new day may have begun
    const onVisible = () => { if (document.visibilityState === 'visible') onOnline(); };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  const store = useMemo<Store>(() => {
    const guard = async <T,>(job: Promise<T>) => {
      try {
        return await job;
      } catch (e) {
        if ((e as ApiError).status === 401) setStatus('login');
        throw e;
      }
    };
    return {
      status, error, offline, passwordProtected, recipes, ...lists, refresh,
      async save(t) {
        const { recipe } = await guard(api<{ recipe: Recipe }>('PUT', `/recipes/${t.id}`, t));
        apply([recipe, ...recipes.filter((x) => x.id !== t.id)]);
      },
      async remove(id) {
        await guard(api('DELETE', `/recipes/${id}`));
        apply(recipes.filter((x) => x.id !== id));
      },
      async importRecipes(next) {
        await guard(api('POST', '/recipes/import', { version: 1, recipes: next }));
        await refresh();
      },
      async change(list, change) {
        const { items } = await guard(api<{ items: Lists[typeof list] }>('POST', `/${list}`, change));
        setLists((l) => ({ ...l, [list]: items }));
      },
      async logout() {
        await api('POST', '/logout');
        await cache.remove();
        setRecipes([]);
        setLists(EMPTY);
        setStatus('login');
      },
    };
  }, [status, error, offline, passwordProtected, recipes, lists, refresh, apply]);

  return <StoreContext value={store}>{children}</StoreContext>;
}
