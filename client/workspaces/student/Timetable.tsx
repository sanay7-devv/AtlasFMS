import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, message } from '../../shared/lib/api';
import { CalendarIcon, PlusIcon, RefreshIcon } from '../../shared/components/icons';
import './timetable.css';

type Venue = { id: string; code?: string | null; name: string; location: string; capacity: number; equipment: string[] };
type Block = {
  id: string;
  venueId: string;
  clubId: string;
  clubName: string;
  startsAt: string;
  endsAt: string;
  status: 'pending' | 'approved';
  title: string;
  mine: boolean;
};

type AvailabilityResponse = {
  fest: { id: string; name: string; starts_at: string; ends_at: string };
  venues: Venue[];
  blocks: Block[];
};

const OPEN_HOUR = 8;
const CLOSE_HOUR = 23;
const HOURS = CLOSE_HOUR - OPEN_HOUR;
const HOUR_PX = 58;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function istDateKey(iso: string): string {
  return new Date(Date.parse(iso) + IST_OFFSET_MS).toISOString().slice(0, 10);
}

function istMinutesFromMidnight(iso: string): number {
  const shifted = new Date(Date.parse(iso) + IST_OFFSET_MS);
  return shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
}

function formatHm(iso: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(iso));
}

function formatDayChip(dateKey: string): { label: string; sub: string } {
  const d = new Date(`${dateKey}T12:00:00+05:30`);
  return {
    label: new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' }).format(d),
    sub: dateKey,
  };
}

function assignLanes(blocks: Block[]): { laneById: Map<string, number>; laneCount: number } {
  const sorted = [...blocks].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const lanes: Block[][] = [];
  const laneById = new Map<string, number>();
  for (const b of sorted) {
    const start = Date.parse(b.startsAt);
    const end = Date.parse(b.endsAt);
    let idx = lanes.findIndex(list => list.every(o => Date.parse(o.endsAt) <= start || end <= Date.parse(o.startsAt)));
    if (idx === -1) {
      idx = lanes.length;
      lanes.push([]);
    }
    lanes[idx]!.push(b);
    laneById.set(b.id, idx);
  }
  return { laneById, laneCount: Math.max(1, lanes.length) };
}

function countOverlaps(blocks: Block[]): number {
  let clashes = 0;
  for (let i = 0; i < blocks.length; i++) {
    for (let j = i + 1; j < blocks.length; j++) {
      const a = blocks[i]!;
      const b = blocks[j]!;
      if (a.venueId !== b.venueId) continue;
      if (Date.parse(a.startsAt) < Date.parse(b.endsAt) && Date.parse(b.endsAt) > Date.parse(a.startsAt)) {
        clashes++;
      }
    }
  }
  return clashes;
}

export function Timetable({
  admin,
  onRequestRoom,
  onOpenApprovals,
}: {
  admin: boolean;
  onRequestRoom?: () => void;
  onOpenApprovals?: () => void;
}) {
  const [data, setData] = useState<AvailabilityResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'day' | 'week'>('day');
  const [selectedDay, setSelectedDay] = useState<string>('');
  const [mobileRoomId, setMobileRoomId] = useState<string>('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api<AvailabilityResponse>('/bookings/availability');
      setData(res);
      setMobileRoomId(prev => prev || res.venues[0]?.id || '');
      const todayKey = istDateKey(new Date().toISOString());
      const startKey = istDateKey(res.fest.starts_at);
      const endKey = istDateKey(res.fest.ends_at);
      setSelectedDay(prev => prev || (todayKey >= startKey && todayKey <= endKey ? todayKey : startKey));
    } catch (err) {
      setError(message(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const dayKeys = useMemo(() => {
    if (!data) return [];
    const keys: string[] = [];
    const startMs = Date.parse(`${istDateKey(data.fest.starts_at)}T12:00:00+05:30`);
    const endMs = Date.parse(`${istDateKey(data.fest.ends_at)}T12:00:00+05:30`);
    // Keep up to 14 days from selectedDay or fest start so the chip bar stays fast and usable.
    const anchor = selectedDay ? Date.parse(`${selectedDay}T12:00:00+05:30`) : startMs;
    const windowStart = Math.max(startMs, anchor - 2 * 86400_000);
    const windowEnd = Math.min(endMs, windowStart + 11 * 86400_000);
    for (let ms = windowStart; ms <= windowEnd; ms += 86400_000) {
      keys.push(istDateKey(new Date(ms).toISOString()));
    }
    return keys;
  }, [data, selectedDay]);

  const weekKeys = useMemo(() => dayKeys.slice(0, 4), [dayKeys]);

  const dayBlocks = useMemo(() => {
    if (!data || !selectedDay) return [];
    return data.blocks.filter(b => istDateKey(b.startsAt) === selectedDay);
  }, [data, selectedDay]);

  const clashes = useMemo(() => countOverlaps(dayBlocks), [dayBlocks]);

  function toneFor(block: Block) {
    if (admin) return block.status === 'approved' ? 'admin-approved' : 'admin-pending';
    if (block.mine) return block.status === 'approved' ? 'mine-approved' : 'mine-pending';
    return block.status === 'approved' ? 'other-approved' : 'other-pending';
  }

  function renderTrack(venue: Venue, blocks: Block[]) {
    const { laneById, laneCount } = assignLanes(blocks);
    return (
      <div
        className="tt-room-track"
        style={{ height: HOURS * HOUR_PX }}
        aria-label={`${venue.name} schedule`}
      >
        {Array.from({ length: HOURS + 1 }, (_, i) => (
          <div key={i} className="tt-hour-line" style={{ top: i * HOUR_PX }} aria-hidden="true" />
        ))}
        {blocks.length === 0 && <p className="tt-free-label">Free all day</p>}
        {blocks.map(block => {
          const openMin = OPEN_HOUR * 60;
          const startMin = Math.max(openMin, istMinutesFromMidnight(block.startsAt));
          const endMin = Math.min(CLOSE_HOUR * 60, istMinutesFromMidnight(block.endsAt));
          if (endMin <= openMin || startMin >= CLOSE_HOUR * 60) return null;
          const top = ((startMin - openMin) / 60) * HOUR_PX + 2;
          const height = Math.max(((endMin - startMin) / 60) * HOUR_PX - 4, 28);
          const lane = laneById.get(block.id) ?? 0;
          const widthPct = 100 / laneCount;
          const leftPct = lane * widthPct;
          const label = `${block.title} · ${block.clubName} · ${formatHm(block.startsAt)}–${formatHm(block.endsAt)} · ${block.status}`;
          return (
            <div
              key={block.id}
              className="tt-block"
              data-tone={toneFor(block)}
              title={label}
              style={{
                top,
                height,
                left: `calc(${leftPct}% + 3px)`,
                width: `calc(${widthPct}% - 6px)`,
              }}
            >
              <span className="tt-block-time">{formatHm(block.startsAt)}–{formatHm(block.endsAt)}</span>
              <span className="tt-block-title">{admin ? `${block.clubName}: ${block.title}` : block.title}</span>
              {height >= 58 && (
                <span className="tt-block-meta">
                  {admin ? block.status : block.mine ? `Yours · ${block.status}` : `${block.clubName} · ${block.status}`}
                </span>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  const activeMobileVenue = data?.venues.find(v => v.id === mobileRoomId) ?? data?.venues[0];

  return (
    <div className="tt-page">
      <header className="tt-header">
        <div>
          <p className="tt-eyebrow">{admin ? 'ADMIN TIMETABLE' : 'BOOKINGS'}</p>
          <h1>{admin ? 'Venue timetable' : "See what's free"}</h1>
          <p>
            {admin
              ? 'Rooms-by-time schedule across every club. Overlapping requests split side-by-side so clashes are never hidden.'
              : 'Every room from 08:00 to 23:00 (IST). Check free slots before sending a booking request.'}
          </p>
        </div>
        <div className="settings-actions">
          <button type="button" className="secondary settings-btn-inline" onClick={() => void load()} disabled={loading}>
            <RefreshIcon width={16} height={16} />
            Refresh
          </button>
          {admin && onOpenApprovals && (
            <button type="button" className="primary settings-btn-inline" onClick={onOpenApprovals}>
              <CalendarIcon width={16} height={16} />
              Review approvals
            </button>
          )}
          {!admin && onRequestRoom && (
            <button type="button" className="primary settings-btn-inline" onClick={onRequestRoom}>
              <PlusIcon width={16} height={16} />
              Request a room
            </button>
          )}
        </div>
      </header>

      {error && <p className="error" role="alert">{error}</p>}
      {loading && !data && <p role="status" className="muted">Loading timetable...</p>}

      {data && (
        <>
          <div className="tt-controls">
            <div className="tt-tabs-row">
              <div className="tt-mode-tabs" role="group" aria-label="Timetable view">
                <button type="button" className="tt-mode-tab" aria-pressed={mode === 'day'} onClick={() => setMode('day')}>Day view</button>
                <button type="button" className="tt-mode-tab" aria-pressed={mode === 'week'} onClick={() => setMode('week')}>Week overview</button>
              </div>
              <div className="tt-legend" aria-label="Legend">
                {admin ? (
                  <>
                    <span className="tt-legend-item"><i className="tt-swatch tt-swatch-mine-approved" />Approved</span>
                    <span className="tt-legend-item"><i className="tt-swatch tt-swatch-mine-pending" />Pending</span>
                  </>
                ) : (
                  <>
                    <span className="tt-legend-item"><i className="tt-swatch tt-swatch-mine-approved" />Yours · Approved</span>
                    <span className="tt-legend-item"><i className="tt-swatch tt-swatch-mine-pending" />Yours · Pending</span>
                    <span className="tt-legend-item"><i className="tt-swatch tt-swatch-other-approved" />Other club · Approved</span>
                    <span className="tt-legend-item"><i className="tt-swatch tt-swatch-other-pending" />Other club · Pending</span>
                  </>
                )}
              </div>
            </div>

            {mode === 'day' && (
              <div className="tt-day-strip" role="group" aria-label="Pick a day">
                {dayKeys.map(key => {
                  const chip = formatDayChip(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      className="tt-day-chip"
                      aria-pressed={selectedDay === key}
                      onClick={() => setSelectedDay(key)}
                    >
                      <span>{chip.label}</span>
                      <small>{chip.sub}</small>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {admin && mode === 'day' && clashes > 0 && (
            <div className="tt-clash-banner" role="alert">
              {clashes} overlapping slot {clashes === 1 ? 'clash' : 'clashes'} detected on {selectedDay}. Overlapping blocks are shown side-by-side below.
            </div>
          )}

          {mode === 'day' ? (
            <>
              <div className="tt-grid-wrap tt-desktop-grid">
                <div
                  className="tt-grid"
                  style={{ gridTemplateColumns: `56px repeat(${Math.max(1, data.venues.length)}, minmax(170px, 1fr))` }}
                >
                  <div aria-hidden="true" />
                  {data.venues.map(v => (
                    <div key={v.id} className="tt-col-head">
                      <strong>{v.name}</strong>
                      <small>{v.capacity} seats · {v.location}</small>
                    </div>
                  ))}
                  <div className="tt-gutter" style={{ height: HOURS * HOUR_PX }} aria-hidden="true">
                    {Array.from({ length: HOURS }, (_, i) => (
                      <span key={i} className="tt-hour-label" style={{ top: i * HOUR_PX + (i === 0 ? 0 : -8) }}>
                        {String(OPEN_HOUR + i).padStart(2, '0')}:00
                      </span>
                    ))}
                  </div>
                  {data.venues.map(v => (
                    <div key={v.id}>{renderTrack(v, dayBlocks.filter(b => b.venueId === v.id))}</div>
                  ))}
                </div>
              </div>

              <div className="tt-mobile-only">
                <div className="tt-mobile-rooms" role="group" aria-label="Pick a room">
                  {data.venues.map(v => (
                    <button
                      key={v.id}
                      type="button"
                      className="tt-day-chip"
                      aria-pressed={activeMobileVenue?.id === v.id}
                      onClick={() => setMobileRoomId(v.id)}
                    >
                      <span>{v.name}</span>
                      <small>{dayBlocks.filter(b => b.venueId === v.id).length} holds</small>
                    </button>
                  ))}
                </div>
                {activeMobileVenue && (
                  <div className="tt-grid-mobile" style={{ marginTop: 10 }}>
                    <div className="tt-gutter" style={{ height: HOURS * HOUR_PX }} aria-hidden="true">
                      {Array.from({ length: HOURS }, (_, i) => (
                        <span key={i} className="tt-hour-label" style={{ top: i * HOUR_PX + (i === 0 ? 0 : -8) }}>
                          {String(OPEN_HOUR + i).padStart(2, '0')}:00
                        </span>
                      ))}
                    </div>
                    {renderTrack(activeMobileVenue, dayBlocks.filter(b => b.venueId === activeMobileVenue.id))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="tt-grid-wrap">
              <table className="tt-week-table">
                <thead>
                  <tr>
                    <th>Room</th>
                    {weekKeys.map(k => (
                      <th key={k}>{formatDayChip(k).label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.venues.map(v => (
                    <tr key={v.id}>
                      <td>
                        <strong>{v.name}</strong>
                        <div className="muted" style={{ fontSize: 13 }}>{v.capacity} seats</div>
                      </td>
                      {weekKeys.map(k => {
                        const cellBlocks = data.blocks.filter(b => b.venueId === v.id && istDateKey(b.startsAt) === k);
                        return (
                          <td key={k}>
                            <button
                              type="button"
                              className="tt-week-cell-btn"
                              onClick={() => { setSelectedDay(k); setMobileRoomId(v.id); setMode('day'); }}
                            >
                              {cellBlocks.length === 0 ? (
                                <span className="muted">Free</span>
                              ) : (
                                <span>
                                  <strong>{cellBlocks.length} {cellBlocks.length === 1 ? 'hold' : 'holds'}</strong>
                                  <span style={{ display: 'block', fontSize: 12 }} className="muted">
                                    {cellBlocks.filter(b => b.status === 'pending').length} pending
                                  </span>
                                </span>
                              )}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
