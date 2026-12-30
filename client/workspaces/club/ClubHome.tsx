import { useEffect, useState } from 'react';
import { api, message } from '../../shared/lib/api';
import { CalendarIcon, PlusIcon, WalletIcon } from '../../shared/components/icons';
import './club.css';

type BookingRow = {
  id: string;
  venue_name: string;
  starts_at: string;
  ends_at: string;
  purpose: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  rejection_reason: string | null;
};

type FundSummary = {
  totals: { requestedPaise: number; approvedPaise: number; disbursedPaise: number; billedPaise: number };
};

const istDt = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(iso));

const inr = (paise: number) =>
  '₹' + (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function ClubHome({
  displayName,
  clubName,
  onNavigate,
}: {
  displayName: string;
  clubName: string;
  onNavigate: (page: 'venues' | 'book' | 'requests' | 'events' | 'funds') => void;
}) {
  const [bookings, setBookings] = useState<BookingRow[]>([]);
  const [funds, setFunds] = useState<FundSummary | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const [bRes, fRes] = await Promise.all([
          api<{ bookings: BookingRow[] }>('/bookings'),
          api<FundSummary>('/funds'),
        ]);
        if (!cancelled) {
          setBookings(bRes.bookings);
          setFunds(fRes);
        }
      } catch (err) {
        if (!cancelled) setError(message(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, []);

  const pending = bookings.filter(b => b.status === 'pending');
  const approved = bookings.filter(b => b.status === 'approved');
  const rejected = bookings.filter(b => b.status === 'rejected');
  const firstName = displayName.split(' ')[0] || clubName;

  return (
    <div className="club-page">
      <header className="club-header">
        <div>
          <p className="club-eyebrow">Club workspace · {clubName || displayName}</p>
          <h1>Welcome, {firstName}.</h1>
          <p>
            Rooms your club is holding, requests waiting on the fest office, event listings, and approved funds &amp; reimbursements.
          </p>
        </div>
        <div className="settings-actions">
          <button type="button" className="secondary settings-btn-inline" onClick={() => onNavigate('venues')}>
            <CalendarIcon width={17} height={17} />
            See what&apos;s free
          </button>
          <button type="button" className="primary settings-btn-inline" onClick={() => onNavigate('book')}>
            <PlusIcon width={17} height={17} />
            Request a room
          </button>
        </div>
      </header>

      {error && <p className="error" role="alert">{error}</p>}

      <div className="club-stat-grid">
        <div className="club-stat-card">
          <small>Approved holds</small>
          <strong>{loading ? '—' : approved.length}</strong>
        </div>
        <div className="club-stat-card">
          <small>Pending requests</small>
          <strong>{loading ? '—' : pending.length}</strong>
        </div>
        <div className="club-stat-card">
          <small>Approved funds</small>
          <strong>{loading || !funds ? '—' : inr(funds.totals.approvedPaise)}</strong>
        </div>
        <div className="club-stat-card">
          <small>Bills submitted</small>
          <strong>{loading || !funds ? '—' : inr(funds.totals.billedPaise)}</strong>
        </div>
      </div>

      <section className="club-card">
        <div className="settings-section-head">
          <h2>Upcoming held rooms</h2>
          <button type="button" className="secondary settings-btn-inline" onClick={() => onNavigate('requests')}>
            View all bookings
          </button>
        </div>
        {loading ? (
          <p role="status" className="muted">Loading club bookings...</p>
        ) : approved.length === 0 ? (
          <p className="muted">No rooms approved yet. Check free slots and send a request.</p>
        ) : (
          <ul className="club-list">
            {approved.slice(0, 5).map(b => (
              <li key={b.id} className="club-list-row">
                <div className="club-list-copy">
                  <strong>{b.purpose}</strong>
                  <small>{b.venue_name} · {istDt(b.starts_at)} – {istDt(b.ends_at)} (IST)</small>
                </div>
                <span className="club-badge" data-status={b.status}>{b.status}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="club-card">
        <div className="settings-section-head">
          <h2>Pending &amp; recent feedback</h2>
          <button type="button" className="secondary settings-btn-inline" onClick={() => onNavigate('funds')}>
            <WalletIcon width={16} height={16} />
            Funds &amp; bills
          </button>
        </div>
        {!loading && pending.length === 0 && rejected.length === 0 ? (
          <p className="muted">Nothing waiting on the fest office right now.</p>
        ) : (
          <ul className="club-list">
            {[...pending, ...rejected].slice(0, 5).map(b => (
              <li key={b.id} className="club-list-row">
                <div className="club-list-copy">
                  <strong>{b.purpose}</strong>
                  <small>
                    {b.venue_name} · {istDt(b.starts_at)} (IST)
                    {b.rejection_reason ? ` · Reason: ${b.rejection_reason}` : ''}
                  </small>
                </div>
                <span className="club-badge" data-status={b.status}>{b.status}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
