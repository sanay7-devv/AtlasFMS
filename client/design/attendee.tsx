import { useState, useRef } from 'react';
import { Button, CodePlaceholder, Currency, Notice, PageHead, Panel, Status, type Screen } from './components';
export const days = ['28 Dec','29 Dec','30 Dec'];
const programme = [
  [{title:'Opening performances',category:'Music',time:'10:00 – 11:30',place:'Open Air Theatre'},{title:'Campus lens',category:'Photography',time:'13:00 – 14:00',place:'Studio 2'},{title:'Acoustic showcase',category:'Music',time:'17:30 – 19:00',place:'Open Air Theatre'}],
  [{title:'Stage showcase',category:'Dance',time:'11:00 – 12:30',place:'Auditorium A'},{title:'General quiz',category:'Quiz',time:'15:00 – 16:00',place:'Seminar Hall'}],
  [{title:'Short film screening',category:'Film',time:'12:30 – 14:00',place:'Auditorium A'},{title:'Closing performances',category:'Music',time:'18:00 – 20:00',place:'Open Air Theatre'}],
];
function Coupon(){
  const dialog=useRef<HTMLDialogElement>(null);
  return <>
    <Button onClick={()=>dialog.current?.showModal()}>View active coupon · ₹120</Button>
    <dialog ref={dialog} aria-label="Active coupon" className="p-coupon">
      <div className="p-ticket"><span className="p-micro">CANTEEN CORNER · SAMPLE</span><strong><Currency amount={12000}/></strong><CodePlaceholder label="Coupon QR"/><p>One use · Expires 30 Dec, 21:00 IST.</p><small>Example fallback: DEMO-COUPON</small></div>
      <Button secondary onClick={()=>dialog.current?.close()}>Close coupon</Button>
    </dialog>
  </>;
}
export function Schedule({navigate}:{navigate:(screen:Screen)=>void}){
  const [day,setDay]=useState(0);
  return <><PageHead title="Your fest schedule" description="ATLAS Demo Fest · 28–30 Dec 2026 · IST" actions={<Coupon/>}/>
    <div className="p-schedule-grid">
      <Panel title="Programme" detail="All displayed times are IST." extra={<span className="p-micro">28–30 Dec 2026</span>}>
        <div className="p-days" role="group" aria-label="Programme day">{days.map((d,i)=><button key={d} type="button" className={day===i?'active':''} aria-pressed={day===i} onClick={()=>setDay(i)}><span>Day {i+1}</span><strong>{d}</strong></button>)}</div>
        <div className="p-event-list">{programme[day].map(event=><article className="p-event" key={event.title}><div className="p-event-time">{event.time}</div><div><span className="p-micro">{event.category}</span><h3>{event.title}</h3><p>{event.place}</p></div></article>)}</div>
      </Panel>
      <aside className="p-stack">
        <Panel title="Your entry pass" detail="Main gate · ATLAS Demo Fest"><div className="p-pass-mini"><span className="p-micro">ATTENDEE</span><strong>Demo attendee</strong><span>28–30 Dec</span></div></Panel>
        <Panel title="Payment at stalls"><p className="p-body">Use a mock wallet to issue a single-use coupon for the selected stall. Real payments are not supported.</p><Button onClick={()=>navigate('wallet')}>Open wallet</Button></Panel>
      </aside>
    </div>
  </>;
}
export function Wallet(){
  const [amount,setAmount]=useState('120');
  const [stall,setStall]=useState('Canteen Corner');
  const [notice,setNotice]=useState('');
  const [topup,setTopup]=useState('100');
  const [topupNotice,setTopupNotice]=useState('');
  const valid=Number(amount)>=1&&Number(amount)<=580&&/^\d+(\.\d{1,2})?$/.test(amount);
  return <><PageHead title="Wallet & coupons" description="Demo funds only · No real payments"/>
    <div className="p-wallet-grid">
        <section className="p-wallet-balance"><span>Example wallet balance</span><strong><Currency amount={58000}/></strong><small>Available for stall coupons</small></section> 
        <Panel title="Active coupon" extra={<Status kind="success">One use</Status>}><p>Canteen Corner · Expires 30 Dec, 21:00 IST</p><Coupon/></Panel>
        <Panel title="Mock top-up" detail="Review a synthetic credit; no real payment collection."><label className="p-field">Amount (₹)<input type="number" inputMode="decimal" min="1" step=".01" value={topup} onChange={e=>{setTopup(e.target.value);setTopupNotice('');}}/></label><Button secondary disabled={!/^\d+(\.\d{1,2})?$/.test(topup)||Number(topup)<1||Number(topup)>10000} onClick={()=>setTopupNotice('Mock top-up review: ₹'+Number(topup).toFixed(2)+'. No balance changed.')}>Preview top-up</Button>{topupNotice&&<Notice>{topupNotice}</Notice>}</Panel>
        <Panel title="Issue a coupon" detail="Choose a merchant and amount before confirmation.">
          <label className="p-field">Merchant<select value={stall} onChange={e=>{setStall(e.target.value);setNotice('');}}><option>Canteen Corner</option><option>Snack Studio</option></select></label>
          <label className="p-field">Amount (₹)<input inputMode="decimal" type="number" min="1" max="580" step="0.01" value={amount} onChange={e=>{setAmount(e.target.value);setNotice('');}}/></label>
          {!valid&&<Notice kind="danger">Enter ₹1–₹580 with up to two decimal places.</Notice>}
          <Button disabled={!valid} onClick={()=>setNotice('Example review: '+stall+' · ₹'+Number(amount).toFixed(2)+'. No coupon issued.')}>Preview coupon review</Button>
          {notice&&<Notice>{notice}</Notice>}
        </Panel>
      
        <Panel title="Recent transactions" detail="Example activity · IST"><div className="p-ledger"><div><span>Mock top-up<small>28 Dec, 10:10</small></span><strong className="p-positive">+ ₹700.00</strong></div><div><span>Coupon issued<small>28 Dec, 11:30</small></span><strong>− ₹120.00</strong></div></div></Panel>
      </div>
  </>;
}


