import { useEffect, useState, type FormEvent } from 'react';
import { api, message } from '../../shared/lib/api';
import { showInstant } from '../../shared/lib/booking-time';
import { EmptyState, MetricCard, PageHeader, StatusBadge } from '../../shared/components/ui';
import './admin-pages.css';

type AllowlistRole = 'attendee' | 'outsider' | 'organiser' | 'vendor';

type AllowlistItem = {
  id: string;
  emailHint: string;
  label: string | null;
  role: AllowlistRole;
  clubId: string | null;
  clubName: string | null;
  vendorId: string | null;
  vendorName: string | null;
  isBlocked: boolean;
  createdAt: string;
  updatedAt: string;
};

type AllowlistResponse = {
  bitsDomain: string;
  clubs: { id: string; name: string }[];
  vendors: { id: string; name: string }[];
  items: AllowlistItem[];
};

const ROLE_LABELS: Record<AllowlistRole, string> = {
  attendee: 'Student',
  outsider: 'Registered attendee',
  organiser: 'Club organiser',
  vendor: 'Vendor',
};

const FILTERS: { key: 'all' | AllowlistRole | 'blocked'; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'attendee', label: 'Students' },
  { key: 'outsider', label: 'Attendees' },
  { key: 'organiser', label: 'Clubs' },
  { key: 'vendor', label: 'Vendors' },
  { key: 'blocked', label: 'Blocked' },
];

export function AdminGoogleAccess({ searchQuery = '' }: { searchQuery?: string }) {
  const [data, setData] = useState<AllowlistResponse | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [filter, setFilter] = useState<'all' | AllowlistRole | 'blocked'>('all');

  const [email, setEmail] = useState('');
  const [label, setLabel] = useState('');
  const [role, setRole] = useState<AllowlistRole>('outsider');
  const [clubId, setClubId] = useState('');
  const [vendorId, setVendorId] = useState('');
  const [isBlocked, setIsBlocked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function load() {
    setError('');
    try {
      const next = await api<AllowlistResponse>('/admin/google-allowlist');
      setData(next);
      setClubId(current => current || next.clubs[0]?.id || '');
      setVendorId(current => current || next.vendors[0]?.id || '');
    } catch (err) {
      setError(message(err));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await api('/admin/google-allowlist', {
        email,
        label: label.trim() || null,
        role,
        clubId: role === 'organiser' ? clubId || null : null,
        vendorId: role === 'vendor' ? vendorId || null : null,
        isBlocked,
      });
      setEmail('');
      setLabel('');
      setIsBlocked(false);
      setNotice(
        isBlocked
          ? 'Google account added to the blocked list. Takes effect on next sign-in.'
          : 'Google allowlist updated live. Changes apply on next sign-in without restarting.',
      );
      await load();
    } catch (err) {
      setError(message(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleBlock(item: AllowlistItem) {
    setBusyId(item.id);
    setError('');
    setNotice('');
    try {
      await api(`/admin/google-allowlist/${item.id}/block`, { isBlocked: !item.isBlocked });
      setNotice(item.isBlocked ? 'Access restored for this entry.' : 'Access blocked for this entry.');
      await load();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(item: AllowlistItem) {
    setBusyId(item.id);
    setError('');
    setNotice('');
    try {
      await api(`/admin/google-allowlist/${item.id}`, undefined, 'DELETE');
      setNotice('Allowlist entry removed.');
      await load();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusyId(null);
    }
  }

  const allItems = data?.items ?? [];
  const q = searchQuery.trim().toLowerCase();
  const visible = allItems.filter(item => {
    if (filter === 'blocked' && !item.isBlocked) return false;
    if (filter !== 'all' && filter !== 'blocked' && item.role !== filter) return false;
    if (!q) return true;
    return (
      item.emailHint.toLowerCase().includes(q) ||
      (item.label ?? '').toLowerCase().includes(q) ||
      (item.clubName ?? '').toLowerCase().includes(q) ||
      (item.vendorName ?? '').toLowerCase().includes(q) ||
      ROLE_LABELS[item.role].toLowerCase().includes(q)
    );
  });

  const activeCount = allItems.filter(i => !i.isBlocked).length;
  const orgCount = allItems.filter(i => !i.isBlocked && (i.role === 'organiser' || i.role === 'vendor')).length;
  const blockedCount = allItems.filter(i => i.isBlocked).length;

  return (
    <div className="admin-page">
      <PageHeader
        eyebrow="ADMIN · GOOGLE ACCESS"
        title="Google sign-in allowlist"
        description={`Verified @${data?.bitsDomain ?? 'hyderabad.bits-pilani.ac.in'} accounts enter Student directly unless blocked below. Clubs, vendors, and registered attendees require an entry here.`}
        actions={
          <button type="button" className="secondary" onClick={() => void load()}>
            Refresh
          </button>
        }
      />

      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="muted" role="status">{notice}</p>}

      <div className="admin-metrics-grid">
        <MetricCard label="Approved entries" value={activeCount} hint="Active allowlist rules" tone="accent" />
        <MetricCard label="Club & vendor" value={orgCount} hint="Scoped org logins" tone="mustard" />
        <MetricCard label="Blocked" value={blockedCount} hint="Denied on next sign-in" />
      </div>

      <section className="panel">
        <h2>Add or update Google access</h2>
        <p className="muted">
          Emails are hashed with SHA-256 before saving. Only a masked hint and your optional label are stored for display.
          Gate and Admin accounts remain password-only.
        </p>
        <form className="stack" onSubmit={handleSave}>
          <div className="row" style={{ gap: '0.75rem', flexWrap: 'wrap' }}>
            <label style={{ flex: '1 1 240px' }}>
              Google / Gmail ID
              <input
                type="email"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="name@hyderabad.bits-pilani.ac.in"
              />
            </label>
            <label style={{ flex: '1 1 200px' }}>
              Label / student ID (optional)
              <input
                type="text"
                maxLength={80}
                value={label}
                onChange={e => setLabel(e.target.value)}
                placeholder="e.g. 2024A7PS0012H or stall lead"
              />
            </label>
          </div>
          <div className="row" style={{ gap: '0.75rem', flexWrap: 'wrap' }}>
            <label style={{ flex: '1 1 200px' }}>
              Workspace role
              <select value={role} onChange={e => setRole(e.target.value as AllowlistRole)}>
                <option value="attendee">Student (attendee)</option>
                <option value="outsider">Registered attendee (outsider)</option>
                <option value="organiser">Club organiser (organiser)</option>
                <option value="vendor">Vendor (vendor)</option>
              </select>
            </label>
            {role === 'organiser' && (
              <label style={{ flex: '1 1 220px' }}>
                Assigned club
                <select required value={clubId} onChange={e => setClubId(e.target.value)}>
                  {(data?.clubs ?? []).map(club => (
                    <option key={club.id} value={club.id}>{club.name}</option>
                  ))}
                </select>
              </label>
            )}
            {role === 'vendor' && (
              <label style={{ flex: '1 1 220px' }}>
                Assigned vendor stall
                <select required value={vendorId} onChange={e => setVendorId(e.target.value)}>
                  {(data?.vendors ?? []).map(vendor => (
                    <option key={vendor.id} value={vendor.id}>{vendor.name}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <label className="row" style={{ gap: '0.5rem', alignItems: 'center' }}>
            <input
              type="checkbox"
              checked={isBlocked}
              onChange={e => setIsBlocked(e.target.checked)}
              style={{ width: 'auto' }}
            />
            <span>Block this Google account from signing in (overrides BITS domain auto-access)</span>
          </label>
          <div>
            <button type="submit" className="primary" disabled={saving || !data}>
              {saving ? 'Saving…' : isBlocked ? 'Block Google account' : 'Save allowlist entry'}
            </button>
          </div>
        </form>
      </section>

      <section className="panel">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
          <h2>Allowlist entries</h2>
          <div className="booking-days" role="group" aria-label="Filter allowlist">
            {FILTERS.map(f => (
              <button
                key={f.key}
                type="button"
                className="secondary"
                aria-pressed={filter === f.key}
                onClick={() => setFilter(f.key)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {!data ? (
          !error && <p role="status">Loading allowlist…</p>
        ) : visible.length === 0 ? (
          <EmptyState
            title="No allowlist entries"
            description={q ? `No entries match "${searchQuery}".` : 'Add registered attendees, club leads, vendor emails, or blocked IDs above.'}
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Masked email</th>
                  <th>Label</th>
                  <th>Workspace</th>
                  <th>Status</th>
                  <th>Updated (IST)</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map(item => (
                  <tr key={item.id}>
                    <td><strong>{item.emailHint}</strong></td>
                    <td>{item.label || <span className="muted">—</span>}</td>
                    <td>
                      {ROLE_LABELS[item.role]}
                      {item.clubName && <div className="muted">{item.clubName}</div>}
                      {item.vendorName && <div className="muted">{item.vendorName}</div>}
                    </td>
                    <td>
                      <StatusBadge tone={item.isBlocked ? 'rejected' : 'approved'}>
                        {item.isBlocked ? 'Blocked' : 'Approved'}
                      </StatusBadge>
                    </td>
                    <td>{showInstant(item.updatedAt)} IST</td>
                    <td>
                      <div className="row" style={{ gap: '0.4rem', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="secondary"
                          disabled={busyId === item.id}
                          onClick={() => void handleToggleBlock(item)}
                        >
                          {item.isBlocked ? 'Unblock' : 'Block'}
                        </button>
                        <button
                          type="button"
                          className="secondary"
                          disabled={busyId === item.id}
                          onClick={() => void handleDelete(item)}
                        >
                          Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
