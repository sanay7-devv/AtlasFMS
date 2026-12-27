import { useState } from 'react';
import { Button, Detail, Notice, PageHead, Panel, Status } from './components';

const requests = [
  {name:'Music rehearsal',club:'Rhythm Collective',place:'Auditorium A',time:'28 Dec · 10:30–12:00',count:'65 / 220',equipment:'Audio system',conflict:true},
  {name:'Film screening',club:'Frame Society',place:'Seminar Hall',time:'29 Dec · 15:00–16:30',count:'40 / 90',equipment:'Projector',conflict:false},
];
const metrics = [
  ['Approved bookings','Confirmed slots'],['Pending approvals','Awaiting a decision'],
  ['Redeemed sales','Completed redemptions'],['Unique check-ins','Attendees and guests']
];

function RequestDetail({request:r}:{request:typeof requests[number]}){
  const [reason,setReason]=useState('');
  const [notice,setNotice]=useState('');
  return <Detail active><Panel title={r.name} detail={r.club}>
    <dl className="p-details">
      <div><dt>Venue</dt><dd>{r.place}</dd></div>
      <div><dt>Time (IST)</dt><dd>{r.time}</dd></div>
      <div><dt>People / capacity</dt><dd>{r.count}</dd></div>
      <div><dt>Requirements</dt><dd>{r.equipment}</dd></div>
    </dl>
    {r.conflict?<Notice kind="danger">Conflict · This time is already booked. Approval unavailable.</Notice>
      :<Notice kind="success">Available in this example. Approval requires a fresh availability check.</Notice>}
    <label className="p-field">Reason for rejection
      <textarea rows={2} value={reason} onChange={e=>{setReason(e.target.value);setNotice('');}}/>
    </label>
    <div className="p-decisions">
      <Button disabled={r.conflict} onClick={()=>setNotice('Approval preview only. No booking changed.')}>Approve</Button>
      <Button secondary disabled={!reason.trim()} onClick={()=>setNotice('Rejection preview only. No booking changed.')}>Reject</Button>
    </div>
    {notice&&<Notice>{notice}</Notice>}
  </Panel></Detail>;
}

export function Admin({reviewing,selected,review,back}:{
  reviewing:boolean;selected:number;review:(index:number)=>void;back:()=>void;
}){
  return <>
    <PageHead title={reviewing?'Venue approvals':'Fest overview'}
      description={reviewing?'Review the requested slot and capacity before deciding.':'Live figures are unavailable in this preview.'}
      actions={reviewing?<Button secondary onClick={back}>Back to overview</Button>:undefined}/>
    {!reviewing&&<section className="p-metrics" aria-label="Fest metrics">
      {metrics.map(([label,desc])=><div key={label}><span>{label}</span><strong>—</strong><small>{desc}</small></div>)}
    </section>}
    <div className="p-admin-grid">
      <Panel title="Pending approvals" extra={<Status kind="warning">2 examples</Status>}>
        {requests.map((r,i)=><article key={r.name} className="p-request" data-selected={reviewing&&selected===i}>
          <div><h3>{r.name}</h3><p>{r.club} · {r.place}</p><strong>{r.time} IST</strong></div>
          {reviewing&&selected===i?<Status>Selected</Status>:<Button onClick={()=>review(i)}>Review</Button>}
        </article>)}
      </Panel>
      {reviewing?<RequestDetail key={selected} request={requests[selected]}/>:
        <Panel title="Attendance trend" detail="Unique accepted check-ins by day">
          <div className="p-empty p-chart-empty"><h3>No check-in data</h3><p>Daily totals will appear here after the first verified entries.</p></div>
        </Panel>}
    </div>
  </>;
}

