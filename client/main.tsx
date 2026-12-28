import React, { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { api, message, RequestError, type Fest } from './api';
import { Appearance, ThemeToggleButton } from './AppearanceSettings';
import { ATLAS_FULL_FORM, Brand } from './Brand';
import { PatangMascot } from './Mascot';
import { PageHeader, StatusBadge } from './ui';
import {
  ArrowRightIcon,
  CalendarIcon,
  ChartIcon,
  EyeIcon,
  EyeOffIcon,
  GoogleIcon,
  GuestIcon,
  HistoryIcon,
  HomeIcon,
  InboxIcon,
  ReceiptIcon,
  ScanIcon,
  ShieldCheckIcon,
  StoreIcon,
  TicketIcon,
  UserIcon,
  UsersIcon,
  WalletIcon,
} from './icons';
import { applyMode, applyTheme, readMode, readTheme } from './appearance';
import { BookingCalendar, BookingRequests } from './Bookings';
import { Wallet, VendorCoupons, VendorHistory } from './Wallet';
import { AttendeePass, GuestInvitation, GuestAdmin, GateCheckin, GateHistory, Dashboard } from './Attendance';
import { EventsCatalog, ShowGateCheckin } from './Events';
import { Landing } from './Landing';

type Role = 'attendee' | 'outsider' | 'organiser' | 'vendor' | 'gate' | 'admin';
type User = { id: string; displayName: string; email: string; role: Role; festId: string; clubId: string | null; vendorId: string | null };
type Person = { id: string; displayName: string; role: Role };
type Page = 'home' | 'people' | 'venues' | 'requests' | 'wallet' | 'events' | 'scan' | 'sales' | 'pass' | 'guests' | 'gate' | 'proshow' | 'comedy' | 'attendance' | 'dashboard';
type NavigationItem = { page: Page; label: string; shortLabel?: string; icon: () => ReactNode };

const roles: Record<Role, { name: string; description: string; icon: () => ReactNode }> = {
  attendee: { name: 'Student', description: 'Free fest event registrations, mock wallet, and show passes.', icon: () => <UserIcon /> },
  outsider: { name: 'Attendee (Outsider)', description: 'Paid event & show passes with direct QR entry and mock wallet.', icon: () => <TicketIcon /> },
  organiser: { name: 'Club organiser', description: "Coordinate your club's events and spaces.", icon: () => <CalendarIcon /> },
  vendor: { name: 'Vendor', description: 'Manage the stall assigned to your account.', icon: () => <StoreIcon /> },
  gate: { name: 'Gate staff', description: 'Manage main gate, proshow, and comedy entry verification.', icon: () => <ShieldCheckIcon /> },
  admin: { name: 'Fest administrator', description: "Manage the fest's operational workflows.", icon: () => <ChartIcon /> },
};

const overview: NavigationItem = { page: 'home', label: 'Overview', shortLabel: 'Home', icon: () => <HomeIcon /> };
// This describes the visible navigation only. The server still authorizes every action.
const roleNavigation: Record<Role, NavigationItem[]> = {
  attendee: [
    overview,
    { page: 'events', label: 'Events & shows', shortLabel: 'Events', icon: () => <TicketIcon /> },
    { page: 'wallet', label: 'Wallet', shortLabel: 'Wallet', icon: () => <WalletIcon /> },
    { page: 'pass', label: 'My entry pass', shortLabel: 'Pass', icon: () => <ShieldCheckIcon /> },
  ],
  outsider: [
    overview,
    { page: 'events', label: 'Events & shows', shortLabel: 'Events', icon: () => <TicketIcon /> },
    { page: 'wallet', label: 'Wallet', shortLabel: 'Wallet', icon: () => <WalletIcon /> },
    { page: 'pass', label: 'My entry pass', shortLabel: 'Pass', icon: () => <ShieldCheckIcon /> },
  ],
  organiser: [
    overview,
    { page: 'venues', label: 'Venue calendar', shortLabel: 'Venues', icon: () => <CalendarIcon /> },
    { page: 'requests', label: 'My requests', shortLabel: 'Requests', icon: () => <InboxIcon /> },
  ],
  vendor: [
    overview,
    { page: 'scan', label: 'Verify coupon', shortLabel: 'Scan', icon: () => <ScanIcon /> },
    { page: 'sales', label: 'Redemption history', shortLabel: 'Sales', icon: () => <ReceiptIcon /> },
  ],
  gate: [
    overview,
    { page: 'gate', label: 'Verify entry pass', shortLabel: 'Main', icon: () => <ScanIcon /> },
    { page: 'proshow', label: 'Proshow entry', shortLabel: 'Proshow', icon: () => <TicketIcon /> },
    { page: 'comedy', label: 'Comedy entry', shortLabel: 'Comedy', icon: () => <TicketIcon /> },
    { page: 'attendance', label: 'Attendance history', shortLabel: 'History', icon: () => <HistoryIcon /> },
  ],
  admin: [
    overview,
    { page: 'venues', label: 'Venue calendar', shortLabel: 'Venues', icon: () => <CalendarIcon /> },
    { page: 'requests', label: 'Approvals', shortLabel: 'Approvals', icon: () => <InboxIcon /> },
    { page: 'guests', label: 'Guests & logistics', shortLabel: 'Guests', icon: () => <GuestIcon /> },
    { page: 'dashboard', label: 'Fest overview', shortLabel: 'Metrics', icon: () => <ChartIcon /> },
    { page: 'people', label: 'Demo accounts', shortLabel: 'Accounts', icon: () => <UsersIcon /> },
  ],
};
const defaultPage: Record<Role, Page> = { attendee: 'wallet', outsider: 'events', organiser: 'venues', vendor: 'scan', gate: 'gate', admin: 'requests' };
const festTime = (value: string) => new Intl.DateTimeFormat('en-IN', {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Kolkata',
}).format(new Date(value));

const demoDesks: { role: Role; label: string; subtitle: string }[] = [
  { role: 'attendee', label: 'Student', subtitle: 'Wallet, coupons & entry pass' },
  { role: 'organiser', label: 'Club', subtitle: 'Venue calendar & requests' },
  { role: 'vendor', label: 'Vendor', subtitle: 'Coupon scan & stall sales' },
  { role: 'gate', label: 'Gate', subtitle: 'Entry pass check-in' },
  { role: 'admin', label: 'Admin', subtitle: 'Approvals, guests & overview' },
];

function SignIn({
  onSignedIn,
  onBackHome,
  initialRegister = false,
  initialAccountType = 'student',
}: {
  onSignedIn: () => Promise<void>;
  onBackHome: () => void;
  initialRegister?: boolean;
  initialAccountType?: 'student' | 'outsider';
}) {
  const [register, setRegister] = useState(initialRegister);
  const [accountType, setAccountType] = useState<'student' | 'outsider'>(initialAccountType);
  const [google, setGoogle] = useState(false);
  const [googleNotice, setGoogleNotice] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(new URLSearchParams(location.search).get('auth') === 'google-failed' ? 'Google sign-in could not be completed.' : '');
  useEffect(() => { void api<{ googleEnabled: boolean }>('/auth/options').then(v => setGoogle(v.googleEnabled)).catch(() => undefined); }, []);
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      await api(register ? '/auth/register' : '/auth/login', register ? { email, password, displayName: name, accountType } : { email, password });
      await onSignedIn();
    } catch (err) { setError(message(err)); }
    finally { setBusy(false); }
  }
const workspaceSummaries: { role: Role; title: string; subtitle: string }[] = [
  { role: 'attendee', title: 'Student workspace', subtitle: 'Free fest events, mock wallet, and show passes.' },
  { role: 'outsider', title: 'Attendee workspace', subtitle: 'Buy paid event & show passes with direct QR entry.' },
  { role: 'organiser', title: 'Club workspace', subtitle: 'Check venue slots and submit booking requests.' },
  { role: 'vendor', title: 'Vendor workspace', subtitle: 'Scan coupons, confirm redemption and track sales.' },
  { role: 'gate', title: 'Gate workspace', subtitle: 'Verify main gate, proshow, and comedy QR passes.' },
  { role: 'admin', title: 'Admin workspace', subtitle: 'Approve requests, manage guests and fest controls.' },
];

  return <div className="sign-in-page">
    <header className="sign-in-topbar">
      <Brand/>
      <div className="account-actions">
        <button type="button" className="secondary home-back-btn" onClick={onBackHome}>← Home</button>
        <ThemeToggleButton/>
        <Appearance/>
      </div>
    </header>
    <main className="sign-in">
      <section className="intro">
        <div className="intro-message">
          <p className="eyebrow">WELCOME BACK</p>
          <h1>One account, one desk.</h1>
          <p className="intro-full-form">{ATLAS_FULL_FORM}</p>
          <p>ATLAS shows each person the workspace their account belongs to: students register free for events, outsiders buy passes with direct QR entry, clubs book venues, vendors scan coupons, gates check passes, and admins run the fest.</p>
          <ul className="workspace-summary-list" aria-label="Workspaces">
            {workspaceSummaries.map(ws => (
              <li key={ws.role} className="workspace-summary-item">
                <span className="workspace-summary-icon">{roles[ws.role].icon()}</span>
                <span className="workspace-summary-copy">
                  <strong>{ws.title}</strong>
                  <small>{ws.subtitle}</small>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <section className="form-area"><div className="form-card signin-card">
        <PatangMascot className="signin-mascot" size={96}/>
        <h2>{register ? 'Create a student account' : 'Sign in'}</h2>
        <p className="muted">{register ? 'Use a fictional name and @example.test email to unlock your attendee workspace.' : 'Students, clubs, vendors and the fest team sign in here.'}</p>
        <form onSubmit={submit}>
          {register && <>
          <div className="booking-days" role="group" aria-label="Account type">
            <button type="button" className="secondary" aria-pressed={accountType === 'student'} onClick={() => setAccountType('student')}>Student (free events)</button>
            <button type="button" className="secondary" aria-pressed={accountType === 'outsider'} onClick={() => setAccountType('outsider')}>Outsider / Visitor (paid passes)</button>
          </div>
          <label>Display name<input required maxLength={80} value={name} onChange={e => setName(e.target.value)} autoComplete="nickname" placeholder="Demo alias"/></label>
        </>}
          <label>Demo email<input type="email" required value={email} onChange={e => setEmail(e.target.value)} autoComplete="username" placeholder="attendee@example.test"/></label>
          <label>Password
            <span className="password-field">
              <input type={showPassword ? 'text' : 'password'} required minLength={12} maxLength={128} value={password} onChange={e => setPassword(e.target.value)} autoComplete={register ? 'new-password' : 'current-password'} placeholder="Your password"/>
              <button type="button" className="password-toggle" onClick={() => setShowPassword(v => !v)} aria-label={showPassword ? 'Hide password' : 'Show password'}>
                {showPassword ? <EyeOffIcon width={18} height={18}/> : <EyeIcon width={18} height={18}/>}
              </button>
            </span>
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary signin-submit" disabled={busy}>
            <span>{busy ? 'Please wait.' : register ? 'Create account' : 'Sign in'}</span>
            {!busy && <ArrowRightIcon width={18} height={18}/>}
          </button>
        </form>
        {!register && <>
          <div className="signin-divider" aria-hidden="true"><span>OR</span></div>
          {google ? (
            <a className="secondary google-btn" href="/api/auth/google/start">
              <GoogleIcon/>
              <span>Sign in with Google</span>
            </a>
          ) : (
            <button
              type="button"
              className="secondary google-btn"
              onClick={() => setGoogleNotice('Google OAuth backend is ready. Add GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_TEST_SUBJECT, and GOOGLE_REDIRECT_URI to .env to enable live Google sign-in.')}
            >
              <GoogleIcon/>
              <span>Sign in with Google</span>
            </button>
          )}
          {googleNotice && <p className="google-notice" role="status">{googleNotice}</p>}
        </>}
        <p className="signin-switch">
          {register ? 'Already have an account? ' : 'New to ATLAS? '}
          <button className="link-button inline-link" type="button" onClick={() => { setRegister(!register); setError(''); setPassword(''); }}>{register ? 'Back to sign in' : 'Create a demo attendee account'}</button>
        </p>
        {!register && <section className="demo-accounts" aria-label="Demo accounts">
          <div className="demo-accounts-head">
            <span className="demo-eyebrow">DEMO ACCOUNTS</span>
            <span className="demo-pill">Demo only</span>
          </div>
          <p className="demo-accounts-note">Select a desk to fill synthetic credentials, then press Sign in.</p>
          <div className="demo-desk-list">
            {demoDesks.map(desk => (
              <button
                key={desk.role}
                type="button"
                className="demo-desk-row"
                data-selected={email === desk.role + '@example.test'}
                onClick={() => { setEmail(desk.role + '@example.test'); setPassword('PearlDemo!2026'); setError(''); }}
              >
                <span className="demo-desk-icon">{roles[desk.role].icon()}</span>
                <span className="demo-desk-copy">
                  <strong>{desk.label}</strong>
                  <small>{desk.subtitle}</small>
                </span>
                <span className="demo-desk-action">Fill</span>
              </button>
            ))}
          </div>
        </section>}
      </div></section>
    </main>
  </div>;
}

function Workspace({ user, onSignOut }: { user: User; onSignOut: () => Promise<void> }) {
  const [fest, setFest] = useState<Fest | null>(null);
  const [scope, setScope] = useState('');
  const [workspaceError, setWorkspaceError] = useState('');
  const [workspaceRetry, setWorkspaceRetry] = useState(0);
  const [people, setPeople] = useState<Person[] | null>(null);
  const [error, setError] = useState('');
  const [page, setPage] = useState<Page>(defaultPage[user.role]);
  const [busy, setBusy] = useState(false);
  const navigation = roleNavigation[user.role];
  const activeItem = navigation.find(item => item.page === page) ?? navigation[0]!;
  useEffect(() => {
    let cancelled = false;
    async function load() {
      setWorkspaceError('');
      try {
        const result = await api<{ fest: Fest }>('/workspace');
        if (cancelled) return;
        setFest(result.fest);
        if (user.clubId) { const v = await api<{ club: { name: string } }>('/clubs/' + user.clubId); if (!cancelled) setScope(v.club.name); }
        if (user.vendorId) { const v = await api<{ vendor: { name: string } }>('/vendors/' + user.vendorId); if (!cancelled) setScope(v.vendor.name); }
      } catch (err) { if (!cancelled) setWorkspaceError(message(err)); }
    }
    void load(); return () => { cancelled = true; };
  }, [user, workspaceRetry]);
  async function openPeople() {
    setPage('people'); setPeople(null); setError('');
    try { const result = await api<{ users: Person[] }>('/admin/people'); setPeople(result.users); }
    catch (err) { setError(message(err)); }
  }
  function navigate(next: Page) {
    if (next === 'people') { void openPeople(); return; }
    setPage(next); setError('');
  }
  async function signOut() {
    setBusy(true); setError('');
    try { await onSignOut(); } catch (err) { setError(message(err)); } finally { setBusy(false); }
  }
  function renderPage() {
    const festStatus = <p role="status">{workspaceError ? 'Fest information unavailable. Retry workspace.' : 'Loading fest information.'}</p>;
    switch (page) {
      case 'pass': return <AttendeePass/>;
      case 'events': return <EventsCatalog isOutsider={user.role === 'outsider'}/>;
      case 'guests': return fest ? <GuestAdmin fest={fest}/> : festStatus;
      case 'gate': return <GateCheckin entryPaused={Boolean(fest?.entry_paused_at)} festClosed={Boolean(fest?.closed_at)}/>;
      case 'proshow': return <ShowGateCheckin category="proshow"/>;
      case 'comedy': return <ShowGateCheckin category="comedy"/>;
      case 'attendance': return <GateHistory/>;
      case 'dashboard': return <Dashboard onControlsChanged={() => setWorkspaceRetry(n => n + 1)}/>;
      case 'wallet': return <Wallet key={user.id + '-' + user.festId} userId={user.id} festId={user.festId}/>;
      case 'scan': return <VendorCoupons/>;
      case 'sales': return <VendorHistory/>;
      case 'venues': return fest ? <BookingCalendar fest={fest} admin={user.role === 'admin'}/> : festStatus;
      case 'requests': return <BookingRequests admin={user.role === 'admin'}/>;
      case 'home': return <>
        <PageHeader eyebrow="WORKSPACE OVERVIEW" title={fest?.name ?? 'ATLAS'} description={roles[user.role].description}/>
        <article className="panel"><h2>Account and access</h2><dl>
          <div><dt>Role</dt><dd>{roles[user.role].name}</dd></div>
          <div><dt>Demo identity</dt><dd>{user.email}</dd></div>
          {scope && <div><dt>Assignment</dt><dd>{scope}</dd></div>}
          {fest && <><div><dt>Fest opens (IST)</dt><dd>{festTime(fest.starts_at)}</dd></div><div><dt>Fest closes (IST)</dt><dd>{festTime(fest.ends_at)}</dd></div></>}
        </dl>{!fest && !workspaceError && <p role="status">Loading fest information.</p>}</article>
      </>;
      case 'people': return <>
        <PageHeader eyebrow="DIRECTORY" title="Demo accounts" description="Read-only directory of synthetic accounts in this fest."/>
        {people ? <div className="panel table-wrap"><table><thead><tr><th>Name</th><th>Role</th></tr></thead><tbody>{people.map(p => <tr key={p.id}><td>{p.displayName}</td><td>{roles[p.role].name}</td></tr>)}</tbody></table>{!people.length && <p>No accounts found.</p>}</div> : !error && <p role="status">Loading accounts.</p>}
      </>;
    }
  }
  const festStateTone = fest?.closed_at ? 'rejected' : fest?.entry_paused_at ? 'pending' : 'approved';
  const festStateLabel = fest?.closed_at ? 'Closed' : fest?.entry_paused_at ? 'Entry paused' : 'Live';
  return <div className="workspace" data-compact-nav={navigation.length <= 6}>
    <aside className="sidebar">
      <div className="sidebar-brand"><Brand/></div>
      <div className="sidebar-role">
        <span className="sidebar-role-icon">{roles[user.role].icon()}</span>
        <div className="sidebar-role-copy">
          <small>Workspace</small>
          <strong>{roles[user.role].name}</strong>
        </div>
      </div>
      <nav aria-label="Workspace">
        {navigation.map(item => (
          <button
            key={item.page}
            aria-current={page === item.page ? 'page' : undefined}
            className={page === item.page ? 'selected' : ''}
            onClick={() => navigate(item.page)}
          >
            <span className="nav-icon">{item.icon()}</span>
            <span className="nav-label">{item.label}</span>
          </button>
        ))}
      </nav>
      <div className="sidebar-footer">
        <div className="sidebar-fest-card">
          <span className="sidebar-fest-name">{fest?.name ?? 'Fest workspace'}</span>
          {fest && <StatusBadge tone={festStateTone}>{festStateLabel}</StatusBadge>}
        </div>
      </div>
    </aside>
    <div className="main-area">
      <header className="workspace-header">
        <div className="topbar-brand-mobile"><Brand/></div>
        <div className="workspace-context">
          <strong>{activeItem.label}</strong>
          <small>{fest?.name ?? 'Fest workspace'}</small>
        </div>
        <div className="account"><strong>{user.displayName}</strong><small>{roles[user.role].name}</small></div>
        <div className="account-actions"><ThemeToggleButton/><Appearance/><button className="secondary" onClick={() => void signOut()} disabled={busy}>Sign out</button></div>
      </header>
      <main id="main" className="content">
        {fest?.closed_at && <p className="error" role="status">The fest window is closed by the administrator. Wallet top-ups, new coupons, and new passes are paused.</p>}
        {!fest?.closed_at && fest?.entry_paused_at && <p className="error" role="status">Attendee gate entry is currently paused by the administrator due to crowd control.</p>}
        {workspaceError && <div className="error" role="alert"><p>{workspaceError}</p><button className="secondary" onClick={() => setWorkspaceRetry(n => n + 1)}>Retry workspace</button></div>}
        {error && <p className="error" role="alert">{error}</p>}
        {renderPage()}
      </main>
    </div>
    <nav className="bottom-tabs" aria-label={roles[user.role].name + ' workspace tabs'}>
      {navigation.map(item => (
        <button
          key={item.page}
          type="button"
          aria-current={page === item.page ? 'page' : undefined}
          className={page === item.page ? 'selected' : ''}
          onClick={() => navigate(item.page)}
        >
          <span className="nav-icon">{item.icon()}</span>
          <span className="bottom-tab-label">{item.shortLabel ?? item.label}</span>
        </button>
      ))}
    </nav>
  </div>;
}

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [authView, setAuthView] = useState<'landing' | 'signin'>(() =>
    new URLSearchParams(location.search).get('auth') === 'google-failed' ? 'signin' : 'landing',
  );
  const [initialRegister, setInitialRegister] = useState(false);
  const [initialAccountType, setInitialAccountType] = useState<'student' | 'outsider'>('student');
  async function refresh() {
    setError('');
    try { const data = await api<{ user: User }>('/auth/me'); setUser(data.user); }
    catch (err) { if (err instanceof RequestError && err.status === 401) { setUser(null); } else { setError(message(err)); throw err; } }
    finally { setLoading(false); }
  }
  useEffect(() => { void refresh().catch(() => undefined); }, []);
  if (loading) return <main className="center"><Brand/><p role="status">Connecting to workspace.</p></main>;
  if (error && !user) return <main className="center"><Brand/><h1>Unable to connect</h1><p role="alert">{error}</p><button className="primary" onClick={() => void refresh().catch(() => undefined)}>Retry</button></main>;
  if (user) return <Workspace user={user} onSignOut={async () => { await api('/auth/logout', {}); setUser(null); setAuthView('landing'); }}/>;
  if (authView === 'landing') {
    return <Landing onOpenSignIn={(mode = 'signin', acct = 'student') => {
      setInitialRegister(mode === 'register');
      setInitialAccountType(acct);
      setAuthView('signin');
    }}/>;
  }
  return <SignIn
    onSignedIn={refresh}
    onBackHome={() => setAuthView('landing')}
    initialRegister={initialRegister}
    initialAccountType={initialAccountType}
  />;
}
applyTheme(readTheme());
applyMode(readMode());
if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (readMode() === 'system') applyMode('system');
  });
}
const invitation = new URLSearchParams(location.hash.slice(1)).get('invite');
createRoot(document.getElementById('root')!).render(<React.StrictMode>{invitation !== null ? <GuestInvitation invitation={invitation}/> : <App/>}</React.StrictMode>);
