import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { createId, findJson, parseImport } from '../../shared/recipe.js';

const ARTIFACT_LINK = /claude\.ai\/(?:public\/)?artifacts?\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})/i;

export function PasteRecipe() {
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [artifactId, setArtifactId] = useState('');

  const read = (input: string) => {
    setErrors([]);
    setArtifactId('');
    if (!input.trim()) return setErrors(['Panoda metin yok. Önce tarifi kopyala.']);
    const json = findJson(input);
    if (json === undefined) {
      const id = ARTIFACT_LINK.exec(input)?.[1];
      if (id) return setArtifactId(id);
      return setErrors(['Bu metinde tarif bulunamadı. Şimdilik yalnızca Claude tarifleri ve JSON okunabiliyor.']);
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
      <h1>Yapıştırarak ekle</h1>
      <p>Claude'un hazırladığı tarifin içeriğini ya da artifact linkini yapıştır.</p>
      <button className="button primary wide" onClick={() => void readClipboard()}>Panodan yapıştır</button>
      <section>
        <label>Tarif metni<textarea rows={6} className="paste-box" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} /></label>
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
        <button className="button wide" disabled={!text.trim()} onClick={() => read(text)}>Tarife dönüştür</button>
      </section>
    </main>
  );
}
