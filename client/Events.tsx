import { useEffect, useRef, useState } from 'react';
import { toDataURL } from 'qrcode';
import { api, message, RequestError } from './api';
import { showInstant } from './booking-time';
import { rupees } from './money';
import { QRScanner } from './QRScanner';
import { EmptyState, PageHeader, StatusBadge, TicketStub } from './ui';
import './events.css';

type EventItem = {
  id: string;
  title: string;
  category: 'event' | 'proshow' | 'comedy';
  venueName: string;
  startsAt: string;
  endsAt: string;
  capacity: number;
  confirmedCount: number;
  waitlistedCount: number;
  remainingSeats: number;
  studentFeePaise: number;
  outsiderFeePaise: number;
  myFeePaise: number;
  myPass: {
    id: string;
    status: 'confirmed' | 'waitlisted';
    feePaidPaise: number;
    checkedAt: string | null;
  } | null;
};

type PassDetail = {
  code: string;
  title: string;
  category: string;
  venueName: string;
  startsAt: string;
  endsAt: string;
  checkedAt: string | null;
};

const categoryLabel: Record<'event' | 'proshow' | 'comedy', string> = {
  event: 'Fest event',
  proshow: 'Proshow',
  comedy: 'Comedy night',
};

const ist = (iso: string) => showInstant(iso) + ' IST';

export function EventsCatalog({ isOutsider }: { isOutsider: boolean }) {
  const [events, setEvents] = useState<EventItem[] | null>(null);
  const [filter, setFilter] = useState<'all' | 'event' | 'proshow' | 'comedy'>('all');
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [activePass, setActivePass] = useState<PassDetail | null>(null);
  const [qr, setQR] = useState('');
  const [passError, setPassError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);

  async function refresh() {
    setError('');
    try {
      const res = await api<{ events: EventItem[] }>('/events');
      setEvents(res.events);
    } catch (e) {
      setEvents(null);
      setError(message(e));
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function register(ev: EventItem) {
    if (busyId) return;
    setBusyId(ev.id);
    setError('');
    setNotice('');
    try {
      const res = await api<{ passId: string; status: 'confirmed' | 'waitlisted'; feePaidPaise: number }>(
        '/events/' + ev.id + '/register',
        { requestId: crypto.randomUUID() },
      );
      if (res.status === 'waitlisted') {
        setNotice(`Added to the waitlist for ${ev.title}. No fee charged.`);
      } else if (res.feePaidPaise > 0) {
        setNotice(`Pass confirmed for ${ev.title} (${rupees(res.feePaidPaise)} deducted from mock wallet). Open View QR to show at the gate.`);
      } else {
        setNotice(`Entry QR ready for ${ev.title}! Free for students.`);
        if (!isOutsider) void openPass(res.passId);
      }
      await refresh();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusyId('');
    }
  }

  async function openPass(passId: string) {
    setActivePass(null);
    setQR('');
    setPassError('');
    dialog.current?.showModal();
    try {
      const detail = await api<PassDetail>('/events/passes/' + passId + '/code');
      setActivePass(detail);
      if (!detail.checkedAt) {
        const rendered = await toDataURL(detail.code, { width: 320, margin: 4, errorCorrectionLevel: 'M' });
        setQR(rendered);
      }
    } catch (e) {
      setPassError(message(e));
    }
  }

  const visible = (events ?? []).filter(ev => filter === 'all' || ev.category === filter);

  return (
    <>
      <PageHeader
        eyebrow={isOutsider ? 'OUTSIDER PASSES & EVENTS' : 'STUDENT EVENTS & SHOWS'}
        title="Events & shows"
        description={
          isOutsider
            ? 'Mock registration fees apply for outsiders only. Confirm a pass to unlock your entry QR code.'
            : 'Entry and event registration are always free for students. No pass purchase needed — get your entry QR code directly.'
        }
        actions={<button className="secondary" onClick={() => void refresh()}>Refresh</button>}
      />
      {error && <p role="alert" className="error">{error}</p>}
      {notice && <p role="status" className="booking-notice">{notice}</p>}

      <div className="booking-days" role="group" aria-label="Filter events">
        {(['all', 'event', 'proshow', 'comedy'] as const).map(cat => (
          <button
            key={cat}
            type="button"
            className="secondary"
            aria-pressed={filter === cat}
            onClick={() => setFilter(cat)}
          >
            {cat === 'all' ? 'All' : categoryLabel[cat]}
          </button>
        ))}
      </div>

      {!events ? (
        <p role="status">Loading events…</p>
      ) : !visible.length ? (
        <EmptyState mascot="kulhad" title="No events in this category" description="Switch the filter to see other fest events and shows." />
      ) : (
        <div className="events-grid">
          {visible.map(ev => {
            const full = ev.remainingSeats === 0;
            const pass = ev.myPass;
            return (
              <TicketStub
                key={ev.id}
                className="event-ticket"
                railLabel={pass?.status === 'confirmed' ? 'Confirmed' : categoryLabel[ev.category]}
                stamp={pass?.checkedAt ? 'Checked in' : undefined}
              >
                <div className="event-ticket-top">
                  <span className="event-category-pill">{categoryLabel[ev.category]}</span>
                  <strong className="event-price text-money">
                    {isOutsider ? (ev.outsiderFeePaise === 0 ? 'FREE' : rupees(ev.outsiderFeePaise)) : 'FREE'}
                  </strong>
                </div>
                <h2 className="event-title">{ev.title}</h2>
                <p className="muted">{ev.venueName} · {ist(ev.startsAt)}</p>
                <div className="event-meta">
                  <StatusBadge tone={full ? 'rejected' : 'approved'}>
                    {full ? `Full · ${ev.waitlistedCount} waiting` : `${ev.remainingSeats} seats left`}
                  </StatusBadge>
                  {pass && (
                    <StatusBadge tone={pass.checkedAt ? 'used' : pass.status === 'confirmed' ? 'approved' : 'pending'}>
                      {pass.checkedAt ? 'Used' : pass.status === 'confirmed' ? 'Pass ready' : 'Waitlisted'}
                    </StatusBadge>
                  )}
                </div>
                <div className="event-actions">
                  {pass?.status === 'confirmed' ? (
                    <button type="button" className="primary" onClick={() => void openPass(pass.id)}>
                      View QR pass
                    </button>
                  ) : pass?.status === 'waitlisted' ? (
                    <button type="button" className="secondary" disabled>
                      In waitlist queue
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="primary"
                      disabled={busyId === ev.id}
                      onClick={() => void register(ev)}
                    >
                      {busyId === ev.id
                        ? 'Processing…'
                        : full
                          ? 'Join waitlist'
                          : !isOutsider
                            ? 'Get entry QR'
                            : ev.myFeePaise === 0
                              ? 'Register free'
                              : `Buy mock pass (${rupees(ev.myFeePaise)})`}
                    </button>
                  )}
                </div>
              </TicketStub>
            );
          })}
        </div>
      )}

      <dialog ref={dialog} className="coupon-dialog" aria-label="Show pass QR">
        {activePass && (
          <>
            <h2>{activePass.title}</h2>
            <p className="muted">{activePass.venueName} · {ist(activePass.startsAt)}</p>
            {activePass.checkedAt ? (
              <p className="booking-notice" role="status">Checked in at {ist(activePass.checkedAt)}.</p>
            ) : (
              <>
                {qr ? <img className="coupon-qr entry-qr" src={qr} alt="Show pass QR code" /> : <p role="status">Rendering QR…</p>}
                <label>Manual pass code
                  <input readOnly value={activePass.code} onFocus={e => e.target.select()} />
                </label>
              </>
            )}
          </>
        )}
        {passError && <p role="alert" className="error">{passError}</p>}
        <button type="button" className="secondary" onClick={() => dialog.current?.close()}>Close pass</button>
      </dialog>
    </>
  );
}

type ShowReview = {
  passId: string;
  title: string;
  category: 'proshow' | 'comedy' | 'event';
  venueName: string;
  holderName: string;
  expiresAt: string;
};

type ShowReceipt = {
  passId: string;
  title: string;
  category: string;
  holderName: string;
  checkedAt: string;
};

export function ShowGateCheckin({ category }: { category: 'proshow' | 'comedy' }) {
  const [code, setCode] = useState('');
  const [review, setReview] = useState<ShowReview | null>(null);
  const [receipt, setReceipt] = useState<ShowReceipt | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const requestId = useRef('');
  const reviewedCode = useRef('');

  const heading = category === 'proshow' ? 'Proshow entry checker' : 'Comedy entry checker';
  const desc = category === 'proshow'
    ? 'Verify Proshow QR passes (POS1:…) only. Comedy and main-gate passes are rejected automatically.'
    : 'Verify Comedy night QR passes (POS1:…) only. Proshow and main-gate passes are rejected automatically.';

  function clear(value = '') {
    if (inFlight.current) return;
    setCode(value);
    setReview(null);
    setReceipt(null);
    setError('');
    requestId.current = '';
    reviewedCode.current = '';
  }

  async function verify(value: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setCode(value);
    setError('');
    setReview(null);
    setReceipt(null);
    try {
      const res = await api<ShowReview>('/gate/show-verify', { code: value.trim(), category });
      setReview(res);
      reviewedCode.current = value.trim();
      requestId.current = crypto.randomUUID();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  async function confirm() {
    if (!review || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      const res = await api<{ receipt: ShowReceipt }>('/gate/show-checkin', {
        code: reviewedCode.current,
        category,
        requestId: requestId.current,
      });
      setReceipt(res.receipt);
      setReview(null);
      setCode('');
    } catch (e) {
      setError(message(e));
      if (e instanceof RequestError && e.status >= 400 && e.status < 500 && e.status !== 429) {
        setReview(null);
      }
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  return (
    <>
      <PageHeader eyebrow={category === 'proshow' ? 'PROSHOW GATE' : 'COMEDY GATE'} title={heading} description={desc} />
      <div className="wallet-grid">
        <section className="panel wallet-section">
          <QRScanner kind="pass" disabled={busy || Boolean(review)} onCode={v => void verify(v)} />
          <form className="wallet-section" onSubmit={e => { e.preventDefault(); void verify(code); }}>
            <label>Manual show pass code
              <input
                value={code}
                onChange={e => clear(e.target.value)}
                disabled={busy}
                placeholder="POS1:…"
                spellCheck={false}
                autoComplete="off"
                maxLength={80}
              />
            </label>
            <button className="secondary" disabled={busy || !code}>Verify {category} pass</button>
          </form>
          {error && <p role="alert" className="error">{error}</p>}
        </section>

        <section className="panel wallet-section">
          <h2>{receipt ? 'Entry confirmed' : review ? 'Review show pass' : 'Verification result'}</h2>
          {receipt ? (
            <>
              <strong>{receipt.holderName}</strong>
              <p className="muted">{receipt.title}</p>
              <p className="booking-notice" role="status">Admitted at {ist(receipt.checkedAt)}.</p>
              <button className="primary" onClick={() => clear()}>Scan another</button>
            </>
          ) : review ? (
            <>
              <strong>{review.holderName}</strong>
              <p>{review.title} · {review.venueName}</p>
              <p className="muted">Valid until {ist(review.expiresAt)}</p>
              <button className="primary" disabled={busy} onClick={() => void confirm()}>Confirm {category} entry</button>
              <button className="secondary" disabled={busy} onClick={() => clear()}>Cancel</button>
            </>
          ) : (
            <EmptyState mascot="patang" title="Ready to scan" description={`Scan a valid ${category} QR pass to verify before admitting.`} />
          )}
        </section>
      </div>
    </>
  );
}
