import { useState } from 'react';
import { Link } from 'react-router';
import { exportRecipes, parseImport, type Recipe } from '../../shared/recipe.js';
import { useStore } from '../lib/store.js';

export function Settings() {
  const { recipes, importRecipes, logout, passwordProtected } = useStore();
  const [pending, setPending] = useState<Recipe[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const download = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(exportRecipes(recipes), null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `tarifler-${new Date().toLocaleDateString('sv')}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const selectFile = async (file: File | undefined) => {
    setMessage('');
    setPending([]);
    setErrors([]);
    if (!file) return;
    try {
      const s = parseImport(JSON.parse(await file.text()));
      setPending(s.recipes);
      setErrors(s.errors);
    } catch {
      setErrors(['Bu dosya geçerli bir JSON değil.']);
    }
  };

  const overwritten = pending.filter((b) => recipes.some((t) => t.id === b.id));
  const confirmImport = async () => {
    setBusy(true);
    try {
      await importRecipes(pending);
      setMessage(`${pending.length} tarif içe aktarıldı.`);
      setPending([]);
      setErrors([]);
    } catch (e) {
      setErrors([(e as Error).message]);
    }
    setBusy(false);
  };

  return (
    <main>
      <nav className="bar"><Link to="/" className="button plain">← Tarifler</Link></nav>
      <h1>Ayarlar</h1>
      <section>
        <h2>Yedekle</h2>
        <p>Bütün tariflerini tek bir JSON dosyası olarak indir.</p>
        <button className="button" disabled={!recipes.length} onClick={download}>{recipes.length} tarifi indir</button>
      </section>
      <section>
        <h2>Geri yükle</h2>
        <label>JSON dosyası seç
          <input type="file" accept=".json,application/json" onChange={(e) => { void selectFile(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        {errors.length > 0 && <div className="error" role="alert"><p>Şunlar alınamadı:</p>{errors.map((h) => <p key={h}>{h}</p>)}</div>}
        {pending.length > 0 && (
          <div className="notice">
            <p>{pending.length - overwritten.length} yeni tarif eklenecek.</p>
            {overwritten.length > 0 && <p>Şu tariflerin üzerine yazılacak: {overwritten.map((t) => t.title).join(', ')}</p>}
            <button className="button primary" disabled={busy} onClick={confirmImport}>İçe aktar</button>
          </div>
        )}
        {message && <p role="status">{message}</p>}
      </section>
      {passwordProtected && (
        <section>
          <h2>Oturum</h2>
          <button className="button" onClick={() => logout().catch((e: Error) => setErrors([e.message]))}>Bu cihazdan çıkış yap</button>
        </section>
      )}
    </main>
  );
}
