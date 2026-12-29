import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { addItems, parseItems, type InventoryItem } from '../../shared/inventory.js';
import { ingredientAmount } from '../../shared/recipe.js';
import { amountForInput, parseAmount } from '../../shared/units.js';
import { UnitSelect } from '../components/UnitSelect.js';
import { api, ApiError, storage } from '../lib/api.js';
import { MAX_IMAGES, prepareImages } from '../lib/images.js';
import { useStore } from '../lib/store.js';

export const amountText = (item: InventoryItem) => ingredientAmount(item, { scale: 1, mode: 'original' });

export function Kitchen() {
  const { inventory, change, refresh } = useStore();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState('');
  // Kept on the device: reading a receipt again would cost money
  const [found, setFound] = useState<InventoryItem[]>(() => storage.read('receipt', []));
  useEffect(() => { if (found.length) storage.write('receipt', found); else storage.remove('receipt'); }, [found]);

  const run = async (job: () => Promise<void>) => {
    setError('');
    setMessage('');
    setBusy(true);
    try {
      await job();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) void refresh();
      setError((e as Error).message);
    }
    setBusy(false);
  };
  const add = async (items: InventoryItem[]) => {
    await change('inventory', { save: addItems(inventory, items) });
    setMessage(`Eklendi: ${items.map((i) => [amountText(i), i.name].filter(Boolean).join(' ')).join(', ')}`);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const items = parseItems(text);
    if (!items.length) return setError('Malzeme adı bulunamadı. "2 süt, yarım kilo kıyma" gibi yaz.');
    void run(async () => {
      await add(items);
      setText('');
    });
  };

  const sorted = [...inventory].sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  return (
    <main>
      <nav className="bar">
        <Link to="/" className="button plain">← Tarifler</Link>
        <Link to="/use-ingredients" className="button plain">Ne pişirsem?</Link>
      </nav>
      <h1>Mutfağım</h1>
      <form className="add-row" onSubmit={submit}>
        <input aria-label="Malzeme ekle" placeholder="2 süt, yarım kilo kıyma" autoComplete="off" autoCapitalize="none" enterKeyHint="done" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="button primary" disabled={busy || !text.trim()}>Ekle</button>
      </form>
      <label className="button wide file-button" data-disabled={busy || undefined}>
        Fiş veya sipariş fotoğrafı seç
        <input type="file" accept="image/*" multiple disabled={busy} onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length) void run(async () => {
            const { items } = await api<{ items: InventoryItem[] }>('POST', '/inventory/extract', { images: await prepareImages(files) });
            setFound((f) => [...f, ...items]);
          });
        }} />
      </label>
      <p className="hint">Market siparişinin ekran görüntüsü ya da aldıklarının fotoğrafı da olur, en fazla {MAX_IMAGES} tane. Miktar yazmak zorunda değilsin.</p>
      {busy && <p className="notice" role="status">Bir saniye…</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}

      {found.length > 0 && (
        <form className="review" onSubmit={(e) => {
          e.preventDefault();
          const items = found.filter((i) => i.name.trim());
          void run(async () => {
            if (items.length) await add(items);
            setFound([]);
          });
        }}>
          <h2>Fotoğrafta bulunanlar</h2>
          <p className="hint">Yanlış olanı düzelt ya da çıkar, sonra ekle.</p>
          {found.map((item) => (
            <ItemEditor key={item.id} item={item} change={(next) => setFound((f) => f.map((x) => (x.id === item.id ? next : x)))} remove={() => setFound((f) => f.filter((x) => x.id !== item.id))} />
          ))}
          <button className="button primary wide" disabled={busy}>Mutfağa ekle ({found.length})</button>
          <button type="button" className="button plain wide" disabled={busy} onClick={() => setFound([])}>Vazgeç</button>
        </form>
      )}

      <section>
        {sorted.length === 0 ? <p className="empty">Mutfağın henüz boş. Yukarıya evde olanları yaz ya da market fişini yükle.</p> : <h2>{sorted.length} malzeme</h2>}
        <ul className="kitchen">
          {sorted.map((item) => (
            <li key={item.id}>
              {editing === item.id
                ? <SavedEditor item={item} busy={busy} close={() => setEditing('')} save={(next) => run(async () => { await change('inventory', { save: [next] }); setEditing(''); })} />
                : (
                  <>
                    <button className="kitchen-item" aria-label={`Düzenle: ${item.name}`} onClick={() => setEditing(item.id)}><span>{item.name}</span><b>{amountText(item)}</b></button>
                    <button className="button plain" aria-label={`Bitti: ${item.name}`} disabled={busy} onClick={() => void run(() => change('inventory', { remove: [item.id] }))}>Bitti</button>
                  </>
                )}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}

function SavedEditor({ item, busy, save, close }: { item: InventoryItem; busy: boolean; save(item: InventoryItem): Promise<void>; close(): void }) {
  const [draft, setDraft] = useState(item);
  return (
    <form className="kitchen-edit" onSubmit={(e) => { e.preventDefault(); void save(draft); }}>
      <ItemEditor item={draft} change={setDraft} />
      <div className="actions">
        <button type="button" className="button" onClick={close}>Vazgeç</button>
        <button className="button primary" disabled={busy || !draft.name.trim()}>Kaydet</button>
      </div>
    </form>
  );
}

function ItemEditor({ item, change, remove }: { item: InventoryItem; change(item: InventoryItem): void; remove?: () => void }) {
  const [amount, setAmount] = useState(() => amountForInput(item.amount, item.unit));
  const invalid = parseAmount(amount) === undefined;
  return (
    <fieldset className="ingredient-row" aria-label={item.name || 'Malzeme'}>
      <input className="name" aria-label="Malzeme adı" value={item.name} maxLength={200} onChange={(e) => change({ ...item, name: e.target.value })} />
      <input className="amount" aria-label="Miktar" placeholder="Miktar" autoComplete="off" aria-invalid={invalid} value={amount} onChange={(e) => {
        setAmount(e.target.value);
        const value = parseAmount(e.target.value);
        // Lets the browser stop the form from being sent
        e.target.setCustomValidity(value === undefined ? '1,5 veya 1/2 gibi yaz.' : '');
        if (value !== undefined) change({ ...item, amount: value });
      }} />
      <UnitSelect value={item.unit} onChange={(unit) => change({ ...item, unit })} />
      {remove && <button type="button" className="button plain" aria-label={`Çıkar: ${item.name}`} onClick={remove}>✕</button>}
    </fieldset>
  );
}
