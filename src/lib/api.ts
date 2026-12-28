export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** status 0: the server could not be reached */
export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: method,
      ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new ApiError('İnternet bağlantısı yok. Bağlanınca yeniden dene.', 0);
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) throw new ApiError(data?.error ?? 'Sunucuya ulaşılamadı. Biraz sonra yeniden dene.', response.status);
  return data as T;
}

/** Corrupt or unavailable storage must not crash the app */
export const storage = {
  read<T>(key: string, fallback: T): T {
    try {
      const v = localStorage.getItem(key);
      return v === null ? fallback : (JSON.parse(v) as T);
    } catch {
      return fallback;
    }
  },
  write(key: string, value: unknown) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch { /* storage full or disabled */ }
  },
  remove(key: string) {
    try {
      localStorage.removeItem(key);
    } catch { /* storage disabled */ }
  },
};
