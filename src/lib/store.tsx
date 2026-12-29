import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { InventoryItem } from '../../shared/inventory.js';
import type { Recipe } from '../../shared/recipe.js';
import { api, ApiError } from './api.js';

const CACHE_NAME = 'recipe-data';
const RECIPES_URL = '/offline/recipes.json';
const INVENTORY_URL = '/offline/inventory.json';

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
interface Store {
  status: Status;
  error: string;
  offline: boolean;
  passwordProtected: boolean;
  recipes: Recipe[];
  inventory: InventoryItem[];
  refresh(): Promise<void>;
  save(t: Recipe): Promise<void>;
  remove(id: string): Promise<void>;
  importRecipes(t: Recipe[]): Promise<void>;
  changeInventory(change: { save?: InventoryItem[]; remove?: string[] }): Promise<void>;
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
  const [inventory, setInventory] = useState<InventoryItem[]>([]);

  const apply = useCallback((t: Recipe[]) => {
    setRecipes(t);
    void cache.write(RECIPES_URL, t);
  }, []);
  const applyInventory = useCallback((items: InventoryItem[]) => {
    setInventory(items);
    void cache.write(INVENTORY_URL, items);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const v = await api<{ recipes: Recipe[]; inventory: InventoryItem[]; passwordProtected: boolean }>('GET', '/recipes');
      apply(v.recipes);
      applyInventory(v.inventory);
      setPasswordProtected(v.passwordProtected);
      setOffline(false);
      setStatus('ready');
    } catch (e) {
      const h = e as ApiError;
      if (h.status === 401) return setStatus('login');
      const cached = await cache.read<Recipe[]>(RECIPES_URL);
      if (cached) {
        setRecipes(cached);
        setInventory((await cache.read<InventoryItem[]>(INVENTORY_URL)) ?? []);
        setOffline(true);
        setStatus('ready');
      } else {
        setError(h.message);
        setStatus((d) => (d === 'ready' ? d : 'error'));
      }
    }
  }, [apply, applyInventory]);

  useEffect(() => {
    // Show the local copy first instead of waiting on slow kitchen Wi-Fi
    void Promise.all([cache.read<Recipe[]>(RECIPES_URL), cache.read<InventoryItem[]>(INVENTORY_URL)]).then(([k, items]) => {
      if (k) {
        setInventory((i) => (i.length ? i : (items ?? [])));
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
      status, error, offline, passwordProtected, recipes, inventory, refresh,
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
      async changeInventory(change) {
        applyInventory((await guard(api<{ inventory: InventoryItem[] }>('POST', '/inventory', change))).inventory);
      },
      async logout() {
        await api('POST', '/logout');
        await cache.remove();
        setRecipes([]);
        setInventory([]);
        setStatus('login');
      },
    };
  }, [status, error, offline, passwordProtected, recipes, inventory, refresh, apply, applyInventory]);

  return <StoreContext value={store}>{children}</StoreContext>;
}
