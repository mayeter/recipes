import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { addItems, parseItems, type InventoryItem } from '../../shared/inventory.js';
import { boughtItems, plannedNeeds, upcomingPlans, type Need } from '../../shared/planning.js';
import { normalizeText } from '../../shared/text.js';
import { storage } from '../lib/api.js';
import { readStaples } from '../lib/staples.js';
import { useStore } from '../lib/store.js';
import { amountText } from './Kitchen.js';

/** Needs are worked out anew each time, so their name is the only lasting key */
const needKey = (n: Need) => `${normalizeText(n.name)}|${n.unit}`;

export function Shopping() {
  const { recipes, inventory, shopping, plans, change } = useStore();
  const [text, setText] = useState('');
  // Name of each thing in the basket; for "parmesan veya kaşar" the one that was picked
  const [basket, setBasket] = useState<Record<string, string>>(() => storage.read('basket', {}));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => { storage.write('basket', basket); }, [basket]);

  const needs = useMemo(() => plannedNeeds(upcomingPlans(plans, recipes), inventory, readStaples()), [plans, recipes, inventory]);
  // Forget ticks of things that left the list, or they would come back ticked weeks later
  useEffect(() => {
    const keys = new Set([...needs.map(needKey), ...shopping.map((x) => x.id)]);
    setBasket((b) => (Object.keys(b).every((k) => keys.has(k)) ? b : Object.fromEntries(Object.entries(b).filter(([k]) => keys.has(k)))));
  }, [needs, shopping]);
  const boughtNeeds = needs.filter((n) => basket[needKey(n)]);
  const boughtTyped = shopping.filter((s) => basket[s.id]);
  const count = boughtNeeds.length + boughtTyped.length;

  const toggle = (key: string, name: string) => setBasket(({ [key]: current, ...rest }) => (current === name ? rest : { ...rest, [key]: name }));

  const run = async (job: () => Promise<void>) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await job();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };
  const add = (e: FormEvent) => {
    e.preventDefault();
    const items = parseItems(text);
    if (items.length) void run(async () => {
      await change('shopping', { save: addItems(shopping, items) });
      setText('');
    });
  };
  const finish = (toKitchen: boolean) => run(async () => {
    if (toKitchen) await change('inventory', { save: boughtItems(inventory, boughtNeeds.map((n) => basket[needKey(n)]!), boughtTyped) });
    if (boughtTyped.length) await change('shopping', { remove: boughtTyped.map((s) => s.id) });
    setBasket({});
    setMessage(toKitchen ? 'Aldıkların mutfağa eklendi.' : '');
  });

  const row = (item: InventoryItem, key: string, detail?: string) => {
    const options = item.name.split(' veya ');
    return (
      <>
        <label className="check">
          <input type="checkbox" checked={Boolean(basket[key])} onChange={() => toggle(key, basket[key] ?? options[0]!)} />
          <span>{item.name}{detail && <small>{detail}</small>}</span>
          <b>{amountText(item)}</b>
        </label>
        {basket[key] && options.length > 1 && (
          <select aria-label="Hangisini aldın?" value={basket[key]} onChange={(e) => setBasket((b) => ({ ...b, [key]: e.target.value }))}>
            {options.map((o) => <option key={o}>{o}</option>)}
          </select>
        )}
      </>
    );
  };

  return (
    <main>
      <nav className="bar">
        <Link to="/" className="button plain">← Tarifler</Link>
        <Link to="/plan" className="button plain">Yarın ne yesem?</Link>
      </nav>
      <h1>Alışveriş</h1>
      <form className="add-row" onSubmit={add}>
        <input aria-label="Listeye ekle" placeholder="1 kg elma, ekmek" autoComplete="off" autoCapitalize="none" enterKeyHint="done" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="button primary" disabled={busy || !text.trim()}>Ekle</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p className="notice" role="status">{message}</p>}
      {needs.length + shopping.length === 0 && <p className="empty">Alınacak bir şey yok. Bir yemek planlarsan eksikleri burada görünür.</p>}
      {needs.length > 0 && (
        <section>
          <h2>Planladığın yemekler için</h2>
          <ul className="shopping">{needs.map((n) => <li key={needKey(n)}>{row(n, needKey(n), n.recipes.join(', '))}</li>)}</ul>
        </section>
      )}
      {shopping.length > 0 && (
        <section>
          <h2>Senin eklediklerin</h2>
          <ul className="shopping">
            {shopping.map((s) => (
              <li key={s.id}>
                {row(s, s.id)}
                <button className="button plain" aria-label={`Listeden sil: ${s.name}`} disabled={busy} onClick={() => void run(() => change('shopping', { remove: [s.id] }))}>✕</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {count > 0 && (
        <section>
          <button className="button primary wide" disabled={busy} onClick={() => void finish(true)}>Aldıklarımı mutfağa ekle ({count})</button>
          <p className="hint">Tarifler için aldıkların miktarsız eklenir. Miktarları da istiyorsan bunun yerine <Link to="/kitchen">fişi veya siparişi okut</Link>, liste kendiliğinden kısalır.</p>
          {boughtTyped.length > 0 && <button className="button plain" disabled={busy} onClick={() => void finish(false)}>İşaretlediklerimi yalnızca listeden sil</button>}
        </section>
      )}
    </main>
  );
}
