import { useEffect, useState } from 'react';
import { api, message } from '../../shared/lib/api';
import { showInstant } from '../../shared/lib/booking-time';
import { rupees } from '../../shared/lib/money';
import { EmptyState, MetricCard, PageHeader, StatusBadge } from '../../shared/components/ui';
import './admin-pages.css';

type AdminSalesData = {
  totalPaise: string;
  count: number;
  merchants: { id: string; name: string; total: string; count: number }[];
  recent: { id: string; vendorName: string; amountPaise: number; redeemedAt: string }[];
  updatedAt: string;
};

type AdminAttendanceData = {
  guests: number;
  attendees: number;
  total: number;
  showCheckins: number;
  recent: { id: string; kind: 'guest' | 'attendee'; holderName: string; checkedAt: string }[];
  updatedAt: string;
};

type AdminAuditData = {
  items: {
    id: string;
    action: string;
    entityType: string;
    entityId: string | null;
    actorName: string;
    occurredAt: string;
  }[];
};

type VenuesData = {
  venues: { id: string; name: string; location: string; capacity: number; equipment: string[] }[];
  approved: { id: string; venue_id: string; starts_at: string; ends_at: string }[];
};

const ist = (iso: string) => showInstant(iso) + ' IST';

export function AdminSales({ searchQuery = '' }: { searchQuery?: string }) {
  const [data, setData] = useState<AdminSalesData | null>(null);
  const [error, setError] = useState('');

  async function load() {
    setError('');
    try {
      setData(await api<AdminSalesData>('/admin/sales'));
    } catch (e) {
      setError(message(e));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const q = searchQuery.trim().toLowerCase();
  const merchants = (data?.merchants ?? []).filter(m => !q || m.name.toLowerCase().includes(q));
  const recent = (data?.recent ?? []).filter(r => !q || r.vendorName.toLowerCase().includes(q));

  return (
    <div className="admin-page">
      <PageHeader
        eyebrow="ADMIN · SALES"
        title="Sales & merchant totals"
        description="Read-only mock coupon redemptions aggregated live from PostgreSQL."
        actions={<button type="button" className="secondary" onClick={() => void load()}>Refresh</button>}
      />
      {error && <p className="error" role="alert">{error}</p>}
      {!data ? (
        !error && <p role="status">Loading sales…</p>
      ) : (
        <>
          <div className="admin-metrics-grid">
            <MetricCard label="Total redeemed" value={rupees(data.totalPaise)} hint="Mock coupon revenue" tone="accent" />
            <MetricCard label="Redemptions" value={data.count} hint="Unique coupons scanned" tone="mustard" />
            <MetricCard label="Active stalls" value={data.merchants.length} hint="Vendors in this fest" />
          </div>

          <section className="panel">
            <h2>Merchant breakdown</h2>
            {merchants.length === 0 ? (
              <EmptyState title="No stalls match" description={q ? `No vendor matches "${searchQuery}".` : 'No vendors are configured yet.'} />
            ) : (
              <div className="table-wrap">
                <table className="numeric-table">
                  <thead>
                    <tr><th>Vendor</th><th>Redemptions</th><th>Total (₹)</th></tr>
                  </thead>
                  <tbody>
                    {merchants.map(m => (
                      <tr key={m.id}>
                        <td><strong>{m.name}</strong></td>
                        <td>{m.count}</td>
                        <td>{rupees(m.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="panel">
            <h2>Recent redemptions</h2>
            {recent.length === 0 ? (
              <p className="muted">No coupon redemptions recorded yet.</p>
            ) : (
              <div className="table-wrap">
                <table className="numeric-table">
                  <thead>
                    <tr><th>Vendor</th><th>Redeemed (IST)</th><th>Amount</th></tr>
                  </thead>
                  <tbody>
                    {recent.map(row => (
                      <tr key={row.id}>
                        <td><strong>{row.vendorName}</strong></td>
                        <td>{ist(row.redeemedAt)}</td>
                        <td>{rupees(row.amountPaise)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="admin-updated muted">Snapshot taken at {ist(data.updatedAt)}</p>
          </section>
        </>
      )}
    </div>
  );
}

export function AdminAttendance({ searchQuery = '' }: { searchQuery?: string }) {
  const [data, setData] = useState<AdminAttendanceData | null>(null);
  const [error, setError] = useState('');

  async function load() {
    setError('');
    try {
      setData(await api<AdminAttendanceData>('/admin/attendance'));
    } catch (e) {
      setError(message(e));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const q = searchQuery.trim().toLowerCase();
  const recent = (data?.recent ?? []).filter(
    r => !q || r.holderName.toLowerCase().includes(q) || r.kind.toLowerCase().includes(q),
  );

  return (
    <div className="admin-page">
      <PageHeader
        eyebrow="ADMIN · ATTENDANCE"
        title="Attendance breakdown"
        description="Unique gate check-ins recorded across main entry and show passes."
        actions={<button type="button" className="secondary" onClick={() => void load()}>Refresh</button>}
      />
      {error && <p className="error" role="alert">{error}</p>}
      {!data ? (
        !error && <p role="status">Loading attendance…</p>
      ) : (
        <>
          <div className="admin-metrics-grid">
            <MetricCard label="Total gate check-ins" value={data.total} hint="Main entry passes scanned" tone="accent" />
            <MetricCard label="Students & attendees" value={data.attendees} hint="Unique attendee entries" tone="success" />
            <MetricCard label="Guests" value={data.guests} hint="Invited guest entries" tone="mustard" />
            <MetricCard label="Show check-ins" value={data.showCheckins} hint="Proshow, comedy & event QRs" />
          </div>

          <section className="panel">
            <h2>Recent check-ins</h2>
            {recent.length === 0 ? (
              <EmptyState title="No check-ins yet" description="Gate check-ins will appear here in real time once passes are scanned." />
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>Holder</th><th>Pass type</th><th>Checked in (IST)</th></tr>
                  </thead>
                  <tbody>
                    {recent.map(row => (
                      <tr key={row.id}>
                        <td><strong>{row.holderName}</strong></td>
                        <td>
                          <StatusBadge tone={row.kind === 'guest' ? 'pending' : 'approved'}>
                            {row.kind === 'guest' ? 'Guest' : 'Attendee'}
                          </StatusBadge>
                        </td>
                        <td>{ist(row.checkedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="admin-updated muted">Snapshot taken at {ist(data.updatedAt)}</p>
          </section>
        </>
      )}
    </div>
  );
}

export function AdminAudit({ searchQuery = '' }: { searchQuery?: string }) {
  const [data, setData] = useState<AdminAuditData | null>(null);
  const [actionFilter, setActionFilter] = useState('all');
  const [error, setError] = useState('');

  async function load() {
    setError('');
    try {
      setData(await api<AdminAuditData>('/admin/audit'));
    } catch (e) {
      setError(message(e));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const items = data?.items ?? [];
  const actions = Array.from(new Set(items.map(i => i.action))).sort();
  const q = searchQuery.trim().toLowerCase();
  const visible = items.filter(
    i =>
      (actionFilter === 'all' || i.action === actionFilter) &&
      (!q ||
        i.action.toLowerCase().includes(q) ||
        i.entityType.toLowerCase().includes(q) ||
        i.actorName.toLowerCase().includes(q)),
  );

  return (
    <div className="admin-page">
      <PageHeader
        eyebrow="ADMIN · AUDIT"
        title="Audit log"
        description="Read-only trail of authentication, booking, wallet, guest, and gate actions (no raw tokens or secrets)."
        actions={<button type="button" className="secondary" onClick={() => void load()}>Refresh</button>}
      />
      {error && <p className="error" role="alert">{error}</p>}
      <div className="booking-days" role="group" aria-label="Filter audit action">
        <button type="button" className="secondary" aria-pressed={actionFilter === 'all'} onClick={() => setActionFilter('all')}>
          All ({items.length})
        </button>
        {actions.slice(0, 6).map(act => (
          <button
            key={act}
            type="button"
            className="secondary"
            aria-pressed={actionFilter === act}
            onClick={() => setActionFilter(act)}
          >
            {act.replaceAll('_', ' ')}
          </button>
        ))}
      </div>

      {!data ? (
        !error && <p role="status">Loading audit log…</p>
      ) : visible.length === 0 ? (
        <EmptyState title="No audit events match" description="Try clearing your search or action filter." />
      ) : (
        <section className="panel table-wrap">
          <table>
            <thead>
              <tr><th>Action</th><th>Entity</th><th>Actor</th><th>Time (IST)</th></tr>
            </thead>
            <tbody>
              {visible.map(row => (
                <tr key={row.id}>
                  <td><code className="audit-code">{row.action}</code></td>
                  <td>{row.entityType}</td>
                  <td>{row.actorName}</td>
                  <td>{ist(row.occurredAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

export function AdminRooms({ searchQuery = '' }: { searchQuery?: string }) {
  const [data, setData] = useState<VenuesData | null>(null);
  const [error, setError] = useState('');

  async function load() {
    setError('');
    try {
      setData(await api<VenuesData>('/venues'));
    } catch (e) {
      setError(message(e));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const q = searchQuery.trim().toLowerCase();
  const venues = (data?.venues ?? []).filter(
    v =>
      !q ||
      v.name.toLowerCase().includes(q) ||
      v.location.toLowerCase().includes(q) ||
      v.equipment.some(eq => eq.toLowerCase().includes(q)),
  );
  const approvedByVenue = new Map<string, number>();
  for (const b of data?.approved ?? []) {
    approvedByVenue.set(b.venue_id, (approvedByVenue.get(b.venue_id) ?? 0) + 1);
  }

  return (
    <div className="admin-page">
      <PageHeader
        eyebrow="ADMIN · VENUES"
        title="Rooms & venues"
        description="Read-only directory of fest venues, capacities, equipment, and confirmed bookings."
        actions={<button type="button" className="secondary" onClick={() => void load()}>Refresh</button>}
      />
      {error && <p className="error" role="alert">{error}</p>}
      {!data ? (
        !error && <p role="status">Loading venues…</p>
      ) : venues.length === 0 ? (
        <EmptyState title="No venues match" description={q ? `No venue matches "${searchQuery}".` : 'No venues seeded yet.'} />
      ) : (
        <div className="admin-rooms-grid">
          {venues.map(v => {
            const count = approvedByVenue.get(v.id) ?? 0;
            return (
              <article key={v.id} className="panel admin-room-card">
                <div className="admin-room-head">
                  <div>
                    <h2>{v.name}</h2>
                    <p className="muted">{v.location}</p>
                  </div>
                  <StatusBadge tone={count > 0 ? 'approved' : 'cancelled'}>
                    {count} booked
                  </StatusBadge>
                </div>
                <dl className="admin-room-meta">
                  <div>
                    <dt>Capacity</dt>
                    <dd className="text-money">{v.capacity} seats</dd>
                  </div>
                  <div>
                    <dt>Equipment</dt>
                    <dd className="admin-chip-row">
                      {v.equipment.length === 0 ? (
                        <span className="muted">None listed</span>
                      ) : (
                        v.equipment.map(eq => (
                          <span key={eq} className="admin-equip-chip">{eq}</span>
                        ))
                      )}
                    </dd>
                  </div>
                </dl>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
