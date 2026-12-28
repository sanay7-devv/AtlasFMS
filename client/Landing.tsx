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
    id: 'student-free',
    goodFor: 'Campus students',
    name: 'Student Pass',
    priceLabel: '₹0',
    blurb: 'Free registration for fest events & competitions, plus mock wallet access.',
    perks: [
      'Free entry to Battle of Bands & CodeSprint',
      'Discounted proshow & comedy night passes',
      'Mock wallet & single-use stall QR coupons',
    ],
    cta: 'Get Student Pass',
    accountHint: 'student',
  },
  {
    id: 'proshow-bundle',
    goodFor: 'Direct QR entry',
    name: 'Proshow Night',
    priceLabel: '₹299 / ₹599',
    blurb: 'Star Night Proshow at Festival Arena Ground with encrypted POS1 QR pass.',
    perks: [
      'Student fee ₹299 · Outsider fee ₹599 (mock)',
      'Instant QR pass after wallet confirmation',
      'Dedicated Proshow gate scanner verification',
    ],
    bestValue: true,
    cta: 'Buy Proshow Pass',
    accountHint: 'outsider',
  },
  {
    id: 'comedy-pass',
    goodFor: 'Open Air Stage',
    name: 'Comedy Night',
    priceLabel: '₹149 / ₹299',
    blurb: 'Stand-Up Comedy Night with waitlist protection and single-use entry QR.',
    perks: [
      'Student fee ₹149 · Outsider fee ₹299 (mock)',
      'Category-locked Comedy gate verification',
      'Zero double-admit guarantee via PostgreSQL',
    ],
    cta: 'Buy Comedy Pass',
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
                <div><dt>Student</dt><dd className="text-money">{nextUp.studentFeePaise === 0 ? 'FREE' : rupees(nextUp.studentFeePaise)}</dd></div>
                <div><dt>Outsider</dt><dd className="text-money">{rupees(nextUp.outsiderFeePaise)}</dd></div>
              </dl>
              <button type="button" className="primary" onClick={() => onOpenSignIn('signin')}>
                <span>Sign in to register</span>
                <ArrowRightIcon width={18} height={18} />
              </button>
            </TicketStub>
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
            <p className="eyebrow">PASSES &amp; COUPONS</p>
            <h2>Pick your pass before the gates open.</h2>
            <p className="muted">Mock demo pricing only — zero real payments. Sign in or create a free Student or Outsider account to issue QR passes.</p>
          </div>
          <div className="coupon-tier-grid">
            {couponTiers.map(tier => (
              <TicketStub key={tier.id} className="coupon-tier-ticket" railLabel="ATLAS '27 · Coupon">
                <div className="coupon-tier-head">
                  <div>
                    <p className="coupon-tier-eyebrow">{tier.goodFor}</p>
                    <h3>{tier.name}</h3>
                  </div>
                  {tier.bestValue && <span className="demo-pill">Best value</span>}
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
                  className={tier.bestValue ? 'primary coupon-tier-btn' : 'secondary coupon-tier-btn'}
                  onClick={() => onOpenSignIn('register', tier.accountHint)}
                >
                  {tier.cta}
                </button>
              </TicketStub>
            ))}
          </div>
        </section>

        {events.length > 0 && (
          <section id="lineup" className="landing-section">
            <div className="landing-section-head">
              <p className="eyebrow">LIVE LINE-UP</p>
              <h2>Events &amp; shows</h2>
            </div>
            <div className="panel table-wrap">
              <table className="numeric-table">
                <thead>
                  <tr><th>Event</th><th>Type</th><th>Venue</th><th>Starts (IST)</th><th>Student</th><th>Outsider</th></tr>
                </thead>
                <tbody>
                  {events.map(ev => (
                    <tr key={ev.id}>
                      <td><strong>{ev.title}</strong></td>
                      <td>{categoryLabel[ev.category]}</td>
                      <td>{ev.venueName}</td>
                      <td>{showInstant(ev.startsAt)}</td>
                      <td>{ev.studentFeePaise === 0 ? 'FREE' : rupees(ev.studentFeePaise)}</td>
                      <td>{rupees(ev.outsiderFeePaise)}</td>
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
