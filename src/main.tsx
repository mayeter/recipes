import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigationType } from 'react-router';
import { TimerBar } from './components/Timers.js';
import { Cooked } from './screens/Cooked.js';
import { Kitchen } from './screens/Kitchen.js';
import { Settings } from './screens/Settings.js';
import { PlanMeal } from './screens/PlanMeal.js';
import { Shopping } from './screens/Shopping.js';
import { ImportRecipe } from './screens/ImportRecipe.js';
import { RecipeForm } from './screens/RecipeForm.js';
import { Login } from './screens/Login.js';
import { RecipeList } from './screens/RecipeList.js';
import { RecipeScreen } from './screens/RecipeScreen.js';
import { StoreProvider, useStore } from './lib/store.js';
import { TimerProvider } from './lib/timers.js';
import { UseIngredients } from './screens/UseIngredients.js';
import './styles.css';

function App() {
  const { status, error, offline, refresh } = useStore();
  const { pathname } = useLocation();
  const navigation = useNavigationType();
  // New screens open at the top; going back keeps the position the browser remembers
  useEffect(() => { if (navigation !== 'POP') window.scrollTo(0, 0); }, [pathname, navigation]);
  if (status === 'loading') return <main className="empty"><p>Yükleniyor…</p></main>;
  if (status === 'error') return <main className="empty"><p role="alert">{error}</p><button className="button" onClick={() => void refresh()}>Yeniden dene</button></main>;
  return (
    <>
      {status === 'login' ? <Login /> : (
        <>
          {offline && <p className="offline" role="status">Sunucuya ulaşılamıyor. Tariflerin telefondaki son kopyası gösteriliyor.</p>}
          <Routes>
            <Route path="/" element={<RecipeList />} />
            <Route path="/recipes/new" element={<RecipeForm />} />
            <Route path="/recipes/import" element={<ImportRecipe />} />
            <Route path="/recipes/:id" element={<RecipeScreen />} />
            <Route path="/recipes/:id/edit" element={<RecipeForm />} />
            <Route path="/recipes/:id/cooked" element={<Cooked />} />
            <Route path="/plan" element={<PlanMeal />} />
            <Route path="/shopping" element={<Shopping />} />
            <Route path="/kitchen" element={<Kitchen />} />
            <Route path="/use-ingredients" element={<UseIngredients />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </>
      )}
      <TimerBar />
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <StoreProvider>
        <TimerProvider>
          <App />
        </TimerProvider>
      </StoreProvider>
    </BrowserRouter>
  </StrictMode>,
);
