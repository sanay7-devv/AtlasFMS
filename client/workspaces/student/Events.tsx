import { useEffect, useRef, useState, type FormEvent } from 'react';
import { toDataURL } from 'qrcode';
import { api, message, RequestError, type Fest } from '../../shared/lib/api';
import { daysOfFest, istDay, istInstant, showDay, showInstant } from '../../shared/lib/booking-time';
import { rupees } from '../../shared/lib/money';
import { QRScanner } from '../../shared/components/QRScanner';
import { EmptyState, PageHeader, StatusBadge, TicketStub } from '../../shared/components/ui';
import './events.css';

type EventItem = {
  id: string;
  title: string;
  category: 'event' | 'proshow' | 'comedy';
  venueName: string;
  venueCode?: string | null;
  clubName?: string | null;
  description?: string;
  prizePoolPaise?: number;
  isSample?: boolean;
  startsAt: string;
  endsAt: string;
  capacity: number;
  confirmedCount: number;
  checkedInCount?: number;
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
        setNotice(`Pass confirmed for ${ev.title} (${rupees(res.feePaidPaise)} deducted from mock wallet). Your seat is reserved — open View QR to show at the gate.`);
      } else {
        setNotice(`Entry QR ready for ${ev.title}! Your seat is confirmed when scanned at the gate.`);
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
                <p className="muted">{ev.venueCode ? `[${ev.venueCode}] ` : ''}{ev.venueName} · {ist(ev.startsAt)}</p>
                {ev.description && <p className="muted">{ev.description}</p>}
                <div className="event-meta">
                  {ev.isSample && <StatusBadge tone="pending">Sample data</StatusBadge>}
                  {Boolean(ev.prizePoolPaise && ev.prizePoolPaise > 0) && (
                    <StatusBadge tone="approved">Prize pool {rupees(ev.prizePoolPaise!)}</StatusBadge>
                  )}
                  <StatusBadge tone={full ? 'rejected' : 'approved'}>
                    {full ? `Full · ${ev.waitlistedCount} waiting` : `${ev.remainingSeats} seats left`}
                  </StatusBadge>
                  {ev.confirmedCount > 0 && (
                    <StatusBadge tone="pending">
                      {`${ev.confirmedCount} QR${ev.confirmedCount === 1 ? '' : 's'} issued`}
                    </StatusBadge>
                  )}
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

type VenueOption = { id: string; code?: string | null; name: string; capacity: number };
type ProposalSlot = {
  id: string;
  venueId: string | null;
  venueName: string | null;
  venueCode: string | null;
  dayLabel: string;
  startsAt: string;
  endsAt: string;
  conflict: boolean;
};
type Proposal = {
  id: string;
  title: string;
  category: 'event' | 'proshow' | 'comedy';
  description: string;
  prizePoolPaise: number;
  outsiderFeePaise: number;
  capacity: number;
  status: 'draft' | 'pending' | 'published' | 'rejected';
  venueName: string;
  startsAt: string;
  endsAt: string;
  clubName: string;
  rejectionReason: string | null;
  isSample: boolean;
  slots: ProposalSlot[];
};

type SlotDraft = { key: string; venueId: string; day: string; start: string; end: string };

export function EventProposals({ fest, admin = false }: { fest: Fest; admin?: boolean }) {
  const days = daysOfFest(fest.starts_at, fest.ends_at);
  const today = istDay(new Date());
  const defaultDay = days.includes(today) ? today : (days[0] ?? '');

  const [venues, setVenues] = useState<VenueOption[]>([]);
  const [proposals, setProposals] = useState<Proposal[] | null>(null);
  const [filter, setFilter] = useState<'pending' | 'all'>(admin ? 'pending' : 'all');
  const [selectedId, setSelectedId] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  // Proposal form state (club organisers only)
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<'event' | 'proshow' | 'comedy'>('event');
  const [description, setDescription] = useState('');
  const [prizeRupees, setPrizeRupees] = useState('0');
  const [outsiderFeeRupees, setOutsiderFeeRupees] = useState('0');
  const [capacity, setCapacity] = useState('100');
  const [slots, setSlots] = useState<SlotDraft[]>([]);

  async function refresh() {
    setError('');
    try {
      const [vRes, pRes] = await Promise.all([
        api<{ venues: VenueOption[] }>('/venues'),
        api<{ proposals: Proposal[] }>('/event-proposals'),
      ]);
      setVenues(vRes.venues);
      setProposals(pRes.proposals);
      if (vRes.venues.length && !slots.length) {
        setSlots([{ key: crypto.randomUUID(), venueId: vRes.venues[0]!.id, day: defaultDay, start: '10:00', end: '12:00' }]);
      }
    } catch (e) {
      setError(message(e));
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  function addSlot() {
    if (!venues.length || slots.length >= 10) return;
    setSlots(prev => [...prev, { key: crypto.randomUUID(), venueId: venues[0]!.id, day: defaultDay, start: '14:00', end: '16:00' }]);
  }

  function updateSlot(key: string, patch: Partial<SlotDraft>) {
    setSlots(prev => prev.map(s => (s.key === key ? { ...s, ...patch } : s)));
  }

  function removeSlot(key: string) {
    setSlots(prev => (prev.length > 1 ? prev.filter(s => s.key !== key) : prev));
  }

  async function submitProposal(e: FormEvent) {
    e.preventDefault();
    if (busy || !slots.length) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const payload = {
        id: crypto.randomUUID(),
        title: title.trim(),
        category,
        description: description.trim(),
        prizePoolPaise: Math.max(0, Math.round(Number(prizeRupees || 0) * 100)),
        outsiderFeePaise: Math.max(0, Math.round(Number(outsiderFeeRupees || 0) * 100)),
        capacity: Number(capacity),
        slots: slots.map(s => ({
          venueId: s.venueId,
          dayLabel: showDay(s.day),
          startsAt: istInstant(s.day, s.start),
          endsAt: istInstant(s.day, s.end),
        })),
      };
      await api('/event-proposals', payload);
      setNotice('Proposal submitted for admin verification. Students and outsiders will see it only after admin publishes it.');
      setTitle('');
      setDescription('');
      setPrizeRupees('0');
      setOutsiderFeeRupees('0');
      await refresh();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  async function decide(proposalId: string, decision: 'approve' | 'reject') {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const body = decision === 'approve' ? { decision } : { decision, reason: reason.trim() };
      const res = await api<{ status: string }>('/event-proposals/' + proposalId + '/decision', body);
      setNotice(res.status === 'published' ? 'Approved and published! Event is now visible to students and outsiders.' : 'Proposal rejected.');
      setReason('');
      setSelectedId('');
      await refresh();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  const visible = (proposals ?? []).filter(p => filter === 'all' || p.status === 'pending');
  const selected = proposals?.find(p => p.id === selectedId);

  return (
    <>
      <PageHeader
        eyebrow={admin ? 'ADMIN VERIFICATION' : 'CLUB EVENT PROPOSALS'}
        title="Event proposals"
        description={
          admin
            ? 'Verify club event details, prize pools, capacity, and venue slots before publishing to students and outsiders.'
            : 'Submit single- or multi-day event structures with venue slots. Events stay hidden until admin approves and publishes them.'
        }
        actions={<button className="secondary" disabled={busy} onClick={() => void refresh()}>Refresh</button>}
      />
      {error && <p role="alert" className="error">{error}</p>}
      {notice && <p role="status" className="booking-notice">{notice}</p>}

      {!admin && (
        <form className="panel booking-panel" onSubmit={e => void submitProposal(e)}>
          <h2>Propose a new event</h2>
          <label>Event title
            <input required maxLength={120} value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Battle of Bands" />
          </label>
          <div className="booking-times">
            <label>Category
              <select value={category} onChange={e => setCategory(e.target.value as 'event' | 'proshow' | 'comedy')}>
                <option value="event">Fest event / competition</option>
                <option value="proshow">Proshow</option>
                <option value="comedy">Comedy / open mic</option>
              </select>
            </label>
            <label>Expected headcount / capacity
              <input required type="number" min="1" max="50000" value={capacity} onChange={e => setCapacity(e.target.value)} />
            </label>
          </div>
          <label>How it will be conducted (format, rounds, team sizes)
            <textarea required maxLength={1500} rows={3} value={description} onChange={e => setDescription(e.target.value)} />
          </label>
          <div className="booking-times">
            <label>Prize pool (₹, optional)
              <input type="number" min="0" step="1" value={prizeRupees} onChange={e => setPrizeRupees(e.target.value)} />
            </label>
            <label>Outsider fee (₹ · students always ₹0)
              <input type="number" min="0" step="1" value={outsiderFeeRupees} onChange={e => setOutsiderFeeRupees(e.target.value)} />
            </label>
          </div>

          <h3>Venue &amp; time slots (single or multi-day)</h3>
          {slots.map((s, idx) => (
            <div key={s.key} className="booking-times" style={{ alignItems: 'end', marginBottom: '0.5rem' }}>
              <label>Slot {idx + 1} venue
                <select value={s.venueId} onChange={e => updateSlot(s.key, { venueId: e.target.value })}>
                  {venues.map(v => (
                    <option key={v.id} value={v.id}>{v.code ? `[${v.code}] ` : ''}{v.name} (cap {v.capacity})</option>
                  ))}
                </select>
              </label>
              <label>Day
                <select value={s.day} onChange={e => updateSlot(s.key, { day: e.target.value })}>
                  {days.map(d => <option key={d} value={d}>{showDay(d)}</option>)}
                </select>
              </label>
              <label>Start (IST)
                <input type="time" required value={s.start} onChange={e => updateSlot(s.key, { start: e.target.value })} />
              </label>
              <label>End (IST)
                <input type="time" required value={s.end} onChange={e => updateSlot(s.key, { end: e.target.value })} />
              </label>
              {slots.length > 1 && (
                <button type="button" className="secondary" onClick={() => removeSlot(s.key)}>Remove</button>
              )}
            </div>
          ))}
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            <button type="button" className="secondary" disabled={slots.length >= 10} onClick={addSlot}>+ Add another day / slot</button>
            <button type="submit" className="primary" disabled={busy || !title.trim() || !description.trim() || !venues.length}>
              {busy ? 'Submitting…' : 'Submit for admin approval'}
            </button>
          </div>
        </form>
      )}

      <div className="booking-days" role="group" aria-label="Filter proposals" style={{ marginTop: '1rem' }}>
        <button type="button" className="secondary" aria-pressed={filter === 'pending'} onClick={() => setFilter('pending')}>Pending</button>
        <button type="button" className="secondary" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All</button>
      </div>

      {!proposals ? (
        <p role="status">Loading proposals…</p>
      ) : !visible.length ? (
        <EmptyState mascot="kulhad" title="No proposals here" description="Submitted club event proposals will appear here." />
      ) : (
        <div className="booking-grid">
          <div className="booking-list">
            {visible.map(p => (
              <article key={p.id} className="booking-row" data-selected={selectedId === p.id}>
                <div>
                  <strong>{p.title}</strong>
                  <p className="muted">{p.clubName} · {p.venueName} · {p.capacity} seats</p>
                  <p className="muted">{p.description}</p>
                  <p className="fine">
                    Students: ₹0 · Outsiders: {p.outsiderFeePaise === 0 ? 'FREE' : rupees(p.outsiderFeePaise)}
                    {p.prizePoolPaise > 0 ? ` · Prize pool: ${rupees(p.prizePoolPaise)}` : ''}
                  </p>
                  {p.slots.length > 0 && (
                    <ul className="fine" style={{ margin: '0.4rem 0 0', paddingLeft: '1.1rem' }}>
                      {p.slots.map(s => (
                        <li key={s.id}>
                          {s.venueCode ? `[${s.venueCode}] ` : ''}{s.venueName ?? p.venueName}: {ist(s.startsAt)} – {ist(s.endsAt)}
                          {s.conflict && p.status === 'pending' ? ' (CONFLICT)' : ''}
                        </li>
                      ))}
                    </ul>
                  )}
                  {p.status === 'rejected' && p.rejectionReason && <p className="error">Reason: {p.rejectionReason}</p>}
                </div>
                <div className="booking-row-action">
                  {p.isSample && <StatusBadge tone="pending">Sample</StatusBadge>}
                  <StatusBadge tone={p.status === 'published' ? 'approved' : p.status === 'rejected' ? 'rejected' : 'pending'}>
                    {p.status === 'published' ? 'Published' : p.status}
                  </StatusBadge>
                  {admin && p.status === 'pending' && (
                    <button type="button" className="secondary" aria-pressed={selectedId === p.id} onClick={() => setSelectedId(p.id)}>
                      Review
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>

          {admin && selected && (
            <section className="panel booking-panel">
              <h2>Review proposal</h2>
              <strong>{selected.title}</strong>
              <p className="muted">{selected.clubName} · {selected.capacity} seats</p>
              <p>{selected.description}</p>
              <button
                type="button"
                className="primary"
                disabled={busy || selected.slots.some(s => s.conflict)}
                onClick={() => void decide(selected.id, 'approve')}
              >
                {busy ? 'Publishing…' : 'Approve & publish'}
              </button>
              <label>Rejection reason (required to reject)
                <textarea rows={2} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} />
              </label>
              <button
                type="button"
                className="secondary"
                disabled={busy || !reason.trim()}
                onClick={() => void decide(selected.id, 'reject')}
              >
                Reject proposal
              </button>
            </section>
          )}
        </div>
      )}
    </>
  );
}
