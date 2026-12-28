import { EmptyState, PageHeader, StatusBadge, TicketStub } from './ui';
import { useEffect,useRef,useState,type FormEvent } from 'react';
import { api,message,RequestError } from './api';
import { toDataURL } from 'qrcode';
import { rupees,toPaise } from './money';
import { showInstant } from './booking-time';
import { QRScanner } from './QRScanner';
import './wallet.css';

type Coupon={id:string;vendor_id:string;vendor_name:string;amount_paise:number;expires_at:string;status:'active'|'expired'|'redeemed';created_at:string};
type WalletData={balancePaise:number;vendors:{id:string;name:string}[];entries:{id:string;kind:'topup'|'coupon_issued'|'event_pass';amount_paise:number;balance_after_paise:number;created_at:string}[];coupons:Coupon[]};
type Pending={kind:'topup'|'issue';requestId:string;amountPaise:number;vendorId?:string};
const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function recover(slot:string):{operation:Pending|null;blocked:boolean}{
  try{
    const raw=sessionStorage.getItem(slot);if(raw===null)return {operation:null,blocked:false};
    const p=JSON.parse(raw) as Pending;
    if(!p||!uuidPattern.test(p.requestId)||!Number.isInteger(p.amountPaise)||p.amountPaise<100||p.amountPaise>1000000||
      !(p.kind==='topup'&&p.vendorId===undefined||p.kind==='issue'&&typeof p.vendorId==='string'&&uuidPattern.test(p.vendorId)))throw new Error('Invalid pending operation');
    return {operation:p,blocked:false};
  }catch{return {operation:null,blocked:true};}
}
function definitive(e:unknown){return e instanceof RequestError&&e.status>=400&&e.status<500&&e.status!==429;}

export function Wallet({userId,festId}:{userId:string;festId:string}){
  const slot='pearlops.pending-wallet.'+userId+'.'+festId;
  const [recovery,setRecovery]=useState(()=>recover(slot));
  const pending=recovery.operation;
  const [data,setData]=useState<WalletData|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [topup,setTopup]=useState('100'),[value,setValue]=useState('50'),[merchant,setMerchant]=useState('');
  const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true);
  const [coupon,setCoupon]=useState<Coupon|null>(null),[code,setCode]=useState(''),[qr,setQR]=useState(''),[codeError,setCodeError]=useState('');
  const dialog=useRef<HTMLDialogElement>(null),codeGeneration=useRef(0);
  const inFlight=useRef(false);
  async function refresh(){
    setLoading(true);
    try{const result=await api<WalletData>('/wallet');setData(result);setMerchant(old=>result.vendors.some(v=>v.id===old)?old:result.vendors[0]?.id??'');}
    catch(e){setData(null);setError(old=>old||message(e));}
    finally{setLoading(false);}
  }
  useEffect(()=>{void refresh();return ()=>{codeGeneration.current++;};},[]);
  function clearCode(){codeGeneration.current++;setCode('');setQR('');setCoupon(null);setCodeError('');}
  async function showCode(c:Coupon){
    const attempt=++codeGeneration.current;
    setCoupon(c);setCode('');setQR('');setCodeError('');
    dialog.current?.showModal();
    try{
      const result=await api<{code:string}>('/wallet/coupons/'+c.id+'/code');
      if(attempt!==codeGeneration.current)return;
      setCode(result.code);
      const rendered=await toDataURL(result.code,{width:320,margin:4,errorCorrectionLevel:'M'});
      if(attempt===codeGeneration.current)setQR(rendered);
    }catch(e){if(attempt===codeGeneration.current)setCodeError(message(e));}
  }
  function mutate(event:FormEvent,kind:'topup'|'issue'){
    event.preventDefault();if(inFlight.current||loading||!data||pending||recovery.blocked)return;
    const paise=toPaise(kind==='topup'?topup:value);
    if(paise===null)return;
    const operation:Pending={kind,requestId:crypto.randomUUID(),amountPaise:paise,...(kind==='issue'?{vendorId:merchant}:{})};
    // Persist before sending. An unavailable store must not silently lose the recovery key.
    try{sessionStorage.setItem(slot,JSON.stringify(operation));}catch{setRecovery({operation:null,blocked:true});return;}
    setRecovery({operation,blocked:false});void submit(operation);
  }
  function clearPending(operation:Pending){
    try{
      // A request may finish after navigating away and back. Never erase a newer operation.
      const current=recover(slot);
      if(current.blocked){setRecovery(current);return;}
      if(current.operation?.requestId===operation.requestId)sessionStorage.removeItem(slot);
      setRecovery(recover(slot));
    }
    catch{setRecovery({operation:null,blocked:true});}
  }
  async function submit(operation:Pending){
    if(inFlight.current)return;
    inFlight.current=true;
    setBusy(true);setError('');setNotice('');
    const body={amountPaise:operation.amountPaise,requestId:operation.requestId,...(operation.kind==='issue'?{vendorId:operation.vendorId}:{})};
    try{
      if(operation.kind==='topup'){
        const result=await api<{replayed:boolean}>('/wallet/topup',body);
        if(typeof result.replayed!=='boolean')throw new Error('Missing wallet receipt.');
        setNotice(result.replayed?'Already recorded earlier. No new debit or credit.':'Mock funds added.');
      }else{
        const result=await api<{couponId:string;replayed:boolean}>('/wallet/coupons',body);
        if(!result.couponId||typeof result.replayed!=='boolean')throw new Error('Missing coupon receipt.');
        setNotice(result.replayed?'Already recorded earlier. No new debit or credit.':'Coupon issued. Open it below to display the QR.');setValue('50');
      }
      clearPending(operation);await refresh();
    }catch(e){
      // These errors occur only after the server has checked for an existing matching operation.
      const rejected=e instanceof RequestError&&['FEST_CLOSED','BALANCE_LIMIT','INSUFFICIENT_FUNDS','VENDOR_NOT_FOUND'].includes(e.code??'');
      if(rejected)clearPending(operation);
      setError(message(e)+(rejected?'':' Check history and retry the saved operation to recover the same result.'));
      await refresh();
    }finally{inFlight.current=false;setBusy(false);}
  }
  const topupPaise=toPaise(topup),issuePaise=toPaise(value);
  const activeCoupons=data?.coupons.filter(c=>c.status==='active')??[];
  const pastCoupons=data?.coupons.filter(c=>c.status!=='active')??[];
  return <>
    <PageHeader eyebrow="MOCK WALLET" title="Wallet & coupons" description="Mock funds · valid at demo fest merchants" actions={<button className="secondary" disabled={loading||busy} onClick={()=>{setError('');void refresh();}}>Refresh</button>}/>
    {error&&<p role="alert" className="error">{error}</p>}
    {notice&&<p role="status" className="booking-notice">{notice}</p>}
    {recovery.blocked&&<p role="alert" className="error">Saved wallet recovery is unavailable. New wallet operations are disabled. Check history and use an isolated browser session only after reconciling any previous operation.</p>}
    {pending&&<section className="panel wallet-section pending-banner"><h2>Pending wallet operation</h2><p>{pending.kind==='topup'?'Mock top-up':'Coupon issuance'} · {rupees(pending.amountPaise)}{pending.vendorId&&data?.vendors.find(v=>v.id===pending.vendorId)?' · '+data.vendors.find(v=>v.id===pending.vendorId)?.name:''}</p><p role="status">{busy?'Waiting for the server.':'Outcome not confirmed. Retry the saved operation before starting another.'}</p><button className="primary" disabled={busy||loading} onClick={()=>void submit(pending)}>Retry saved operation</button></section>}
    {!data?<p role="status">{loading?'Loading wallet…':'Wallet unavailable. Refresh to retry.'}</p>:
      <div className="wallet-grid">
        <div className="wallet-stack">
          <section className="panel wallet-balance"><span>Available balance</span><strong className="text-money">{rupees(data.balancePaise)}</strong><small>Demo money only · {activeCoupons.length} active coupon{activeCoupons.length===1?'':'s'}</small></section>
          <section className="panel wallet-section"><h2>Active coupons</h2>
            {!activeCoupons.length?<EmptyState mascot="kulhad" title="No active coupons" description="Issue a single-use coupon for any fest stall to generate its QR code."/>:
              <div className="ticket-stack">{activeCoupons.map(c=><TicketStub key={c.id} className="coupon-ticket" rail={<button className="secondary coupon-rail-btn" onClick={()=>void showCode(c)}>View QR</button>}>
                <div className="coupon-ticket-head"><strong className="text-money coupon-ticket-amount">{rupees(c.amount_paise)}</strong><StatusBadge tone="approved">Active</StatusBadge></div>
                <p className="coupon-ticket-merchant">{c.vendor_name}</p>
                <small className="muted">Valid until {showInstant(c.expires_at)} IST</small>
              </TicketStub>)}</div>}
          </section>
          <section className="panel wallet-section"><h2>Wallet activity</h2>{!data.entries.length?<EmptyState mascot="patang" title="No activity yet" description="Top-ups and issued coupons will appear here in chronological order."/>:
            data.entries.map(e=><article className="coupon-row" key={e.id}><div><strong>{e.kind==='topup'?'Mock top-up':e.kind==='event_pass'?'Event / show pass':'Coupon issued'}</strong><small>{showInstant(e.created_at)} IST</small></div><div className="wallet-amount"><strong className={e.kind==='topup'?'amount-credit text-money':'amount-debit text-money'}>{e.kind==='topup'?'+':'−'}{rupees(e.amount_paise)}</strong><small>Balance {rupees(e.balance_after_paise)}</small></div></article>)}
          </section>
        </div>
        <div className="wallet-stack">
          <form className="panel wallet-section" onSubmit={e=>mutate(e,'topup')}><h2>Mock top-up</h2>
            <div className="preset-row" role="group" aria-label="Quick top-up amounts">{['100','250','500','1000'].map(amt=><button key={amt} type="button" className="secondary preset-chip" aria-pressed={topup===amt} disabled={busy||loading||Boolean(pending)||recovery.blocked} onClick={()=>setTopup(amt)}>₹{amt}</button>)}</div>
            <label>Top-up amount (₹)<input inputMode="decimal" value={topup} onChange={e=>setTopup(e.target.value)} required/></label><button className="primary" disabled={busy||loading||Boolean(pending)||recovery.blocked||topupPaise===null}>Add mock funds</button></form>
          <form className="panel wallet-section" onSubmit={e=>void mutate(e,'issue')}><h2>Issue a coupon</h2><label htmlFor="coupon-merchant">Merchant</label><select id="coupon-merchant" value={merchant} onChange={e=>setMerchant(e.target.value)}>{data.vendors.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select><label>Coupon amount (₹)<input inputMode="decimal" value={value} onChange={e=>setValue(e.target.value)} required/></label>
            <button className="primary" disabled={busy||loading||Boolean(pending)||recovery.blocked||!merchant||issuePaise===null||issuePaise>data.balancePaise}>Issue coupon</button><p className="fine">One use at the selected merchant. Value expires at fest end. Automatic refunds are unavailable in this demo.</p></form>
          <section className="panel wallet-section"><h2>Past coupons</h2>{!pastCoupons.length&&<p className="muted">No redeemed or expired coupons.</p>}{pastCoupons.map(c=><article key={c.id} className="coupon-row"><div><strong className="text-money">{rupees(c.amount_paise)} · {c.vendor_name}</strong><small>{showInstant(c.created_at)} IST</small></div><StatusBadge tone={c.status==='redeemed'?'used':'expired'}>{c.status==='redeemed'?'Redeemed':'Expired'}</StatusBadge></article>)}</section>
        </div>
      </div>}
    <dialog ref={dialog} className="coupon-dialog" aria-label="Coupon QR" onClose={clearCode}>
      {coupon&&<><h2>{coupon.vendor_name}</h2><strong className="coupon-value">{rupees(coupon.amount_paise)}</strong><p>Single use · valid until {showInstant(coupon.expires_at)} IST</p></>}
      {qr?<img className="coupon-qr" src={qr} alt="Scannable coupon QR"/>:!codeError&&<p role="status">Loading coupon code…</p>}
      {code&&<label>Manual coupon code<input aria-label="Manual coupon code" value={code} readOnly onFocus={e=>e.target.select()}/></label>}
      {codeError&&<p role="alert" className="error">{codeError}</p>}
      <button className="secondary" type="button" onClick={()=>{dialog.current?.close();void refresh();}}>Close coupon</button>
    </dialog>
  </>;
}

type Verified={couponId:string;amountPaise:number;merchant:string;expiresAt:string};
type Receipt={couponId:string;amountPaise:number;redeemedAt:string};
export function VendorCoupons(){
  const [code,setCode]=useState(''),[verified,setVerified]=useState<Verified|null>(null),[receipt,setReceipt]=useState<Receipt|null>(null);
  const [error,setError]=useState(''),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false);
  const verifiedCode=useRef(''),id=useRef('');
  const inFlight=useRef(false);
  function edit(value:string){if(inFlight.current)return;setCode(value);setVerified(null);setReceipt(null);setError('');setUncertain(false);verifiedCode.current='';id.current='';}
  async function verify(value:string){
    if(inFlight.current)return;
    inFlight.current=true;setBusy(true);setError('');setVerified(null);setReceipt(null);setUncertain(false);setCode(value);
    try{
      const result=await api<Verified>('/vendor/coupons/verify',{code:value.trim()});
      verifiedCode.current=value.trim();id.current=crypto.randomUUID();setVerified(result);
    }catch(e){setError(message(e));}
    finally{inFlight.current=false;setBusy(false);}
  }
  async function redeem(){
    if(!verified||inFlight.current||verifiedCode.current!==code.trim())return;
    inFlight.current=true;setBusy(true);setError('');
    try{
      const result=await api<{receipt:Receipt}>('/vendor/coupons/redeem',{code:verifiedCode.current,requestId:id.current});
      setReceipt(result.receipt);setVerified(null);setCode('');verifiedCode.current='';id.current='';setUncertain(false);
    }catch(e){
      setError(message(e));
      if(definitive(e)){setVerified(null);setUncertain(false);}else{setUncertain(true);}
    }finally{inFlight.current=false;setBusy(false);}
  }
  return <>
    <PageHeader eyebrow="VENDOR SCANNER" title="Verify coupon" description="Verify the merchant and value before confirming redemption."/>
    <div className="wallet-grid">
      <section className="panel wallet-section"><QRScanner disabled={busy||Boolean(verified)} onCode={value=>void verify(value)}/>
        <form className="wallet-section" onSubmit={e=>{e.preventDefault();void verify(code);}}>
          <label>Manual coupon code<input autoComplete="off" spellCheck={false} disabled={busy||uncertain} value={code} onChange={e=>edit(e.target.value)} placeholder="POC1:…" maxLength={80}/></label>
          <button className="secondary" disabled={busy||uncertain||!code}>Verify code</button>
        </form>
        {error&&<p className="error" role="alert">{error}</p>}
      </section>
      <section className="panel wallet-section">
        <h2>{receipt?'Redemption complete':verified?'Review coupon':'Verification result'}</h2>
        {receipt?<><strong className="coupon-value text-money">{rupees(receipt.amountPaise)}</strong><p role="status" className="booking-notice">Coupon redeemed once. {showInstant(receipt.redeemedAt)} IST.</p><button className="primary" onClick={()=>edit('')}>Scan another</button></>:verified?<><strong className="coupon-value text-money">{rupees(verified.amountPaise)}</strong><p>{verified.merchant}</p><p>Valid until {showInstant(verified.expiresAt)} IST</p>
          {uncertain&&<p role="status">Redemption outcome unknown. Retry confirmation with the same operation; check history before handing over goods.</p>}
          <button className="primary" disabled={busy} onClick={()=>void redeem()}>{uncertain?'Retry redemption':'Confirm redemption'}</button>
          <button className="secondary" disabled={busy} onClick={()=>edit('')}>{uncertain?'Clear and check history':'Cancel'}</button></>:<EmptyState mascot="patang" title="Ready to scan" description="Enter or scan a coupon to check its status. A blocked code cannot be confirmed."/>}
      </section>
    </div>
  </>;
}
export function VendorHistory(){
  const [data,setData]=useState<{totalPaise:string;count:string;items:{coupon_id:string;amount_paise:number;redeemed_at:string}[]}|null>(null);
  const [error,setError]=useState(''),[loading,setLoading]=useState(true);
  async function refresh(){setLoading(true);setError('');try{setData(await api('/vendor/redemptions'));}catch(e){setData(null);setError(message(e));}finally{setLoading(false);}}
  useEffect(()=>{void refresh();},[]);
  return <><PageHeader eyebrow="STALL SALES" title="Redemption history" actions={<button className="secondary" disabled={loading} onClick={()=>void refresh()}>Refresh</button>}/>
    {error&&<p className="error" role="alert">{error}</p>}{data?<><section className="panel wallet-balance"><span>Redeemed at your stall</span><strong className="text-money">{rupees(data.totalPaise)}</strong><small>{data.count} successful redemptions · mock value</small></section><section className="panel wallet-section"><h2>Recent redemptions</h2>{data.items.length?data.items.map(r=><article key={r.coupon_id} className="coupon-row"><strong className="text-money">{rupees(r.amount_paise)}</strong><span>{showInstant(r.redeemed_at)} IST</span></article>):<EmptyState mascot="kulhad" title="No redemptions yet" description="Confirmed coupon redemptions at your stall will appear here."/>}</section></>:<p role="status">{loading?'Loading history…':'History unavailable.'}</p>}
  </>;
}

