import { useEffect, useRef, useState } from 'react';
import { api, message } from '../../shared/lib/api';
import { showInstant } from '../../shared/lib/booking-time';
import { ChevronRightIcon, RefreshIcon } from '../../shared/components/icons';
import { rupees } from '../../shared/lib/money';
import { EmptyState, MetricCard, PageHeader, StatusBadge } from '../../shared/components/ui';
import '../attendance/attendance.css';
import './admin-home.css';

type AdminTargetPage =
  | 'requests'
  | 'proposals'
  | 'admin-funds'
  | 'admin-sales'
  | 'admin-attendance'
  | 'admin-rooms'
  | 'admin-audit'
  | 'guests'
  | 'announcements';

type FestControls = {
  festClosed: boolean;
  closedAt: string | null;
  entryPaused: boolean;
  entryPausedAt: string | null;
};

type QueueCounts = {
  pendingBookings: number;
  pendingProposals: number;
  pendingFunds: number;
  pendingBills: number;
};

type QueuePreviews = {
  bookings: { id: string; clubName: string; venueName: string; purpose: string; startsAt: string }[];
  proposals: { id: string; title: string; category: string; venueName: string; startsAt: string }[];
  funds: { id: string; clubName: string; title: string; requestedPaise: number; createdAt: string }[];
  bills: { id: string; clubName: string; vendorName: string; amountPaise: number; billDate: string; createdAt: string }[];
};

type AdminDashboardData = {
  bookings: { pending: number; approved: number; rejected: number };
  sales: { total: string; count: number };
  attendance: { guests: number; attendees: number; total: number };
  merchants: { id: string; name: string; total: string; count: number }[];
  recent: { id: string; action: string; occurred_at: string }[];
  updatedAt: string;
  controls?: FestControls;
  venuesCount?: number;
  showCheckins?: number;
  queues?: QueueCounts;
  queuePreviews?: QueuePreviews;
};

type PreviewRow = {
  key: string;
  queue: 'Booking' | 'Proposal' | 'Fund' | 'Bill';
  title: string;
  detail: string;
  meta: string;
  targetPage: AdminTargetPage;
};

const ist = (iso: string) => showInstant(iso) + ' IST';

const istGreeting = () => {
  const hour = Number(
    new Intl.DateTimeFormat('en-IN', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Kolkata' }).format(new Date()),
  );
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
};

const actionLabels: Record<string, string> = {
  booking_approved: 'Booking approved',
  booking_rejected: 'Booking rejected',
  coupon_redeemed: 'Coupon redeemed',
  vendor_payment_completed: 'Vendor QR payment',
  guest_registered: 'Guest registered',
  entry_checked_in: 'Entry confirmed',
  fest_window_closed: 'Fest window closed',
  fest_window_reopened: 'Fest window reopened',
  attendee_entry_paused: 'Attendee entry paused',
  attendee_entry_resumed: 'Attendee entry resumed',
  event_published: 'Event published',
  event_rejected: 'Event proposal rejected',
  fund_requested: 'Fund requested',
  fund_approved: 'Fund approved',
  fund_rejected: 'Fund rejected',
  fund_disbursed: 'Fund disbursed',
  bill_submitted: 'Reimbursement bill submitted',
  bill_approved: 'Bill approved',
  bill_rejected: 'Bill rejected',
  bill_reimbursed: 'Bill reimbursed',
  announcement_published: 'Announcement published',
  announcement_hidden: 'Announcement hidden',
};

export function AdminHome({
  displayName,
  festName,
  searchQuery = '',
  onNavigate,
  onControlsChanged,
}: {
  displayName: string;
  festName: string;
  searchQuery?: string;
  onNavigate: (page: AdminTargetPage) => void;
  onControlsChanged?: () => void;
}) {
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [controlBusy, setControlBusy] = useState(false);
  const live = useRef(false);
  const pending = useRef(false);

  async function refresh() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      const result = await api<AdminDashboardData>('/admin/dashboard');
      if (live.current) {
        setData(result);
        setError('');
      }
    } catch (e) {
      if (live.current) setError(message(e));
    } finally {
      pending.current = false;
      if (live.current) setBusy(false);
    }
  }

  useEffect(() => {
    live.current = true;
    void refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, 10000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      live.current = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  async function updateControls(patch: { festClosed?: boolean; entryPaused?: boolean }) {
    setControlBusy(true);
    setError('');
    try {
      const updated = await api<FestControls>('/admin/fest-controls', patch);
      if (live.current) {
        setData(prev => (prev ? { ...prev, controls: updated } : prev));
        onControlsChanged?.();
        await refresh();
      }
    } catch (e) {
      if (live.current) setError(message(e));
    } finally {
      if (live.current) setControlBusy(false);
    }
  }

  const firstName = displayName.trim().split(/\s+/)[0] || 'Admin';
  const ctrl = data?.controls;
  const queues: QueueCounts = data?.queues ?? {
    pendingBookings: data?.bookings.pending ?? 0,
    pendingProposals: 0,
    pendingFunds: 0,
    pendingBills: 0,
  };
  const totalPending =
    queues.pendingBookings + queues.pendingProposals + queues.pendingFunds + queues.pendingBills;

  const q = searchQuery.trim().toLowerCase();

  const previewRows: PreviewRow[] = [];
  if (data?.queuePreviews) {
    for (const b of data.queuePreviews.bookings) {
      previewRows.push({
        key: `booking-${b.id}`,
        queue: 'Booking',
        title: b.purpose,
        detail: `${b.clubName} · ${b.venueName}`,
        meta: ist(b.startsAt),
        targetPage: 'requests',
      });
    }
    for (const p of data.queuePreviews.proposals) {
      previewRows.push({
        key: `proposal-${p.id}`,
        queue: 'Proposal',
        title: p.title,
        detail: `${p.category} · ${p.venueName}`,
        meta: ist(p.startsAt),
        targetPage: 'proposals',
      });
    }
    for (const f of data.queuePreviews.funds) {
      previewRows.push({
        key: `fund-${f.id}`,
        queue: 'Fund',
        title: f.title,
        detail: f.clubName,
        meta: rupees(f.requestedPaise),
        targetPage: 'admin-funds',
      });
    }
    for (const bill of data.queuePreviews.bills) {
      previewRows.push({
        key: `bill-${bill.id}`,
        queue: 'Bill',
        title: bill.vendorName,
        detail: `${bill.clubName} · Bill ${bill.billDate}`,
        meta: rupees(bill.amountPaise),
        targetPage: 'admin-funds',
      });
    }
  }

  const filteredPreviews = previewRows.filter(
    r => !q || r.queue.toLowerCase().includes(q) || r.title.toLowerCase().includes(q) || r.detail.toLowerCase().includes(q),
  );
  const filteredMerchants = (data?.merchants ?? []).filter(m => !q || m.name.toLowerCase().includes(q));
  const filteredRecent = (data?.recent ?? []).filter(
    r => !q || (actionLabels[r.action] ?? r.action).toLowerCase().includes(q) || r.action.toLowerCase().includes(q),
  );

  const queueCards: { label: string; count: number; hint: string; target: AdminTargetPage }[] = [
    {
      label: 'Approvals',
      count: queues.pendingBookings,
      hint: `${data?.bookings.approved ?? 0} approved · ${data?.bookings.rejected ?? 0} rejected`,
      target: 'requests',
    },
    {
      label: 'Event proposals',
      count: queues.pendingProposals,
      hint: 'Awaiting publish decision',
      target: 'proposals',
    },
    {
      label: 'Fund requests',
      count: queues.pendingFunds,
      hint: 'Club budget requests',
      target: 'admin-funds',
    },
    {
      label: 'Bills',
      count: queues.pendingBills,
      hint: 'Reimbursements to verify',
      target: 'admin-funds',
    },
  ];

  return (
    <div className="admin-home">
      <PageHeader
        eyebrow={`ADMIN COMMAND CENTER · ${festName}`}
        title={`${istGreeting()}, ${firstName}.`}
        description={
          (data ? `Last updated ${ist(data.updatedAt)}` : 'Waiting for server data.') +
          ' · Refreshes every 10 seconds while visible'
        }
        actions={
          <button type="button" className="secondary" disabled={busy} onClick={() => void refresh()}>
            <RefreshIcon width={16} height={16} />
            Refresh
          </button>
        }
      />

      {error && (
        <p role="alert" className="error">
          {error} {data ? 'Showing the last successful snapshot, not current data.' : 'Dashboard unavailable.'}
        </p>
      )}

      {!data ? (
        !error && <p role="status">Loading command center…</p>
      ) : (
        <>
          {ctrl && (
            <section className="panel admin-home-section" aria-label="Emergency fest and crowd controls">
              <div className="admin-home-section-head">
                <h2>Fest &amp; crowd controls</h2>
                <span className="muted">Changes apply immediately and are audited</span>
              </div>
              <div className="admin-home-controls-grid">
                <div className="control-card">
                  <div className="control-head">
                    <strong>Fest window</strong>
                    <StatusBadge tone={ctrl.festClosed ? 'rejected' : 'approved'}>
                      {ctrl.festClosed ? 'Closed by admin' : 'Open'}
                    </StatusBadge>
                  </div>
                  <p className="muted">Stops mock wallet top-ups, coupon issuance, and new passes when closed.</p>
                  <button
                    type="button"
                    className={ctrl.festClosed ? 'primary' : 'secondary'}
                    disabled={controlBusy}
                    onClick={() => void updateControls({ festClosed: !ctrl.festClosed })}
                  >
                    {ctrl.festClosed ? 'Reopen fest window' : 'Close fest window'}
                  </button>
                </div>
                <div className="control-card">
                  <div className="control-head">
                    <strong>Attendee gate entry</strong>
                    <StatusBadge tone={ctrl.entryPaused ? 'rejected' : 'approved'}>
                      {ctrl.entryPaused ? 'Paused (crowd control)' : 'Open'}
                    </StatusBadge>
                  </div>
                  <p className="muted">Temporarily stops attendee check-ins at gates if areas become overcrowded.</p>
                  <button
                    type="button"
                    className={ctrl.entryPaused ? 'primary' : 'secondary'}
                    disabled={controlBusy}
                    onClick={() => void updateControls({ entryPaused: !ctrl.entryPaused })}
                  >
                    {ctrl.entryPaused ? 'Resume attendee entry' : 'Pause attendee entry'}
                  </button>
                </div>
              </div>
            </section>
          )}

          <section className="admin-home-section" aria-label="Action queues">
            <div className="admin-home-section-head">
              <h2>Action queues</h2>
              <span className="muted">
                {totalPending === 0 ? 'All queues clear' : `${totalPending} item${totalPending === 1 ? '' : 's'} needing review`}
              </span>
            </div>
            <div className="admin-queue-grid">
              {queueCards.map(card => (
                <button
                  key={card.label}
                  type="button"
                  className="admin-queue-card"
                  data-urgent={card.count > 0}
                  onClick={() => onNavigate(card.target)}
                >
                  <span className="admin-queue-card-top">
                    <small>{card.label}</small>
                    <ChevronRightIcon width={16} height={16} />
                  </span>
                  <strong className="admin-queue-count text-money">{card.count}</strong>
                  <span className="admin-queue-hint">{card.hint}</span>
                </button>
              ))}
            </div>

            <div className="panel admin-home-section">
              <div className="admin-home-section-head">
                <h2>Needs attention</h2>
                <span className="muted">Select any row to open its full queue</span>
              </div>
              {filteredPreviews.length === 0 ? (
                <EmptyState
                  title={q ? 'No pending items match' : 'All caught up'}
                  description={
                    q
                      ? `No pending review item matches "${searchQuery}".`
                      : 'No pending bookings, event proposals, fund requests, or bills right now.'
                  }
                />
              ) : (
                <div className="admin-preview-list">
                  {filteredPreviews.map(row => (
                    <button
                      key={row.key}
                      type="button"
                      className="admin-preview-row"
                      onClick={() => onNavigate(row.targetPage)}
                    >
                      <StatusBadge tone="pending">{row.queue}</StatusBadge>
                      <span className="admin-preview-copy">
                        <strong>{row.title}</strong>
                        <small>{row.detail}</small>
                      </span>
                      <span className="admin-preview-meta text-money">{row.meta}</span>
                      <ChevronRightIcon width={16} height={16} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>

          <section className="admin-home-section" aria-label="Live KPIs">
            <div className="admin-home-section-head">
              <h2>Live KPIs</h2>
              <span className="muted">Snapshot from PostgreSQL</span>
            </div>
            <div className="admin-kpi-grid">
              <button type="button" className="admin-kpi-btn" onClick={() => onNavigate('admin-sales')}>
                <MetricCard
                  label="Total sales"
                  value={rupees(data.sales.total)}
                  hint={`${data.sales.count} settlements · mock money`}
                  tone="accent"
                />
              </button>
              <button type="button" className="admin-kpi-btn" onClick={() => onNavigate('admin-attendance')}>
                <MetricCard
                  label="Main gate check-ins"
                  value={data.attendance.total}
                  hint={`${data.attendance.attendees} attendees · ${data.attendance.guests} guests`}
                  tone="success"
                />
              </button>
              <button type="button" className="admin-kpi-btn" onClick={() => onNavigate('admin-attendance')}>
                <MetricCard
                  label="Show check-ins"
                  value={data.showCheckins ?? 0}
                  hint="Proshow, comedy & events"
                  tone="mustard"
                />
              </button>
              <button type="button" className="admin-kpi-btn" onClick={() => onNavigate('admin-rooms')}>
                <MetricCard
                  label="Active venues"
                  value={data.venuesCount ?? 0}
                  hint="Configured fest spaces"
                />
              </button>
            </div>
            <p className="fine">
              Sales exclude top-ups and issued but unredeemed coupons. Check-ins measure unique entry, not current occupancy.
            </p>
          </section>

          <div className="admin-home-split">
            <section className="panel table-wrap admin-home-section">
              <div className="admin-home-section-head">
                <h2>Merchant settlements</h2>
                <button
                  type="button"
                  className="secondary admin-home-link-btn"
                  onClick={() => onNavigate('admin-sales')}
                >
                  View all sales
                </button>
              </div>
              {filteredMerchants.length === 0 ? (
                <p className="muted">{q ? `No merchant matches "${searchQuery}".` : 'No merchants configured yet.'}</p>
              ) : (
                <table className="numeric-table">
                  <thead>
                    <tr>
                      <th>Merchant</th>
                      <th>Redeemed</th>
                      <th>Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredMerchants.map(v => (
                      <tr key={v.id}>
                        <td>{v.name}</td>
                        <td>{v.count}</td>
                        <td>{rupees(v.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section className="panel wallet-section admin-home-section">
              <div className="admin-home-section-head">
                <h2>Recent operations</h2>
                <button
                  type="button"
                  className="secondary admin-home-link-btn"
                  onClick={() => onNavigate('admin-audit')}
                >
                  View audit log
                </button>
              </div>
              {filteredRecent.length === 0 ? (
                <p className="muted">{q ? `No operation matches "${searchQuery}".` : 'No completed operations yet.'}</p>
              ) : (
                filteredRecent.map(r => (
                  <article key={r.id} className="coupon-row">
                    <strong>{actionLabels[r.action] ?? r.action}</strong>
                    <small>{ist(r.occurred_at)}</small>
                  </article>
                ))
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
