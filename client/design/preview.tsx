import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Brand, NonReady, Panel, CodePlaceholder, type Screen, type ViewState } from './components';
import { Schedule, Wallet } from './attendee';
import { Venue } from './venues';
import { Vendor, Guest, Gate } from './scanners';
import { Admin } from './admin';
import { Appearance } from '../shared/components/AppearanceSettings';
import { applyTheme, readTheme } from '../shared/lib/appearance';
import '../shared/styles/tokens.css';
import './preview.css';

const screens = [
  {id:'admin', label:'Admin overview', role:'Fest administrator', tab:'Overview'},
  {id:'approvals', label:'Approval queue', role:'Fest administrator', tab:'Approvals'},
  {id:'venues', label:'Venue booking', role:'Club organiser', tab:'Calendar'},
  {id:'schedule', label:'Fest schedule', role:'Attendee', tab:'Schedule'},
  {id:'wallet', label:'Wallet & coupons', role:'Attendee', tab:'Wallet'},
  {id:'pass', label:'Entry pass', role:'Attendee', tab:'Pass'},
  {id:'vendor', label:'Vendor scanner', role:'Vendor', tab:'Scan'},
  {id:'history', label:'Stall history', role:'Vendor', tab:'History'},
  {id:'guest', label:'Guest pass', role:'Guest', tab:'Pass'},
  {id:'gate', label:'Gate scanner', role:'Gate staff', tab:'Check-in'}
] as const;
const states: { id:ViewState; label:string }[] = [
  {id:'ready',label:'Ready example'},{id:'loading',label:'Loading'},{id:'empty',label:'Empty'},
  {id:'offline',label:'Offline'},{id:'denied',label:'Permission denied'},{id:'error',label:'Error'},
];

function Preview(){
  const [screen,setScreen]=useState<Screen>('admin');
  const [state,setState]=useState<ViewState>('ready');
  const [request,setRequest]=useState(0);
  const active=screens.find(s=>s.id===screen)!;
  function navigate(next:Screen){
    setScreen(next);
    setState('ready');
    window.scrollTo(0,0);
  }
  function renderScreen(){
    if(state!=='ready') return <NonReady status={state} retry={()=>setState('ready')}/>;
    switch(screen){
      case 'schedule': return <Schedule navigate={navigate}/>;
      case 'wallet': return <Wallet/>;
      case 'venues': return <Venue/>;
      case 'vendor': return <Vendor/>;
      case 'guest': return <Guest/>;
      case 'gate': return <Gate/>;
      case 'pass': return <Panel title="Attendee entry pass" detail="Demo attendee · Main gate · 28–30 Dec 2026">
        <CodePlaceholder label="Entry pass QR"/><span>Example fallback · DEMO-ENTRY</span>
      </Panel>;
      case 'history': return <Panel title="Redemption history" detail="Canteen Corner">
        <p>No redemptions in this preview.</p>
      </Panel>;
      default: return <Admin reviewing={screen==='approvals'} selected={request}
        review={index=>{setRequest(index);navigate('approvals');}} back={()=>navigate('admin')}/>;
    }
  }
  return <div className="p-preview">
    <header className="p-review-bar">
      <div><strong>Design review</strong> · Fictional data only</div>
      <div className="p-review-controls">
        <label>Screen<select value={screen} onChange={e=>navigate(e.target.value as Screen)}>
          {screens.map(s=><option value={s.id} key={s.id}>{s.label}</option>)}
        </select></label>
        <label>State<select value={state} onChange={e=>setState(e.target.value as ViewState)}>
          {states.map(s=><option value={s.id} key={s.id}>{s.label}</option>)}
        </select></label>
      </div>
    </header>
    <div className="p-app">
      <aside className="p-sidebar">
        <Brand/>
        <div className="p-fest"><strong>ATLAS Demo Fest</strong><small>28–30 Dec 2026 · Hyderabad</small></div>
        <nav aria-label="Role navigation">
          {screens.filter(s=>s.role===active.role).map(s=>
            <button key={s.id} type="button" aria-current={s.id===screen?'page':undefined}
              onClick={()=>navigate(s.id)}>{s.tab}</button>)}
          <Appearance/>
        </nav>
        <div className="p-sidebar-bottom"><span className="p-avatar" aria-hidden="true">D</span>
          <div><strong>Demo workspace</strong><small>{active.role}</small></div>
        </div>
      </aside>
      <div className="p-main">
        <header className="p-app-header">
          <div className="p-mobile-brand"><Brand/></div>
          <div className="p-breadcrumb">{active.role}<span>/</span><strong>{active.label}</strong></div>
          <span className="p-mobile-role">{active.role}</span>
          <span className="p-micro">ATLAS DEMO FEST · 28–30 DEC 2026 · IST</span>
        </header>
        <main className="p-content" id="main-content">{renderScreen()}</main>
      </div>
    </div>
  </div>;
}
applyTheme(readTheme());
createRoot(document.getElementById('root')!).render(<Preview/>);
