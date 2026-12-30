import { useEffect, useState, type FormEvent } from 'react';
import { api, message } from '../../shared/lib/api';
import { CalendarIcon } from '../../shared/components/icons';
import './club.css';

const istDateTime = (day: string, time: string) => new Date(`${day}T${time}:00+05:30`).toISOString();

type Venue = { id: string; name: string; location: string; capacity: number; equipment: string[] };
type CheckResult = {
  conflict: {
    id: string;
    venueId: string;
    clubName: string;
    title: string;
    status: string;
    startsAt: string;
    endsAt: string;
    mine: boolean;
  } | null;
  freeRooms: { venueId: string; name: string; capacity: number; location: string }[];
  freeTimes: { startsAt: string; endsAt: string }[];
  overCapacity: boolean;
};

const istHm = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Kolkata' }).format(new Date(iso));

const istDate = (iso: string) =>
  new Date(Date.parse(iso) + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);

export function ClubRequestRoom({
  onCreated,
  onOpenCalendar,
}: {
  onCreated: () => void;
  onOpenCalendar: () => void;
}) {
  const [venues, setVenues] = useState<Venue[]>([]);
  const [venueId, setVenueId] = useState('');
  const [day, setDay] = useState(() => istDate(new Date(Date.now() + 86400_000).toISOString()));
  const [startTime, setStartTime] = useState('14:00');
  const [endTime, setEndTime] = useState('16:00');
  const [headcount, setHeadcount] = useState('40');
  const [purpose, setPurpose] = useState('');
  const [requirements, setRequirements] = useState('');
  const [check, setCheck] = useState<CheckResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());

  useEffect(() => {
    void api<{ venues: Venue[] }>('/venues')
      .then(res => {
        setVenues(res.venues);
        if (res.venues[0]) setVenueId(res.venues[0].id);
      })
      .catch(err => setError(message(err)));
  }, []);

  const selectedVenue = venues.find(v => v.id === venueId);
  const headcountNum = Number(headcount);

  useEffect(() => {
    if (!venueId || !day || !startTime || !endTime || !Number.isInteger(headcountNum) || headcountNum < 1) {
      setCheck(null);
      return;
    }
    const startsAt = istDateTime(day, startTime);
    const endsAt = istDateTime(day, endTime);
    if (Date.parse(endsAt) <= Date.parse(startsAt)) {
      setCheck(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setChecking(true);
      void api<CheckResult>('/bookings/check', { venueId, startsAt, endsAt, headcount: headcountNum })
        .then(res => setCheck(res))
        .catch(() => setCheck(null))
        .finally(() => setChecking(false));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [venueId, day, startTime, endTime, headcountNum]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError('');
    setSuccess('');
    const startsAt = istDateTime(day, startTime);
    const endsAt = istDateTime(day, endTime);
    if (Date.parse(endsAt) <= Date.parse(startsAt)) {
      setError('End time must be after start time.');
      return;
    }
    setSubmitting(true);
    try {
      await api('/bookings', {
        id: requestId,
        venueId,
        startsAt,
        endsAt,
        purpose: purpose.trim(),
        headcount: headcountNum,
        requirements: requirements.trim(),
      });
      setSuccess('Room booking request submitted to the fest office.');
      setPurpose('');
      setRequirements('');
      setRequestId(crypto.randomUUID());
      onCreated();
    } catch (err) {
      setError(message(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="club-page">
      <header className="club-header">
        <div>
          <p className="club-eyebrow">Bookings</p>
          <h1>Request a room</h1>
          <p>We check availability live as you pick a room and time, and suggest free alternatives if a slot is already taken.</p>
        </div>
        <button type="button" className="secondary settings-btn-inline" onClick={onOpenCalendar}>
          <CalendarIcon width={17} height={17} />
          See what&apos;s free
        </button>
      </header>

      <form className="club-card" onSubmit={e => void submit(e)}>
        {error && <p className="error" role="alert">{error}</p>}
        {success && <div className="settings-alert" data-tone="success" role="status">{success}</div>}

        <div className="club-form-grid">
          <label className="club-field">
            Room / venue
            <select value={venueId} onChange={e => setVenueId(e.target.value)} required>
              {venues.map(v => (
                <option key={v.id} value={v.id}>{v.name} ({v.capacity} seats · {v.location})</option>
              ))}
            </select>
          </label>
          <label className="club-field">
            Expected headcount
            <input
              type="number"
              min={1}
              max={100000}
              required
              value={headcount}
              onChange={e => setHeadcount(e.target.value)}
            />
          </label>
          <label className="club-field">
            Date (IST)
            <input type="date" required value={day} onChange={e => setDay(e.target.value)} />
          </label>
          <div className="club-form-grid" style={{ gap: 10 }}>
            <label className="club-field">
              Start time
              <input type="time" required value={startTime} onChange={e => setStartTime(e.target.value)} />
            </label>
            <label className="club-field">
              End time
              <input type="time" required value={endTime} onChange={e => setEndTime(e.target.value)} />
            </label>
          </div>
        </div>

        {selectedVenue && headcountNum > selectedVenue.capacity && (
          <p className="error" role="alert">
            {selectedVenue.name} holds {selectedVenue.capacity} people. Pick a larger room or reduce headcount.
          </p>
        )}

        {checking && <p role="status" className="muted" style={{ margin: 0, fontSize: 14 }}>Checking room availability...</p>}

        {check?.conflict && (
          <section className="club-conflict-box" role="alert">
            <div>
              <strong style={{ fontSize: 17 }}>That slot is already taken</strong>
              <p style={{ margin: '4px 0 0', fontSize: 14.5 }}>
                Held from <strong>{istHm(check.conflict.startsAt)}–{istHm(check.conflict.endsAt)}</strong> by{' '}
                <strong>{check.conflict.title}</strong> ({check.conflict.mine ? 'your club' : check.conflict.clubName} · {check.conflict.status}).
              </p>
            </div>
            <div className="club-suggestion-grid">
              <div className="club-suggestion-card">
                <h3>Free rooms at the same time</h3>
                {check.freeRooms.length === 0 ? (
                  <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>No other room fits this headcount at this time.</p>
                ) : (
                  check.freeRooms.map(r => (
                    <button
                      key={r.venueId}
                      type="button"
                      className="secondary settings-btn-inline"
                      style={{ justifyContent: 'space-between' }}
                      onClick={() => setVenueId(r.venueId)}
                    >
                      <span>{r.name}</span>
                      <small>{r.capacity} seats</small>
                    </button>
                  ))
                )}
              </div>
              <div className="club-suggestion-card">
                <h3>Free times in {selectedVenue?.name ?? 'this room'}</h3>
                {check.freeTimes.length === 0 ? (
                  <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>No free window of this duration left on this day.</p>
                ) : (
                  check.freeTimes.map(slot => (
                    <button
                      key={slot.startsAt}
                      type="button"
                      className="secondary settings-btn-inline"
                      onClick={() => {
                        setStartTime(istHm(slot.startsAt));
                        setEndTime(istHm(slot.endsAt));
                      }}
                    >
                      {istHm(slot.startsAt)} – {istHm(slot.endsAt)} IST
                    </button>
                  ))
                )}
              </div>
            </div>
          </section>
        )}

        {!checking && check && !check.conflict && !check.overCapacity && (
          <div className="settings-alert" data-tone="success" role="status">
            This slot looks free in {selectedVenue?.name}. Approval is confirmed atomically by the fest office.
          </div>
        )}

        <label className="club-field">
          Purpose / event title
          <input
            type="text"
            required
            maxLength={160}
            value={purpose}
            onChange={e => setPurpose(e.target.value)}
            placeholder="e.g. Dance club rehearsal or open mic night"
          />
        </label>

        <label className="club-field">
          Requirements &amp; setup notes (optional)
          <textarea
            maxLength={1000}
            value={requirements}
            onChange={e => setRequirements(e.target.value)}
            placeholder="Microphones, chairs, projector, extension cords..."
          />
        </label>

        <div className="settings-actions">
          <button type="submit" className="primary settings-btn-inline" disabled={submitting}>
            {submitting ? 'Sending request...' : 'Submit room request'}
          </button>
        </div>
      </form>
    </div>
  );
}
