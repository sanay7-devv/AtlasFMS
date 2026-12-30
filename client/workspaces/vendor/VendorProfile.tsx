import { useEffect, useState, type FormEvent } from 'react';
import { api, message } from '../../shared/lib/api';
import { PageHeader } from '../../shared/components/ui';
import './vendor-workspace.css';

const OUTLET_CATEGORIES = [
  'Snacks & tea',
  'Street food',
  'Desserts',
  'Cold drinks',
  'Merchandise',
  'Other',
] as const;

const NEAREST_GATES = ['Main Gate', 'Gate 1', 'Gate 2', 'Gate 3'] as const;

type VendorProfileData = {
  id: string;
  name: string;
  stallNumber: string | null;
  category: string;
  zone: string | null;
  nearestGate: string | null;
  contactPhone: string | null;
  openTime: string | null;
  closeTime: string | null;
  description: string | null;
  updatedAt: string;
};

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ST';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[1]![0]!).toUpperCase();
}

export function VendorProfile({ onRenamed }: { onRenamed?: (name: string) => void }) {
  const [profile, setProfile] = useState<VendorProfileData | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>('Snacks & tea');
  const [zone, setZone] = useState('');
  const [nearestGate, setNearestGate] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [openTime, setOpenTime] = useState('');
  const [closeTime, setCloseTime] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');

  function hydrate(p: VendorProfileData) {
    setProfile(p);
    setName(p.name);
    setCategory(p.category);
    setZone(p.zone ?? '');
    setNearestGate(p.nearestGate ?? '');
    setContactPhone(p.contactPhone ?? '');
    setOpenTime(p.openTime ?? '');
    setCloseTime(p.closeTime ?? '');
    setDescription(p.description ?? '');
  }

  useEffect(() => {
    let active = true;
    async function load() {
      setError('');
      try {
        const res = await api<{ profile: VendorProfileData }>('/vendor/profile');
        if (active) hydrate(res.profile);
      } catch (err) {
        if (active) setError(message(err));
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (saving || !profile) return;
    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setError('Outlet name must be at least 2 characters.');
      return;
    }

    setSaving(true);
    setError('');
    setSavedNotice('');
    try {
      const res = await api<{ profile: VendorProfileData }>(
        '/vendor/profile',
        {
          name: trimmedName,
          category,
          zone: zone.trim() === '' ? null : zone.trim(),
          nearestGate: nearestGate === '' ? null : nearestGate,
          contactPhone: contactPhone.trim() === '' ? null : contactPhone.trim(),
          openTime: openTime === '' ? null : openTime,
          closeTime: closeTime === '' ? null : closeTime,
          description: description.trim() === '' ? null : description.trim(),
        },
        'PATCH',
      );
      hydrate(res.profile);
      onRenamed?.(res.profile.name);
      setSavedNotice('Stall details saved. Your updated outlet name now shows on QR codes and receipts.');
    } catch (err) {
      setError(message(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="vendor-ws-page">
      <PageHeader
        eyebrow="VENDOR · STALL DETAILS"
        title="Stall details"
        description="Rename your outlet, update what you serve, where your stall sits, and when you are open."
      />

      {error && <p className="error" role="alert">{error}</p>}
      {savedNotice && <p className="vendor-ws-success" role="status">{savedNotice}</p>}

      {!profile ? (
        !error && <p role="status">Loading stall details…</p>
      ) : (
        <div className="vendor-profile-grid">
          <section className="panel wallet-section">
            <form className="wallet-stack" onSubmit={e => void handleSubmit(e)}>
              <h2>Outlet information</h2>

              <div className="vendor-form-grid">
                <label>
                  Stall / outlet name
                  <input
                    maxLength={60}
                    value={name}
                    onChange={e => setName(e.target.value)}
                    placeholder="e.g. Canteen Corner"
                    required
                  />
                </label>

                <label>
                  Stall type
                  <select value={category} onChange={e => setCategory(e.target.value)}>
                    {OUTLET_CATEGORIES.map(opt => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="vendor-form-grid">
                <label>
                  Where the stall sits
                  <input
                    maxLength={80}
                    value={zone}
                    onChange={e => setZone(e.target.value)}
                    placeholder="e.g. Chai Chowk · central lawn, row A"
                  />
                </label>

                <label>
                  Nearest gate
                  <select value={nearestGate} onChange={e => setNearestGate(e.target.value)}>
                    <option value="">Not specified</option>
                    {NEAREST_GATES.map(gate => (
                      <option key={gate} value={gate}>{gate}</option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="vendor-form-grid">
                <label>
                  Opens at (IST)
                  <input type="time" value={openTime} onChange={e => setOpenTime(e.target.value)} />
                </label>

                <label>
                  Closes at (IST)
                  <input type="time" value={closeTime} onChange={e => setCloseTime(e.target.value)} />
                </label>
              </div>

              <label>
                Demo contact number (optional)
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={contactPhone}
                  onChange={e => setContactPhone(e.target.value.replace(/[^\d]/g, '').slice(0, 10))}
                  placeholder="10-digit synthetic number"
                />
                <small className="muted">Use a synthetic demo number only — do not enter personal phone numbers.</small>
              </label>

              <label>
                <span className="vendor-field-head">
                  <span>Short description (optional)</span>
                  <small>{description.length}/220</small>
                </span>
                <textarea
                  rows={3}
                  maxLength={220}
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  placeholder="What your stall is known for."
                />
              </label>

              <div>
                <button type="submit" className="primary" disabled={saving}>
                  {saving ? 'Saving…' : 'Save stall details'}
                </button>
              </div>
            </form>
          </section>

          <aside className="vendor-profile-aside">
            <section className="panel wallet-stack">
              <div className="vendor-preview-head">
                <span className="vendor-monogram" aria-hidden="true">{initialsOf(name || profile.name)}</span>
                <div className="vendor-preview-copy">
                  <p className="eyebrow">LIVE OUTLET</p>
                  <h2>{name.trim() || profile.name}</h2>
                  <small className="muted">{category}</small>
                </div>
              </div>
              {zone.trim() && <p className="muted">{zone.trim()}</p>}
              {(openTime || closeTime) && (
                <p className="vendor-ws-hint">
                  Hours: {openTime || '—'} – {closeTime || '—'} IST
                </p>
              )}
              <p className="vendor-ws-hint">
                Your outlet name appears on your payment QR, student receipts, and the admin sales report.
              </p>
            </section>

            <section className="panel wallet-stack">
              <p className="eyebrow">STALL NUMBER</p>
              <p className="vendor-stall-number">{profile.stallNumber ?? 'Unassigned'}</p>
              <p className="vendor-ws-hint">
                Assigned by the fest office and printed on your vendor card. It cannot be edited here.
              </p>
            </section>
          </aside>
        </div>
      )}
    </div>
  );
}
