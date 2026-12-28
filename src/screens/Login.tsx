import { useState, type FormEvent } from 'react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.js';

export function Login() {
  const { refresh } = useStore();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api('POST', '/login', { password });
      await refresh();
    } catch (h) {
      setError((h as Error).message);
    }
  };
  return (
    <main className="login">
      <h1>Tarif Defteri</h1>
      <form onSubmit={submit}>
        <label>Parola<input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="button primary wide" disabled={!password}>Giriş yap</button>
      </form>
    </main>
  );
}
