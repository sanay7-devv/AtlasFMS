import { useState } from 'react';
import { Button, Notice, PageHead, Panel } from './components';
import { days } from './attendee';
const timeSlots=['09:00–10:30','10:30–12:00','12:00–13:30','14:00–15:30'];
const venues={'Auditorium A':{capacity:220,occupied:[[1],[0,3],[2]]},'Seminar Hall':{capacity:90,occupied:[[],[2],[0]]},'Studio 2':{capacity:40,occupied:[[2],[1],[]]}};
type VenueName=keyof typeof venues;
export function Venue(){
  const [selected,setSelected]=useState({day:0,slot:0});
  const [venue,setVenue]=useState<VenueName>('Auditorium A');
  const [purpose,setPurpose]=useState('');
  const [headcount,setHeadcount]=useState('80');
  const [requirements,setRequirements]=useState('Projector, microphones');
  const [notice,setNotice]=useState('');
  const capacity=venues[venue].capacity;
  const valid=purpose.trim()&&Number(headcount)>=1&&Number(headcount)<=capacity&&Number.isInteger(Number(headcount));
  return <><PageHead title="Venue calendar" description="Rhythm Collective · 28–30 Dec 2026 · IST"/>
    <div className="p-venue-grid">
      <Panel title="Availability" detail="Pending requests do not reserve a slot.">
        <label className="p-field">Venue<select value={venue} onChange={e=>{setVenue(e.target.value as VenueName);setSelected({day:0,slot:0});setNotice('');}}>{Object.keys(venues).map(v=><option key={v}>{v}</option>)}</select></label>
        <div className="p-calendar-meta"><span><i className="p-key available"/>Available</span><span><i className="p-key booked"/>Approved booking</span><span><i className="p-key chosen"/>Selected</span></div>
        <div className="p-calendar" role="group" aria-label="Example venue availability">{days.map((day,di)=><div className="p-cal-day" key={day}><h3>{day}<small>Day {di+1}</small></h3>{timeSlots.map((slot,si)=>{
            const busy=venues[venue].occupied[di].includes(si),active=selected.day===di&&selected.slot===si;
            return <button key={slot} type="button" disabled={busy} aria-pressed={!busy&&active} className={'p-slot '+(busy?'booked':active?'chosen':'available')} onClick={()=>{setSelected({day:di,slot:si});setNotice('');}}><strong>{slot}</strong><span>{busy?'Approved':active?'Selected':'Available'}</span></button>;
          })}</div>)}</div>
        <div className="p-venue-details"><span>Capacity <strong>{capacity} people</strong></span><span>Equipment <strong>Projector · audio</strong></span></div>
      </Panel>
      <Panel title="New booking request" detail="Requests remain pending until approved.">
        <div className="p-selected-slot"><span>Selected slot (IST)</span><strong>{venue} · {days[selected.day]}</strong><small>{timeSlots[selected.slot]}</small></div>
        <label className="p-field">Purpose<input value={purpose} onChange={e=>{setPurpose(e.target.value);setNotice('');}} placeholder="e.g. rehearsal"/></label>
        <label className="p-field">Expected headcount<input inputMode="numeric" type="number" min="1" max={capacity} value={headcount} onChange={e=>{setHeadcount(e.target.value);setNotice('');}}/></label>
        {Number(headcount)>capacity&&<Notice kind="danger">Headcount exceeds example venue capacity.</Notice>}
        <label className="p-field">Equipment / requirements<textarea rows={3} value={requirements} onChange={e=>{setRequirements(e.target.value);setNotice('');}}/></label>
        <Button disabled={!valid} onClick={()=>setNotice('Request review prepared. No request has been submitted.')}>Preview request</Button>
        {notice&&<Notice>{notice}</Notice>}
      </Panel>
    </div>
  </>;
}

