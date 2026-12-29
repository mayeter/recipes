import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router';
import { groupTags, sameTag } from '../../shared/tags.js';
import { normalizeText } from '../../shared/text.js';
import { prepDuration, formatDuration, searchRecipes } from '../../shared/recipe.js';
import { Plans } from '../components/Plans.js';
import { useStore } from '../lib/store.js';

export function RecipeList() {
  const { recipes } = useStore();
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const selected = params.getAll('tag');

  const tags = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of recipes.flatMap((t) => t.tags)) if (!m.has(normalizeText(e))) m.set(normalizeText(e), e);
    return groupTags([...m.values()]);
  }, [recipes]);
  const result = useMemo(() => searchRecipes(recipes, query, selected), [recipes, query, selected.join('\n')]);

  const updateFilters = (search: string, tag: string[]) => {
    const p = new URLSearchParams();
    if (search) p.set('q', search);
    tag.forEach((e) => p.append('tag', e));
    setParams(p, { replace: true });
  };

  return (
    <main>
      <header className="bar">
        <h1>Tariflerim</h1>
        <Link to="/settings" className="button plain">Ayarlar</Link>
      </header>
      {recipes.length === 0 ? (
        <section className="empty">
          <h2>Defterin henüz boş</h2>
          <p>İlk tarifini ekle ya da elindeki bir yedeği Ayarlar ekranından geri yükle.</p>
          <div className="actions">
            <Link to="/recipes/import" className="button">İçe aktar</Link>
            <Link to="/recipes/new" className="button primary">Tarif ekle</Link>
          </div>
        </section>
      ) : (
        <>
          <Plans />
          <nav className="home-links" aria-label="Mutfak">
            <Link to="/use-ingredients" className="button">Ne pişirsem?</Link>
            <Link to="/plan" className="button">Yarın ne yesem?</Link>
            <Link to="/kitchen" className="button">Mutfağım</Link>
            <Link to="/shopping" className="button">Alışveriş</Link>
          </nav>
          <input type="search" aria-label="Tarif ara" placeholder="Tarif veya malzeme ara" value={query} onChange={(e) => updateFilters(e.target.value, selected)} />
          {tags.map((g) => (
            <div key={g.name} className="chips scroll" role="group" aria-label={`Etiket filtresi: ${g.name}`}>
              {g.tags.map((e) => {
                const active = selected.some((x) => sameTag(x, e));
                return (
                  <button key={e} className="chip" aria-pressed={active} onClick={() => updateFilters(query, active ? selected.filter((x) => !sameTag(x, e)) : [...selected, e])}>{e}</button>
                );
              })}
            </div>
          ))}
          <ul className="recipe-list">
            {result.map((t) => {
              const prep = prepDuration(t);
              return (
                <li key={t.id}>
                  <Link to={`/recipes/${t.id}`}>
                    <h2>{t.title}</h2>
                    {t.description && <p>{t.description}</p>}
                    <small>
                      {t.ingredients.length} malzeme, {t.servings} porsiyon
                      {prep > 0 && <span className="prep-badge">{formatDuration(prep)} ön hazırlık</span>}
                    </small>
                  </Link>
                </li>
              );
            })}
          </ul>
          {result.length === 0 && <p className="empty">Bu aramaya uyan tarif yok. <button className="button" onClick={() => updateFilters('', [])}>Filtreleri temizle</button></p>}
          <div className="floating">
            <Link to="/recipes/import" className="button">İçe aktar</Link>
            <Link to="/recipes/new" className="button primary">+ Tarif ekle</Link>
          </div>
        </>
      )}
    </main>
  );
}
