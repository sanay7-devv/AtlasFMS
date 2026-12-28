import { useEffect, useState } from 'react';
import { api, message } from './api';
import { showInstant } from './booking-time';
import { ChevronRightIcon, ClockIcon, HistoryIcon, PlusIcon, ScanIcon, ShieldCheckIcon } from './icons';
import { rupees } from './money';
import { StatusBadge, TicketStub } from './ui';
import './student-home.css';

type WalletSummary = {
  balancePaise: number;
  coupons: { id: string; status: string; amount_paise: number }[];
};

type PassSummary = {
  valid_from: string;
  expires_at: string;
  checked_at: string | null;
};

type EventRow = {
  id: string;
  title: string;
  category: 'event' | 'proshow' | 'comedy';
  venueName: string;
  startsAt: string;
  endsAt: string;
  remainingSeats: number;
  outsiderFeePaise: number;
  myPass: { id: string; status: 'confirmed' | 'waitlisted'; checkedAt: string | null } | null;
};

const istGreeting = () => {
  const hour = Number(
    new Intl.DateTimeFormat('en-IN', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Kolkata' }).format(new Date()),
  );
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
};

const istNowLabel = () =>
  new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Asia/Kolkata',
  }).format(new Date()) + ' IST';

const categoryLabel: Record<'event' | 'proshow' | 'comedy', string> = {
  event: 'Event',
  proshow: 'Proshow',
  comedy: 'Comedy',
};

export function StudentHome({
  displayName,
  isOutsider,
  festName,
  searchQuery,
  onNavigate,
}: {
  displayName: string;
  isOutsider: boolean;
  festName: string;
  searchQuery: string;
  onNavigate: (page: 'events' | 'wallet' | 'pass') => void;
}) {
  const [wallet, setWallet] = useState<WalletSummary | null>(null);
  const [pass, setPass] = useState<PassSummary | null>(null);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const [wRes, eRes] = await Promise.all([
          api<WalletSummary>('/wallet'),
          api<{ events: EventRow[] }>('/events'),
        ]);
        if (cancelled) return;
        setWallet(wRes);
        setEvents(eRes.events);
        try {
          const pRes = await api<PassSummary>('/entry/pass', {});
          if (!cancelled) setPass(pRes);
        } catch {
          if (!cancelled) setPass(null);
        }
      } catch (e) {
        if (!cancelled) setError(message(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const firstName = displayName.trim().split(/\s+/)[0] || 'there';
  const activeCoupons = (wallet?.coupons ?? []).filter(c => c.status === 'active');
  const activeCouponTotal = activeCoupons.reduce((sum, c) => sum + (Number(c.amount_paise) || 0), 0);
  const q = searchQuery.trim().toLowerCase();
  const filteredEvents = events.filter(
    ev =>
      !q ||
      ev.title.toLowerCase().includes(q) ||
      ev.venueName.toLowerCase().includes(q) ||
      ev.category.toLowerCase().includes(q),
  );

  return (
    <div className="student-home">
      <header className="student-home-hero">
        <p className="eyebrow">{isOutsider ? 'OUTSIDER WORKSPACE' : 'STUDENT WORKSPACE'}</p>
        <h1>{istGreeting()}, {firstName}.</h1>
        <p className="muted">
          {festName} · {istNowLabel()} — live wallet balance, entry pass, and upcoming events from PostgreSQL.
        </p>
      </header>

      {error && <p className="error" role="alert">{error}</p>}

      <div className="student-home-grid">
        <section className="wallet-home-card" aria-label="ATLAS Wallet">
          <div className="wallet-home-body">
            <div className="wallet-home-top">
              <div>
                <p className="wallet-home-label">ATLAS Wallet</p>
                <strong className="wallet-home-balance text-money">
                  {loading || !wallet ? '—' : rupees(wallet.balancePaise)}
                </strong>
              </div>
              <button type="button" className="wallet-history-link" onClick={() => onNavigate('wallet')}>
                <HistoryIcon width={16} height={16} />
                <span>History</span>
              </button>
            </div>

            <p className="wallet-home-hint">
              Spend it at any counter with a QR. <span className="demo-money-pill">Demo money</span>
            </p>

            <div className="wallet-home-actions">
              <button type="button" className="primary wallet-pay-btn" onClick={() => onNavigate('wallet')}>
                <ScanIcon width={18} height={18} />
                <span>Pay</span>
              </button>
              <button type="button" className="wallet-topup-btn" onClick={() => onNavigate('wallet')}>
                <PlusIcon width={18} height={18} />
                <span>Top up</span>
              </button>
            </div>
          </div>

          <button type="button" className="wallet-pending-strip" onClick={() => onNavigate('wallet')}>
            <span className="wallet-pending-icon"><ClockIcon width={18} height={18} /></span>
            <span className="wallet-pending-copy">
              <strong>
                {activeCoupons.length === 0
                  ? 'No active stall coupons'
                  : `${activeCoupons.length} active coupon${activeCoupons.length === 1 ? '' : 's'}`}
              </strong>
              <small>
                {activeCoupons.length === 0
                  ? isOutsider
                    ? 'Ready for mock top-up or stall QR'
                    : 'Students enter events free without buying a pass'
                  : `${rupees(activeCouponTotal)} reserved for stall scan`}
              </small>
            </span>
            <span className="wallet-pending-action">
              {activeCoupons.length === 0 ? 'Open wallet' : 'View QR'}
              <ChevronRightIcon width={16} height={16} />
            </span>
          </button>
        </section>

        <section className="student-pass-column" aria-label="Your entry pass">
          <h2 className="student-section-heading">Your pass</h2>
          <TicketStub className="student-home-pass-stub" railLabel="Admit one">
            <div className="student-pass-head">
              <div>
                <p className="student-pass-eyebrow">{isOutsider ? 'OUTSIDER ENTRY PASS' : 'STUDENT FREE PASS'}</p>
                <h3 className="student-pass-title">{festName}</h3>
              </div>
              <StatusBadge tone={pass?.checked_at ? 'used' : pass ? 'approved' : 'pending'}>
                {pass?.checked_at ? 'Checked in' : pass ? 'Valid' : 'Pending'}
              </StatusBadge>
            </div>

            <dl className="student-pass-meta">
              <div>
                <dt>Access</dt>
                <dd>{isOutsider ? 'Paid pass holder' : 'Always free · direct QR'}</dd>
              </div>
              <div>
                <dt>Gate</dt>
                <dd>Main Gate</dd>
              </div>
            </dl>

            <button type="button" className="student-pass-open" onClick={() => onNavigate('pass')}>
              <span className="student-pass-open-label">
                <ShieldCheckIcon width={16} height={16} />
                Open to show QR
              </span>
              <ChevronRightIcon width={18} height={18} />
            </button>
          </TicketStub>
        </section>
      </div>

      <section className="student-events-preview" aria-label="Events and shows">
        <div className="student-events-head">
          <h2>Events &amp; shows</h2>
          <button type="button" className="secondary" onClick={() => onNavigate('events')}>
            View all events
          </button>
        </div>

        {loading ? (
          <p role="status">Loading events…</p>
        ) : filteredEvents.length === 0 ? (
          <p className="muted">{q ? `No events match "${searchQuery}".` : 'No events scheduled yet.'}</p>
        ) : (
          <div className="student-events-list">
            {filteredEvents.slice(0, 5).map(ev => (
              <button
                key={ev.id}
                type="button"
                className="student-event-row"
                onClick={() => onNavigate('events')}
              >
                <div className="student-event-time text-money">{showInstant(ev.startsAt)}</div>
                <div className="student-event-copy">
                  <strong>{ev.title}</strong>
                  <small>{categoryLabel[ev.category]} · {ev.venueName} · {ev.remainingSeats} left</small>
                </div>
                <span className="student-event-price text-money">
                  {isOutsider ? (ev.outsiderFeePaise === 0 ? 'FREE' : rupees(ev.outsiderFeePaise)) : 'FREE'}
                </span>
                <ChevronRightIcon width={16} height={16} />
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
