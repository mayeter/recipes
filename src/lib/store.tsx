import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Recipe } from '../../shared/recipe.js';
import { api, ApiError } from './api.js';

const CACHE_NAME = 'recipe-data';
const CACHE_URL = '/offline/recipes.json';

/** Keeps the last seen recipes on the device for offline use */
const cache = {
  async read(): Promise<Recipe[] | null> {
    try {
      return (await (await (await caches.open(CACHE_NAME)).match(CACHE_URL))?.json()) ?? null;
    } catch {
      return null;
    }
  },
  async write(recipes: Recipe[]) {
    try {
      await (await caches.open(CACHE_NAME)).put(CACHE_URL, new Response(JSON.stringify(recipes)));
    } catch { /* no cache without HTTPS */ }
  },
  async remove() {
    try {
      await caches.delete(CACHE_NAME);
    } catch { /* same as above */ }
  },
};

type Status = 'loading' | 'login' | 'ready' | 'error';
interface Store {
  status: Status;
  error: string;
  offline: boolean;
  passwordProtected: boolean;
  recipes: Recipe[];
  refresh(): Promise<void>;
  save(t: Recipe): Promise<void>;
  remove(id: string): Promise<void>;
  importRecipes(t: Recipe[]): Promise<void>;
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

  const apply = useCallback((t: Recipe[]) => {
    setRecipes(t);
    void cache.write(t);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const v = await api<{ recipes: Recipe[]; passwordProtected: boolean }>('GET', '/recipes');
      apply(v.recipes);
      setPasswordProtected(v.passwordProtected);
      setOffline(false);
      setStatus('ready');
    } catch (e) {
      const h = e as ApiError;
      if (h.status === 401) return setStatus('login');
      const cached = await cache.read();
      if (cached) {
        setRecipes(cached);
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
    void cache.read().then((k) => {
      if (k) {
        setRecipes((t) => (t.length ? t : k));
        setStatus((d) => (d === 'loading' ? 'ready' : d));
      }
      return refresh();
    });
    const onOnline = () => void refresh();
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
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
      status, error, offline, passwordProtected, recipes, refresh,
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
      async logout() {
        await api('POST', '/logout');
        await cache.remove();
        setRecipes([]);
        setStatus('login');
      },
    };
  }, [status, error, offline, passwordProtected, recipes, refresh, apply]);

  return <StoreContext value={store}>{children}</StoreContext>;
}
