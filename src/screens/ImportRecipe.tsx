import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { createId, findJson, parseImport, type Recipe } from '../../shared/recipe.js';
import { api, ApiError } from '../lib/api.js';
import { MAX_IMAGES, prepareImages } from '../lib/images.js';
import { useStore } from '../lib/store.js';

const ARTIFACT_LINK = /claude\.ai\/(?:public\/)?artifacts?\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})/i;

/** A link on its own, or the short text apps add when sharing one */
function findLink(input: string): string | undefined {
  const links = input.match(/https?:\/\/\S+/g);
  return links?.length === 1 && input.trim().length - links[0]!.length < 200 && !input.trim().slice(0, -links[0]!.length).includes('\n') ? links[0] : undefined;
}

export function ImportRecipe() {
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [artifactId, setArtifactId] = useState('');
  const [busy, setBusy] = useState(false);
  const { refresh } = useStore();

  /** The only path that costs money: everything readable without AI is handled before it */
  const extract = async (body: () => Promise<unknown>) => {
    setErrors([]);
    setArtifactId('');
    setBusy(true);
    try {
      const { recipe } = await api<{ recipe: Recipe }>('POST', '/recipes/extract', await body());
      void navigate('/recipes/new', { state: { recipe, fromAi: true } });
    } catch (e) {
      setBusy(false);
      if (e instanceof ApiError && e.status === 401) return void refresh();
      setErrors([(e as Error).message]);
    }
  };

  const read = (input: string) => {
    setErrors([]);
    setArtifactId('');
    if (!input.trim()) return setErrors(['Panoda metin yok. Önce tarifi kopyala.']);
    const json = findJson(input);
    if (json === undefined) {
      const id = ARTIFACT_LINK.exec(input)?.[1];
      if (id) return setArtifactId(id);
      const url = findLink(input);
      return void extract(async () => (url ? { url } : { text: input }));
    }
    const result = parseImport(json);
    if (result.errors.length) return setErrors(result.errors);
    if (result.recipes.length !== 1) return setErrors([`Burada ${result.recipes.length} tarif var. Toplu yedekleri Ayarlar ekranından dosya olarak yükle.`]);
    // Always a new recipe: pasting must not overwrite a saved one
    void navigate('/recipes/new', { state: { recipe: { ...result.recipes[0], id: createId() } } });
  };

  const readClipboard = async () => {
    try {
      const input = await navigator.clipboard.readText();
      setText(input);
      read(input);
    } catch {
      setErrors(['Panoya erişilemedi. Kutuya basılı tutup kendin yapıştır.']);
    }
  };

  return (
    <main>
      <nav className="bar"><Link to="/" className="button plain">← Tarifler</Link></nav>
      <h1>İçe aktar</h1>
      <p>Bir tarifin linkini, metnini ya da ekran görüntüsünü ver. Kaydetmeden önce kontrol edeceksin.</p>
      <button className="button primary wide" disabled={busy} onClick={() => void readClipboard()}>Panodan yapıştır</button>
      <label className="button wide file-button" data-disabled={busy || undefined}>
        Ekran görüntüsü seç
        <input type="file" accept="image/*" multiple disabled={busy} onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length) void extract(async () => ({ images: await prepareImages(files) }));
        }} />
      </label>
      <p className="hint">Instagram gönderileri için açıklamanın ekran görüntüsünü al. Uzunsa birkaç tane seçebilirsin, en fazla {MAX_IMAGES}.</p>
      {busy && <p className="notice" role="status">Tarif okunuyor, biraz sürebilir…</p>}
      <section>
        <label>Link veya metin<textarea rows={6} className="paste-box" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} /></label>
        {errors.length > 0 && <div className="error" role="alert">{errors.map((e) => <p key={e}>{e}</p>)}</div>}
        {artifactId && (
          <div className="notice" role="status">
            <p>Claude, tarifin yalnızca linkten okunmasına izin vermiyor. Şöyle alabilirsin:</p>
            <ol>
              <li><a href={`https://claude.ai/api/published_artifacts/${artifactId}`} target="_blank" rel="noreferrer">Tarifin içeriğini aç</a>, tümünü seçip kopyala.</li>
              <li>Buraya dönüp <strong>Panodan yapıştır</strong>'a dokun.</li>
            </ol>
            <p>Hata çıkarsa önce <a href={`https://claude.ai/public/artifacts/${artifactId}`} target="_blank" rel="noreferrer">tarif sayfasını</a> aç, sonra yeniden dene.</p>
          </div>
        )}
        <button className="button wide" disabled={busy || !text.trim()} onClick={() => read(text)}>Tarife dönüştür</button>
      </section>
    </main>
  );
}
