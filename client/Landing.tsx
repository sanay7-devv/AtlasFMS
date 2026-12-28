import { useEffect, useState } from 'react';
import { api } from './api';
import { Appearance, ThemeToggleButton } from './AppearanceSettings';
import { ATLAS_FULL_FORM, Brand } from './Brand';
import { showInstant } from './booking-time';
import { ArrowRightIcon, TicketIcon } from './icons';
import { PatangMascot } from './Mascot';
import { rupees } from './money';
import { TicketStub } from './ui';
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
  remainingSeats: number;
  studentFeePaise: number;
  outsiderFeePaise: number;
};

type CouponTier = {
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

const couponTiers: CouponTier[] = [
  {
    id: 'day-pass',
    goodFor: 'Outsiders · Any one day',
    name: 'Day Pass',
    priceLabel: '₹400',
    blurb: 'Pick a day and come and go as you like.',
    perks: [
      'Entry to every venue for one day',
      'One re-entry at the gate per day',
      'Use it on any of the four days',
    ],
    cta: 'Buy Day Pass',
    accountHint: 'outsider',
  },
  {
    id: 'two-day-pass',
    goodFor: 'Outsiders · Any two days',
    name: 'Two-Day Pass',
    priceLabel: '₹750',
    blurb: 'Two days, your pick.',
    perks: [
      'Entry to every venue for two days',
      'Save ₹50 against two Day Passes',
      'One re-entry at the gate per day',
    ],
    cta: 'Buy Two-Day Pass',
    accountHint: 'outsider',
  },
  {
    id: 'all-access-pass',
    goodFor: 'Outsiders · All four days',
    name: 'All-Access Pass',
    priceLabel: '₹1,200',
    blurb: 'The whole fest, wristband and all.',
    perks: [
      'Entry to all four days, every venue',
      'Priority lane at Gate 1',
      'Reserved block at Rangmanch shows, subject to seats',
    ],
    bestValue: true,
    cta: 'Buy All-Access Pass',
    accountHint: 'outsider',
  },
];

const categoryLabel: Record<'event' | 'proshow' | 'comedy', string> = {
  event: 'Event',
  proshow: 'Proshow',
  comedy: 'Comedy',
};

function CheckIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="perk-check">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

export function Landing({ onOpenSignIn }: { onOpenSignIn: (mode?: 'signin' | 'register', accountType?: 'student' | 'outsider') => void }) {
  const [events, setEvents] = useState<PublicEvent[]>([]);
  useEffect(() => {
    void api<{ events: PublicEvent[] }>('/public/events').then(r => setEvents(r.events)).catch(() => undefined);
  }, []);

  const nextUp = events.find(e => e.category === 'proshow') ?? events[0] ?? null;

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
                  <div><dt>Seats</dt><dd className="text-money">{nextUp.remainingSeats === 0 ? 'House full' : `${nextUp.remainingSeats} left`}</dd></div>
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
            <p className="eyebrow">OUTSIDER PASSES</p>
            <h2>Pick your pass before the gates open.</h2>
            <p className="muted">Entry and event registration are always free for students — no pass needed, direct access to entry QR codes. Prices below are for outsiders only.</p>
          </div>
          <div className="coupon-tier-grid">
            {couponTiers.map(tier => (
              <TicketStub key={tier.id} className="coupon-tier-ticket" railLabel="ATLAS '27 · Coupon">
                <div className="coupon-tier-head">
                  <div>
                    <p className="coupon-tier-eyebrow">{tier.goodFor}</p>
                    <h3>{tier.name}</h3>
                  </div>
                  {tier.bestValue && <span className="coupon-best-value">Best value</span>}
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
                  aria-label={`${tier.cta} for ${tier.priceLabel}`}
                  onClick={() => onOpenSignIn('register', tier.accountHint)}
                >
                  {tier.cta}
                </button>
              </TicketStub>
            ))}
          </div>
          <p className="muted coupon-tier-footnote">
            Passes above are for outsider accounts only (mock demo pricing, no real payments). Students enter free with direct QR access and their college ID.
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
