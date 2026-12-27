import { useState } from 'react';
import { Button, CodePlaceholder, Currency, Detail, Notice, PageHead, Panel, Status } from './components';
function ScanWindow({type}:{type:string}){return <div className="p-scan-window"><div className="p-scan-target"><span></span><span></span><span></span><span></span><p>{type} camera area</p><small>Camera inactive in design preview</small></div></div>}
type ScanOutcome='valid'|'invalid'|'expired'|'used'|'wrong'|'offline';
const scanOutcomes: { id:ScanOutcome; label:string }[]=[{id:'valid',label:'Valid example'},{id:'invalid',label:'Invalid code'},{id:'expired',label:'Expired'},{id:'used',label:'Already used'},{id:'wrong',label:'Wrong merchant / scope'},{id:'offline',label:'Network unavailable'}];
const scanMessages:Record<Exclude<ScanOutcome,'valid'>,string>={
  invalid:'This code could not be verified. Check the code and try again.',
  expired:'This code has expired. Do not accept it.',
  used:'This code has already been used. Do not process it twice.',
  wrong:'This code is not assigned to your scope. No action allowed.',
  offline:'Unable to verify with the server. Do not authorize offline.',
};
function Scanner({pass=false}:{pass?:boolean}){
  const [outcome,setOutcome]=useState<ScanOutcome>('valid');
  const [manual,setManual]=useState('');
  const [review,setReview]=useState(false);
  const [done,setDone]=useState(false);
  const noun=pass?'pass':'coupon';
  return <div className="p-split">
    <Panel title={pass?'Scan entry pass':'Scan coupon'}>
      <ScanWindow type={pass?'Pass':'Coupon'}/>
      <label className="p-field">Manual fallback code<input value={manual} onChange={e=>{setManual(e.target.value);setReview(false);setDone(false);}} placeholder={pass?'DEMO-PASS':'DEMO-COUPON'}/></label>
      <label className="p-field">Design outcome<select value={outcome} onChange={e=>{setOutcome(e.target.value as ScanOutcome);setReview(false);setDone(false);}}>{scanOutcomes.map(o=><option key={o.id} value={o.id}>{o.label}</option>)}</select></label>
      <Button onClick={()=>{setReview(true);setDone(false);}} disabled={!manual.trim()}>Preview verification</Button>
      <p className="p-caption">Example codes only. No offline acceptance.</p>
    </Panel>
    <Detail active={review}><Panel title="Verification result">
      {!review?<div className="p-empty"><div className="p-empty-symbol">—</div><h3>Awaiting verification</h3><p>Scan a code or enter the manual fallback to review the expected result.</p></div>:
        outcome!=='valid'?<Notice kind="danger">{scanMessages[outcome]}</Notice>:
        done?<Notice kind="success">Example {pass?'check-in':'redemption'} receipt shown. No actual {noun} was processed.</Notice>:
        <div className="p-stack"><Status kind="success">Example verified</Status><dl className="p-details"><div><dt>{pass?'Guest alias':'Merchant'}</dt><dd>{pass?'Guest G-014':'Canteen Corner'}</dd></div><div><dt>{pass?'Pass type':'Amount'}</dt><dd>{pass?'Guest performer':<Currency amount={12000}/>}</dd></div><div><dt>{pass?'Assigned gate':'Expires'}</dt><dd>{pass?'Main gate':'30 Dec, 21:00 IST'}</dd></div></dl><Notice>Preview only. Confirmation requires an online check.</Notice><Button onClick={()=>setDone(true)}>Preview {pass?'check-in':'redemption'} confirmation</Button></div>}
    </Panel></Detail>
  </div>;
}
export function Vendor(){return <><PageHead title="Verify a coupon" description="Assigned stall · Canteen Corner"/><Scanner/></>}
export function Gate(){return <><PageHead title="Gate check-in" description="Main gate · Verify a pass before confirming entry."/><Scanner pass/></>}
export function Guest(){
  return <><PageHead title="Your guest pass" description="Main gate · ATLAS Demo Fest"/><div className="p-split"><Panel title="Digital pass" extra={<Status kind="success">Example issued</Status>}><div className="p-ticket p-guest-ticket"><span className="p-micro">GUEST PERFORMER · SAMPLE</span><strong>Guest G-014</strong><span>28–30 December 2026</span><CodePlaceholder label="Entry pass QR"/><small>Example fallback: DEMO-PASS</small></div></Panel><Panel title="Schedule & logistics" detail="Example guest assignment"><dl className="p-details"><div><dt>Reporting</dt><dd>29 Dec · 09:30 IST</dd></div><div><dt>Venue</dt><dd>Auditorium A</dd></div><div><dt>Entry</dt><dd>Main gate</dd></div><div><dt>Requirements</dt><dd>Bring your digital pass. Check in with gate staff.</dd></div></dl><Notice>Guest invitations share only the required pass and itinerary details.</Notice></Panel></div>
  </>;
}


