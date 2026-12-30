import { useEffect, useState } from 'react';
import { api } from '../../shared/lib/api';
import { Appearance, ThemeToggleButton } from '../../shared/components/AppearanceSettings';
import { ATLAS_FULL_FORM, Brand } from '../../shared/components/Brand';
import { showInstant } from '../../shared/lib/booking-time';
import { ArrowRightIcon, TicketIcon } from '../../shared/components/icons';
import { PatangMascot } from '../../shared/components/Mascot';
import { rupees } from '../../shared/lib/money';
import { TicketStub } from '../../shared/components/ui';
import './landing.css';

type PublicEvent = {
  id: string;
  title: string;
  category: 'event' | 'proshow' | 'comedy';
  venueName: string;
  venueCode?: string | null;
  isSample?: boolean;
  startsAt: string;
  endsAt: string;
  capacity: number;
  confirmedCount?: number;
  checkedInCount?: number;
  remainingSeats: number;
  studentFeePaise: number;
  outsiderFeePaise: number;
};

type AccessSummary = {
  id: string;
  goodFor: string;
  name: string;
  priceLabel: string;
  blurb: string;
  perks: string[];
  bestValue?: boolean;
  cta: string;
  accountHint: 'student' | 'outsider';
};

const categoryLabel: Record<'event' | 'proshow' | 'comedy', string> = {
  event: 'Event',
  proshow: 'Proshow',
  comedy: 'Comedy',
};

function buildAccessCards(events: PublicEvent[]): AccessSummary[] {
  const proshows = events.filter(e => e.category === 'proshow');
  const comedies = events.filter(e => e.category === 'comedy');
  const minPrice = (list: PublicEvent[]) => {
    if (!list.length) return 'TBA';
    const min = Math.min(...list.map(e => e.outsiderFeePaise));
    return min === 0 ? 'FREE' : `From ${rupees(min)}`;
  };
  return [
    {
      id: 'student-access',
      goodFor: 'Campus students · Direct QR',
      name: 'Student Entry',
      priceLabel: '₹0',
      blurb: 'Free registration across published fest events, proshows, and comedy nights.',
      perks: [
        'Instant single-use entry QR after sign-in',
        'Mock wallet & single-use stall coupons',
        'Real-time seat availability from PostgreSQL',
      ],
      cta: 'Create student account',
      accountHint: 'student',
    },
    {
      id: 'outsider-proshow',
      goodFor: `Outsiders · ${proshows.length} published proshow${proshows.length === 1 ? '' : 's'}`,
      name: 'Proshow Passes',
      priceLabel: minPrice(proshows),
      blurb: 'Per-show passes paid with mock wallet funds. Verified at the Proshow gate.',
      perks: [
        'Atomic seat cap & automatic waitlist queue',
        'Encrypted POS1 QR pass bound to the show',
        'No real payments — synthetic demo funds only',
      ],
      bestValue: true,
      cta: 'Register as outsider',
      accountHint: 'outsider',
    },
    {
      id: 'outsider-comedy',
      goodFor: `Outsiders · ${comedies.length} published comedy show${comedies.length === 1 ? '' : 's'}`,
      name: 'Comedy & Events',
      priceLabel: minPrice(comedies),
      blurb: 'Register per event using mock wallet funds with live remaining-seat counts.',
      perks: [
        'Category-strict QR verification at the gate',
        'Replay & expiry protection server-side',
        'Live updates directly from the database',
      ],
      cta: 'Register as outsider',
      accountHint: 'outsider',
    },
  ];
}

function CheckIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="perk-check">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

export function Landing({ onOpenSignIn }: { onOpenSignIn: (mode?: 'signin' | 'register', accountType?: 'student' | 'outsider') => void }) {
  const [events, setEvents] = useState<PublicEvent[]>([]);
  const [loadError, setLoadError] = useState('');
  useEffect(() => {
    void api<{ events: PublicEvent[] }>('/public/events')
      .then(r => { setEvents(r.events); setLoadError(''); })
      .catch(() => setLoadError('Live line-up could not be loaded right now. Sign in to access your workspace.'));
  }, []);

  const nextUp = events.find(e => e.category === 'proshow') ?? events[0] ?? null;
  const accessCards = buildAccessCards(events);

  return (
    <div className="landing-page">
      <header className="landing-topbar">
        <Brand />
        <nav className="landing-nav" aria-label="Public navigation">
          <a className="landing-nav-link" href="#coupons">Passes &amp; coupons</a>
          <a className="landing-nav-link" href="#lineup">Line-up</a>
        </nav>
        <div className="account-actions">
          <ThemeToggleButton />
          <Appearance />
          <button type="button" className="primary" onClick={() => onOpenSignIn('signin')}>Sign in</button>
        </div>
      </header>

      <main className="landing-main">
        <section className="landing-hero">
          <div className="landing-hero-copy">
            <p className="landing-edition-pill">ATLAS &apos;27 · Campus Fest Operations</p>
            <h1>The whole fest, from the first dhol to the last encore.</h1>
            <p className="landing-full-form">{ATLAS_FULL_FORM}</p>
            <p className="landing-lead">
              One line-up for events, proshows, comedy nights, mock wallet coupons, venue bookings, and live gate verification.
            </p>
            <div className="landing-hero-actions">
              <a className="primary landing-cta" href="#coupons">
                <TicketIcon width={18} height={18} />
                <span>View passes &amp; coupons</span>
              </a>
              <button type="button" className="secondary landing-cta" onClick={() => onOpenSignIn('signin')}>
                <span>Sign in</span>
                <ArrowRightIcon width={18} height={18} />
              </button>
            </div>
          </div>

          {nextUp ? (
            <div className="next-up-stage">
              <PatangMascot size={104} className="mascot-float next-up-mascot" />
              <TicketStub className="next-up-ticket" railLabel="Admit one · ATLAS '27">
                <div className="next-up-head">
                  <span className="next-up-label"><i className="next-up-dot" aria-hidden="true" />Next up</span>
                  <span className="event-category-pill">{categoryLabel[nextUp.category]}</span>
                </div>
                <div>
                  <h2 className="next-up-title">{nextUp.title}</h2>
                  <p className="muted">{nextUp.venueName}</p>
                </div>
                <dl className="next-up-meta">
                  <div><dt>Starts (IST)</dt><dd className="text-money">{showInstant(nextUp.startsAt)}</dd></div>
                  <div>
                    <dt>Seats</dt>
                    <dd className="text-money">
                      {nextUp.remainingSeats === 0 ? 'House full' : `${nextUp.remainingSeats} left`}
                      {nextUp.confirmedCount ? ` (${nextUp.confirmedCount} issued)` : ''}
                    </dd>
                  </div>
                  <div><dt>Entry</dt><dd>Free for students</dd></div>
                  <div><dt>Outsider fee</dt><dd className="text-money">{nextUp.outsiderFeePaise === 0 ? 'FREE' : rupees(nextUp.outsiderFeePaise)}</dd></div>
                </dl>
                <button type="button" className="primary" onClick={() => onOpenSignIn('signin')}>
                  <span>Sign in to register</span>
                  <ArrowRightIcon width={18} height={18} />
                </button>
              </TicketStub>
            </div>
          ) : (
            <div className="comic-panel-lg landing-mascot-card">
              <PatangMascot size={116} className="mascot-float" />
              <h2>Ready for the fest?</h2>
              <p className="muted">Sign in to claim your wallet, event passes, and gate QR codes.</p>
            </div>
          )}
        </section>

        <section id="coupons" className="landing-section">
          <div className="landing-section-head">
            <p className="eyebrow">ACCESS &amp; PRICING</p>
            <h2>Live pass access straight from the fest schedule.</h2>
            <p className="muted">Entry and event registration are always free for students. Outsiders pay per event using synthetic mock wallet funds — prices and seat counts below come directly from PostgreSQL.</p>
          </div>
          {loadError && <p role="alert" className="error">{loadError}</p>}
          <div className="coupon-tier-grid">
            {accessCards.map(tier => (
              <TicketStub key={tier.id} className="coupon-tier-ticket" railLabel="ATLAS '27 · Pass">
                <div className="coupon-tier-head">
                  <div>
                    <p className="coupon-tier-eyebrow">{tier.goodFor}</p>
                    <h3>{tier.name}</h3>
                  </div>
                  {tier.bestValue && <span className="coupon-best-value">Popular</span>}
                </div>
                <p className="coupon-tier-price text-money">{tier.priceLabel}</p>
                <p className="muted coupon-tier-blurb">{tier.blurb}</p>
                <ul className="coupon-perk-list">
                  {tier.perks.map(perk => (
                    <li key={perk}><CheckIcon /><span>{perk}</span></li>
                  ))}
                </ul>
                <button
                  type="button"
                  className={tier.bestValue ? 'primary coupon-tier-btn coupon-tier-btn-primary' : 'secondary coupon-tier-btn coupon-tier-btn-outline'}
                  aria-label={`${tier.cta} (${tier.priceLabel})`}
                  onClick={() => onOpenSignIn('register', tier.accountHint)}
                >
                  {tier.cta}
                </button>
              </TicketStub>
            ))}
          </div>
          <p className="muted coupon-tier-footnote">
            Demo only: zero real payments, synthetic identities and balances. All registrations and QR passes are enforced server-side in PostgreSQL.
          </p>
        </section>

        {events.length > 0 && (
          <section id="lineup" className="landing-section">
            <div className="landing-section-head">
              <p className="eyebrow">LIVE LINE-UP</p>
              <h2>Events &amp; shows</h2>
              {events.some(e => e.isSample) && (
                <p className="muted">Entries labelled <strong>Sample data</strong> are demo Pearl &apos;27 schedules and capacities, not official announcements.</p>
              )}
            </div>
            <div className="panel table-wrap">
              <table className="numeric-table">
                <thead>
                  <tr><th>Event</th><th>Type</th><th>Venue</th><th>Starts (IST)</th><th>Outsider fee</th></tr>
                </thead>
                <tbody>
                  {events.map(ev => (
                    <tr key={ev.id}>
                      <td><strong>{ev.title}</strong>{ev.isSample && <span className="muted"> · Sample data</span>}</td>
                      <td>{categoryLabel[ev.category]}</td>
                      <td>{ev.venueCode ? `[${ev.venueCode}] ` : ''}{ev.venueName}</td>
                      <td>{showInstant(ev.startsAt)}</td>
                      <td>{ev.outsiderFeePaise === 0 ? 'FREE' : rupees(ev.outsiderFeePaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
