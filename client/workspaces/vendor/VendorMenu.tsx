import { useEffect, useState, type FormEvent } from 'react';
import { api, message } from '../../shared/lib/api';
import { rupees, toPaise } from '../../shared/lib/money';
import { EmptyState, PageHeader } from '../../shared/components/ui';
import './vendor-workspace.css';

export type VendorItemCategory =
  | 'hot-drinks'
  | 'cold-drinks'
  | 'snacks'
  | 'meals'
  | 'sweets'
  | 'merch'
  | 'other';

export type VendorItem = {
  id: string;
  name: string;
  description: string | null;
  pricePaise: number;
  category: VendorItemCategory;
  available: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export const ITEM_CATEGORIES: { id: VendorItemCategory; label: string }[] = [
  { id: 'hot-drinks', label: 'Hot drinks' },
  { id: 'cold-drinks', label: 'Cold drinks' },
  { id: 'snacks', label: 'Snacks' },
  { id: 'meals', label: 'Meals' },
  { id: 'sweets', label: 'Sweets' },
  { id: 'merch', label: 'Merchandise' },
  { id: 'other', label: 'Other' },
];

function formatPriceInput(pricePaise: number): string {
  const whole = Math.floor(pricePaise / 100);
  const frac = pricePaise % 100;
  return frac === 0 ? String(whole) : `${whole}.${String(frac).padStart(2, '0')}`;
}

function ItemDialog({
  item,
  onClose,
  onSaved,
  onDeleted,
}: {
  item: VendorItem | null;
  onClose: () => void;
  onSaved: (saved: VendorItem, isNew: boolean) => void;
  onDeleted: (id: string) => void;
}) {
  const [name, setName] = useState(item?.name ?? '');
  const [price, setPrice] = useState(item ? formatPriceInput(item.pricePaise) : '');
  const [category, setCategory] = useState<VendorItemCategory>(item?.category ?? 'snacks');
  const [description, setDescription] = useState(item?.description ?? '');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !saving) onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, saving]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    const trimmed = name.trim();
    if (trimmed.length < 1) {
      setError('Enter an item name.');
      return;
    }
    const pricePaise = toPaise(price);
    if (pricePaise === null) {
      setError('Enter a valid price between ₹1 and ₹10,000.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const payload = {
        name: trimmed,
        pricePaise,
        category,
        description: description.trim() === '' ? null : description.trim(),
      };
      if (item) {
        const res = await api<{ item: VendorItem }>(`/vendor/items/${item.id}`, payload, 'PATCH');
        onSaved(res.item, false);
      } else {
        const res = await api<{ item: VendorItem }>('/vendor/items', payload, 'POST');
        onSaved(res.item, true);
      }
      onClose();
    } catch (err) {
      setError(message(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!item || saving) return;
    setSaving(true);
    setError('');
    try {
      await api<{ ok: boolean; id: string }>(`/vendor/items/${item.id}`, undefined, 'DELETE');
      onDeleted(item.id);
      onClose();
    } catch (err) {
      setError(message(err));
      setSaving(false);
    }
  }

  return (
    <div
      className="vendor-modal-backdrop"
      role="presentation"
      onClick={() => { if (!saving) onClose(); }}
    >
      <div
        className="vendor-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="vendor-item-dialog-title"
        onClick={e => e.stopPropagation()}
      >
        <div className="vendor-modal-head">
          <div>
            <h2 id="vendor-item-dialog-title">{item ? 'Edit menu item' : 'Add menu item'}</h2>
            <p>
              {item
                ? 'Update the name, price, category or note. The new price applies right away.'
                : 'New items start as available. Switch an item off any time it runs out.'}
            </p>
          </div>
          <button
            type="button"
            className="secondary"
            aria-label="Close dialog"
            disabled={saving}
            onClick={onClose}
          >
            Close
          </button>
        </div>

        {error && <p className="error" role="alert">{error}</p>}

        <form className="vendor-modal-form" onSubmit={e => void handleSubmit(e)}>
          <label>
            Item name
            <input
              autoFocus
              maxLength={60}
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="e.g. Kulhad masala chai"
              required
            />
          </label>

          <div className="vendor-form-grid">
            <label>
              Price (₹)
              <input
                inputMode="decimal"
                value={price}
                onChange={e => setPrice(e.target.value)}
                placeholder="e.g. 30"
                required
              />
            </label>
            <label>
              Category
              <select
                value={category}
                onChange={e => setCategory(e.target.value as VendorItemCategory)}
              >
                {ITEM_CATEGORIES.map(cat => (
                  <option key={cat.id} value={cat.id}>{cat.label}</option>
                ))}
              </select>
            </label>
          </div>

          <label>
            <span className="vendor-field-head">
              <span>Short description (optional)</span>
              <small>{description.length}/160</small>
            </span>
            <input
              maxLength={160}
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="e.g. Ginger & cardamom, served hot"
            />
          </label>

          <div className="vendor-modal-footer">
            {item ? (
              confirmDelete ? (
                <div className="vendor-delete-confirm">
                  <button
                    type="button"
                    className="danger"
                    disabled={saving}
                    onClick={() => void handleDelete()}
                  >
                    {saving ? 'Deleting…' : 'Confirm delete'}
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    disabled={saving}
                    onClick={() => setConfirmDelete(false)}
                  >
                    Keep
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="secondary"
                  disabled={saving}
                  onClick={() => setConfirmDelete(true)}
                >
                  Delete item
                </button>
              )
            ) : <span />}

            <div className="vendor-modal-footer-right">
              <button type="button" className="secondary" disabled={saving} onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="primary" disabled={saving}>
                {saving ? 'Saving…' : item ? 'Save changes' : 'Add item'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export function VendorMenu() {
  const [items, setItems] = useState<VendorItem[] | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [filter, setFilter] = useState<'all' | VendorItemCategory>('all');
  const [editing, setEditing] = useState<{ item: VendorItem | null } | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  async function load() {
    setError('');
    try {
      const res = await api<{ items: VendorItem[] }>('/vendor/items');
      setItems(res.items);
    } catch (err) {
      setError(message(err));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function toggleAvailability(item: VendorItem) {
    if (togglingId) return;
    setTogglingId(item.id);
    setError('');
    setNotice('');
    try {
      const res = await api<{ item: VendorItem }>(
        `/vendor/items/${item.id}`,
        { available: !item.available },
        'PATCH',
      );
      setItems(prev => prev?.map(entry => (entry.id === res.item.id ? res.item : entry)) ?? null);
      setNotice(
        res.item.available
          ? `${res.item.name} is back on sale.`
          : `${res.item.name} marked sold out.`,
      );
    } catch (err) {
      setError(message(err));
    } finally {
      setTogglingId(null);
    }
  }

  function handleSaved(saved: VendorItem, isNew: boolean) {
    setItems(prev => {
      const list = prev ?? [];
      return isNew
        ? [...list, saved]
        : list.map(entry => (entry.id === saved.id ? saved : entry));
    });
    setNotice(
      isNew
        ? `Added ${saved.name} (${rupees(saved.pricePaise)}) to your menu.`
        : `Updated ${saved.name} (${rupees(saved.pricePaise)}).`,
    );
  }

  function handleDeleted(id: string) {
    const removed = items?.find(entry => entry.id === id);
    setItems(prev => prev?.filter(entry => entry.id !== id) ?? null);
    setNotice(removed ? `Removed ${removed.name} from your menu.` : 'Item removed from your menu.');
  }

  const allItems = items ?? [];
  const availableCount = allItems.filter(i => i.available).length;
  const soldOutCount = allItems.length - availableCount;
  const usedCategories = ITEM_CATEGORIES.filter(cat => allItems.some(i => i.category === cat.id));
  const visibleCategories =
    filter === 'all' ? usedCategories : usedCategories.filter(cat => cat.id === filter);

  return (
    <div className="vendor-ws-page">
      <PageHeader
        eyebrow="VENDOR · MENU & PRICES"
        title="Menu & prices"
        description="List everything your stall sells, update prices anytime, or switch sold-out items off without losing their price."
        actions={
          <button type="button" className="primary" onClick={() => setEditing({ item: null })}>
            + Add an item
          </button>
        }
      />

      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="vendor-ws-success" role="status">{notice}</p>}

      {!items ? (
        !error && <p role="status">Loading menu…</p>
      ) : allItems.length === 0 ? (
        <EmptyState
          mascot="kulhad"
          title="Nothing on the menu yet"
          description="Add your first item with its price. New items start as available and can be toggled off whenever they run out."
          action={
            <button type="button" className="primary" onClick={() => setEditing({ item: null })}>
              + Add an item
            </button>
          }
        />
      ) : (
        <>
          <div className="vendor-ws-summary">
            <p className="vendor-ws-count" role="status" aria-live="polite">
              {allItems.length} {allItems.length === 1 ? 'item' : 'items'} · {availableCount} available · {soldOutCount} sold out
            </p>
            {usedCategories.length > 1 && (
              <div className="vendor-ws-filters" role="group" aria-label="Filter menu by category">
                <button
                  type="button"
                  className="vendor-ws-chip"
                  aria-pressed={filter === 'all'}
                  onClick={() => setFilter('all')}
                >
                  All
                </button>
                {usedCategories.map(cat => (
                  <button
                    key={cat.id}
                    type="button"
                    className="vendor-ws-chip"
                    aria-pressed={filter === cat.id}
                    onClick={() => setFilter(cat.id)}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {visibleCategories.map(cat => {
            const list = allItems.filter(entry => entry.category === cat.id);
            if (list.length === 0) return null;
            return (
              <section key={cat.id} className="vendor-ws-group" aria-labelledby={`menu-cat-${cat.id}`}>
                <div className="vendor-ws-group-head">
                  <h2 id={`menu-cat-${cat.id}`}>{cat.label}</h2>
                  <span className="vendor-ws-group-count">{list.length}</span>
                </div>
                <div className="vendor-item-list">
                  {list.map(item => (
                    <div
                      key={item.id}
                      className={item.available ? 'vendor-item-row' : 'vendor-item-row sold-out'}
                    >
                      <div className="vendor-item-main">
                        <p className="vendor-item-title">{item.name}</p>
                        {item.description && <p className="vendor-item-desc">{item.description}</p>}
                        <div className="vendor-item-meta">
                          <span className="vendor-item-price">{rupees(item.pricePaise)}</span>
                          <span className={item.available ? 'vendor-item-pill' : 'vendor-item-pill sold-out'}>
                            {item.available ? 'Available' : 'Sold out'}
                          </span>
                        </div>
                      </div>
                      <div className="vendor-item-actions">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={item.available}
                          aria-label={`${item.name} available for sale`}
                          className="vendor-switch"
                          disabled={togglingId !== null}
                          onClick={() => void toggleAvailability(item)}
                        >
                          <span className="vendor-switch-thumb" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="secondary"
                          aria-label={`Edit ${item.name}`}
                          onClick={() => setEditing({ item })}
                        >
                          Edit
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}

          <p className="vendor-ws-hint">
            Tip: toggle items off when they sell out so you keep the price saved and can turn them back on in one tap.
          </p>
        </>
      )}

      {editing && (
        <ItemDialog
          item={editing.item}
          onClose={() => setEditing(null)}
          onSaved={handleSaved}
          onDeleted={handleDeleted}
        />
      )}
    </div>
  );
}
