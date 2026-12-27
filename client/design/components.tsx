import { useEffect, useRef, type ReactNode } from 'react';

export function Detail({active,children}:{active:boolean;children:ReactNode}){
  const section=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(active && section.current){
      section.current.focus({preventScroll:true});
      section.current.scrollIntoView({block:'nearest'});
    }
  },[active]);
  return <div ref={section} tabIndex={-1} className="p-detail">{children}</div>;
}

export type Screen = 'schedule' | 'wallet' | 'venues' | 'vendor' | 'guest' | 'admin' | 'gate' | 'approvals' | 'pass' | 'history';
export type ViewState = 'ready' | 'loading' | 'empty' | 'offline' | 'denied' | 'error';
export function Brand(){return <div className="p-brand"><span className="p-mark" aria-hidden="true">A</span><span>ATLAS</span></div>}
export function PageHead({title,description,actions}:{title:string;description?:string;actions?:ReactNode}){
  return <div className="p-page-head"><div><h1>{title}</h1>{description&&<p>{description}</p>}</div>{actions&&<div className="p-actions">{actions}</div>}</div>;
}
export function Panel({title,detail,children,extra}:{title:string;detail?:string;children:ReactNode;extra?:ReactNode}){
  return <section className="p-panel"><header className="p-panel-head"><div><h2>{title}</h2>{detail&&<p>{detail}</p>}</div>{extra}</header>{children}</section>;
}
export function Status({kind='neutral',children}:{kind?:'neutral'|'success'|'warning'|'danger';children:ReactNode}){
  return <span className={'p-status p-status-'+kind}>{children}</span>;
}
export function Notice({kind='neutral',children}:{kind?:'neutral'|'success'|'warning'|'danger';children:ReactNode}){
  return <div role={kind==='danger'?'alert':'status'} className={'p-notice p-notice-'+kind}>{children}</div>;
}
export function Button({children,onClick,secondary=false,disabled=false}:{children:ReactNode;onClick?:()=>void;secondary?:boolean;disabled?:boolean}){
  return <button type="button" className={secondary?'p-btn p-btn-secondary':'p-btn p-btn-primary'} onClick={onClick} disabled={disabled}>{children}</button>;
}
export function Currency({amount}:{amount:number}){return <span className="p-num">{new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(amount/100)}</span>}
export function CodePlaceholder({label}:{label:string}){
  return <div className="p-code-placeholder" aria-label={label+': not scannable'} role="img"><span className="p-code-center">{label}<small>Not a scannable code</small></span></div>;
}
export function NonReady({status,retry}:{status:Exclude<ViewState,'ready'>;retry:()=>void}){
  if(status==='loading')return <div className="p-stack" role="status" aria-busy="true"><h1>Loading workspace…</h1><div className="p-skeleton p-skeleton-wide"/><div className="p-skeleton p-skeleton-tall"/><div className="p-skeleton p-skeleton-wide"/></div>;
  const copy={empty:['Nothing to show yet','When data is available, it will appear here.'],offline:['You are offline','No approval, coupon redemption or pass check-in can be authorized without the server.'],denied:['Access denied','This action is outside your assigned role or resource scope.'],error:['Unable to load workspace','Try again. Previously displayed information must not be treated as a new confirmation.']}[status];
  return <div className="p-state" role={status==='error'||status==='denied'?'alert':'status'}><div className="p-empty-symbol">{status==='empty'?'—':'!'}</div><h1>{copy[0]}</h1><p>{copy[1]}</p><Button secondary onClick={retry}>{status==='empty'||status==='denied'?'Return to example':'Retry example'}</Button></div>;
}

