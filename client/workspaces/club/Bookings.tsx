import { EmptyState, PageHeader, StatusBadge } from '../../shared/components/ui';
import { useEffect,useState,useRef,type FormEvent } from 'react';
import { api,message,type Fest } from '../../shared/lib/api';
import { daysOfFest,istDay,istInstant,overlaps,showDay,showInstant } from '../../shared/lib/booking-time';
import './bookings.css';

type Venue={id:string;name:string;location:string;capacity:number;equipment:string[]};
type Interval={id:string;venue_id:string;starts_at:string;ends_at:string};
type Booking=Interval&{club_name:string;venue_name:string;purpose:string;headcount:number;capacity:number;requirements:string;status:'pending'|'approved'|'rejected';conflict:boolean;rejection_reason:string|null;decided_at:string|null};
type VenueData={venues:Venue[];approved:Interval[]};
const label=(v:string)=>v.charAt(0).toUpperCase()+v.slice(1);
const slotLabel=(start:string,end:string)=>showInstant(start)+' – '+showInstant(end)+' IST';

function BookingRows({rows,selected,onSelect}:{rows:Booking[];selected?:string;onSelect?:(id:string)=>void}){
  if(!rows.length)return <EmptyState mascot="kulhad" title="No requests here yet" description="Requests matching this filter will appear here once submitted."/>;
  return <div className="booking-list">{rows.map(b=><article key={b.id} className="booking-row" data-selected={selected===b.id}>
    <div><strong>{b.purpose}</strong><p className="muted">{b.club_name} · {b.venue_name}</p><p>{slotLabel(b.starts_at,b.ends_at)}</p>
      {b.status==='rejected'&&<p>Reason: {b.rejection_reason}</p>}
      {b.decided_at&&<p className="fine">Decided {showInstant(b.decided_at)} IST</p>}
    </div>
    <div className="booking-row-action"><StatusBadge tone={b.status}>{label(b.status)}</StatusBadge>
      {b.status==='pending'&&b.conflict&&<StatusBadge tone="rejected">Conflict</StatusBadge>}
      {onSelect&&<button className="secondary" aria-pressed={selected===b.id} onClick={()=>onSelect(b.id)}>Review</button>}
    </div>
  </article>)}</div>;
}

export function BookingCalendar({fest,admin=false}:{fest:Fest;admin?:boolean}){
  const [data,setData]=useState<VenueData|null>(null);
  const [venueId,setVenueId]=useState('');
  const days=daysOfFest(fest.starts_at,fest.ends_at);
  const today=istDay(new Date());
  const [day,setDay]=useState(days.includes(today)?today:(days[0]??''));
  const [start,setStart]=useState('09:00'),[end,setEnd]=useState('10:30');
  const [purpose,setPurpose]=useState(''),[count,setCount]=useState(''),[requirements,setRequirements]=useState('');
  const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const id=useRef(crypto.randomUUID());
  const submitted=useRef('');
  async function refresh(){
    setLoading(true);
    try{const v=await api<VenueData>('/venues');setData(v);setVenueId(old=>v.venues.some(item=>item.id===old)?old:v.venues[0]?.id??'');}
    catch(e){setData(null);setError(message(e));}
    finally{setLoading(false);}
  }
  useEffect(()=>{void refresh();},[]);
  const venue=data?.venues.find(v=>v.id===venueId);
  const approved=data?.approved.filter(v=>v.venue_id===venueId)??[];
  function slot(from:string,to:string){
    if(!day||!from||!to)return {blocked:true,conflict:false};
    const a=istInstant(day,from),b=istInstant(day,to);
    return {blocked:Date.parse(a)>=Date.parse(b)||Date.parse(a)<Date.parse(fest.starts_at)||Date.parse(b)>Date.parse(fest.ends_at),
      conflict:approved.some(v=>overlaps(a,b,v.starts_at,v.ends_at))};
  }
  const selected=slot(start,end);
  async function submit(e:FormEvent){
    e.preventDefault();
    if(!venue||selected.blocked||busy)return;
    const body={venueId,startsAt:istInstant(day,start),endsAt:istInstant(day,end),purpose,headcount:Number(count),requirements};
    const fingerprint=JSON.stringify(body);
    if(submitted.current!==fingerprint){id.current=crypto.randomUUID();submitted.current=fingerprint;}
    setBusy(true);setError('');setNotice('');
    try{
      await api('/bookings',{...body,id:id.current});
      setNotice('Request received. Check My requests for its decision.');setPurpose('');setCount('');setRequirements('');
      submitted.current='';await refresh();
    }catch(e){setError(message(e)+' Review My requests before resubmitting if the connection failed.');}
    finally{setBusy(false);}
  }
  const ranges=[['09:00','10:30'],['10:30','12:00'],['12:00','13:30'],['13:30','15:00'],['15:00','16:30'],['16:30','18:00'],['18:00','19:30'],['19:30','21:00']];
  return <><PageHeader eyebrow="VENUE SCHEDULING" title="Venue calendar" description="Select a venue and time in IST." actions={<button className="secondary" disabled={loading} onClick={()=>{setError('');void refresh();}}>Refresh</button>}/>
    {error&&<p className="error" role="alert">{error}</p>}{notice&&<p className="booking-notice" role="status">{notice}</p>}
    {!data?<p role="status">{loading?'Loading venues…':'Availability unavailable. Refresh to retry.'}</p>:!venue?<p>No venues configured.</p>:<div className="booking-grid">
      <section className="panel booking-panel">
        <label>Venue<select value={venueId} onChange={e=>{setVenueId(e.target.value);setNotice('');}}>{data.venues.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
        <div className="venue-facts"><strong>{venue.location}</strong><span>{venue.capacity} people · {venue.equipment.join(', ')||'No listed equipment'}</span></div>
        {days.length>7?<label>Day<select value={day} onChange={e=>{setDay(e.target.value);setNotice('');}}>{days.map(d=><option key={d} value={d}>{showDay(d)}</option>)}</select></label>
        :<div className="booking-days" role="group" aria-label="Day">{days.map(d=><button key={d} className="secondary" aria-pressed={d===day} onClick={()=>{setDay(d);setNotice('');}}>{showDay(d)}</button>)}</div>}
        <div className="booking-slots" role="group" aria-label="Available time slots">{ranges.map(([a,b])=>{
          const state=slot(a,b),chosen=start===a&&end===b;
          return <button key={a} className="secondary booking-slot" disabled={state.blocked||state.conflict} aria-pressed={chosen&&!state.blocked&&!state.conflict} onClick={()=>{setStart(a);setEnd(b);setNotice('');}}><strong>{a}–{b}</strong><small>{state.blocked?'Outside fest':state.conflict?'Booked':chosen?'Selected':'Available'}</small></button>;
        })}</div>
        <h2>Confirmed reservations</h2>{approved.filter(b=>overlaps(b.starts_at,b.ends_at,istInstant(day,'00:00'),new Date(Date.parse(istInstant(day,'00:00'))+86400000).toISOString())).map(b=><p key={b.id}>{slotLabel(b.starts_at,b.ends_at)}</p>)}
        {!approved.some(b=>overlaps(b.starts_at,b.ends_at,istInstant(day,'00:00'),new Date(Date.parse(istInstant(day,'00:00'))+86400000).toISOString()))&&<p className="muted">No confirmed reservations for this day.</p>}
      </section>
      {!admin&&<form className="panel booking-panel" onSubmit={submit}>
        <h2>Request a booking</h2><p>{venue.name} · {showDay(day)}</p>
        <div className="booking-times"><label>Start (IST)<input type="time" value={start} required onChange={e=>setStart(e.target.value)}/></label><label>End (IST)<input type="time" value={end} required onChange={e=>setEnd(e.target.value)}/></label></div>
        {selected.blocked&&<p className="error" role="alert">Choose a valid interval within the fest.</p>}{selected.conflict&&<p className="error" role="alert">This interval has a confirmed booking. Choose another slot.</p>}
        <label>Purpose<input required maxLength={160} value={purpose} onChange={e=>setPurpose(e.target.value)} /></label>
        <label>Expected headcount<input required type="number" min="1" max={venue.capacity} value={count} onChange={e=>setCount(e.target.value)}/></label>
        <label>Requirements<textarea maxLength={1000} rows={3} value={requirements} onChange={e=>setRequirements(e.target.value)}/></label>
        <button className="primary" disabled={busy||loading||selected.blocked||selected.conflict||!purpose.trim()||Number(count)<1||Number(count)>venue.capacity}>{busy?'Submitting…':'Submit request'}</button>
        <p className="fine">Pending requests do not reserve the venue.</p>
      </form>}
    </div>}
  </>;
}

export function BookingRequests({admin=false}:{admin?:boolean}){
  const [rows,setRows]=useState<Booking[]|null>(null),[selected,setSelected]=useState('');
  const [filter,setFilter]=useState<'pending'|'all'>(admin?'pending':'all');
  const [reason,setReason]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true);
  async function refresh(){
    setLoading(true);
    try{const response=await api<{bookings:Booking[]}>('/bookings');setRows(response.bookings);}
    catch(e){setRows(null);setError(message(e));}
    finally{setLoading(false);}
  }
  useEffect(()=>{void refresh();},[]);
  const booking=rows?.find(b=>b.id===selected);
  async function decide(decision:'approve'|'reject'){
    if(!booking||busy)return;
    setBusy(true);setError('');setNotice('');
    try{const result=await api<{status:string}>('/bookings/'+booking.id+'/decision',decision==='approve'?{decision}:{decision,reason});setNotice('Request '+result.status+'.');setReason('');}
    catch(e){setError(message(e));}
    finally{await refresh();setBusy(false);}
  }
  async function cancelBooking(id:string){
    if(busy||!window.confirm('Cancel this booking request? Approved bookings can only be cancelled at least 48 hours before the event.'))return;
    setBusy(true);setError('');setNotice('');
    try{await api<{status:string}>('/bookings/'+id+'/cancel',{});setNotice('Booking cancelled.');setSelected('');}
    catch(e){setError(message(e));}
    finally{await refresh();setBusy(false);}
  }
  const canCancel=(b:Booking)=>b.status==='pending'||(b.status==='approved'&&Date.parse(b.starts_at)-Date.now()>=48*60*60*1000);
  return <><PageHeader eyebrow={admin?'APPROVAL QUEUE':'CLUB REQUESTS'} title={admin?'Venue approvals':'My bookings'} description={admin?'Review requests, capacity and conflicts.':'Track your club’s pending, approved, rejected, and cancelled bookings. Approved bookings can be cancelled at least 48 hours before the event.'} actions={<button className="secondary" disabled={loading||busy} onClick={()=>{setError('');void refresh();}}>Refresh</button>}/>
    {error&&<p className="error" role="alert">{error}</p>}{notice&&<p className="booking-notice" role="status">{notice}</p>}
    {rows?<div className={admin?'booking-grid':'booking-single'}>
      <section className="panel booking-panel">
        <div className="booking-days" role="group" aria-label="Filter requests"><button className="secondary" aria-pressed={filter==='pending'} onClick={()=>setFilter('pending')}>Pending ({rows.filter(b=>b.status==='pending').length})</button><button className="secondary" aria-pressed={filter==='all'} onClick={()=>setFilter('all')}>All ({rows.length})</button></div>
        <BookingRows rows={rows.filter(b=>filter==='all'||b.status==='pending')} selected={selected} onSelect={admin?id=>{setSelected(id);setReason('');setNotice('');setError('');}:undefined}/>
        {!admin&&rows.some(b=>b.status==='pending'||b.status==='approved')&&<div style={{marginTop:16,display:'grid',gap:8}}>
          <strong style={{fontSize:14}}>Cancel a booking (48h rule applies to approved bookings)</strong>
          {rows.filter(b=>b.status==='pending'||b.status==='approved').map(b=>(
            <div key={b.id} style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap',padding:'8px 12px',border:'1px solid var(--border)',borderRadius:8}}>
              <span style={{fontSize:14}}>{b.purpose} · {b.venue_name} · {label(b.status)}</span>
              <button type="button" className="secondary" disabled={busy||!canCancel(b)} onClick={()=>void cancelBooking(b.id)}>
                {canCancel(b)?'Cancel':'Within 48h'}
              </button>
            </div>
          ))}
        </div>}
      </section>
      {admin&&<section className="panel booking-panel">{booking?<><h2>{booking.purpose}</h2><p>{booking.club_name}</p><dl>
        <div><dt>Venue</dt><dd>{booking.venue_name}</dd></div><div><dt>Time</dt><dd>{slotLabel(booking.starts_at,booking.ends_at)}</dd></div>
        <div><dt>Headcount</dt><dd>{booking.headcount} / {booking.capacity}</dd></div><div><dt>Requirements</dt><dd>{booking.requirements||'None'}</dd></div>
        <div><dt>Status</dt><dd>{label(booking.status)}</dd></div>
        {booking.rejection_reason&&<div><dt>Reason</dt><dd>{booking.rejection_reason}</dd></div>}
      </dl>{booking.status==='pending'&&<><p className={booking.conflict?'error':'booking-notice'}>{booking.conflict?'Conflicts with an approved reservation.':'No current conflict. Availability is checked again on approval.'}</p>
        <label>Rejection reason<textarea rows={3} maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label>
        <div className="booking-times"><button className="primary" disabled={loading||busy||booking.conflict} onClick={()=>void decide('approve')}>Approve</button><button className="secondary" disabled={loading||busy||!reason.trim()} onClick={()=>void decide('reject')}>Reject</button></div></>}</>:<p className="muted">Select a request to review its details.</p>}</section>}
    </div>:<p role="status">{loading?'Loading requests…':'Requests unavailable. Refresh to retry.'}</p>}
  </>;
}
