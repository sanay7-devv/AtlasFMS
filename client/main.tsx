import React, { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import './shared/styles/styles.css';
import './shared/styles/workspace-shell.css';
import { api, message, RequestError, type Fest } from './shared/lib/api';
import { Appearance, ThemeToggleButton } from './shared/components/AppearanceSettings';
import { ATLAS_FULL_FORM, Brand } from './shared/components/Brand';
import { PatangMascot } from './shared/components/Mascot';
import { PageHeader } from './shared/components/ui';
import {
  ArrowRightIcon,
  BellIcon,
  CalendarIcon,
  ChartIcon,
  ChevronDownIcon,
  CloseIcon,
  EyeIcon,
  EyeOffIcon,
  GoogleIcon,
  GuestIcon,
  HistoryIcon,
  HomeIcon,
  InboxIcon,
  ListIcon,
  LogOutIcon,
  MegaphoneIcon,
  MoreHorizontalIcon,
  ReceiptIcon,
  ScanIcon,
  SearchIcon,
  SettingsIcon,
  ShieldCheckIcon,
  StoreIcon,
  SwitchIcon,
  TicketIcon,
  UserIcon,
  UsersIcon,
  WalletIcon,
} from './shared/components/icons';
import { applyMode, applyTheme, readMode, readTheme } from './shared/lib/appearance';
import { BookingRequests } from './workspaces/club/Bookings';
import { Wallet } from './workspaces/student/Wallet';
import { AttendeePass, GuestInvitation, GuestAdmin, GateCheckin, GateHistory } from './workspaces/attendance/Attendance';
import { EventsCatalog, EventProposals, ShowGateCheckin } from './workspaces/student/Events';
import { Landing } from './workspaces/public/Landing';
import { StudentHome } from './workspaces/student/StudentHome';
import { AdminHome } from './workspaces/admin/AdminHome';
import { AdminAttendance, AdminAudit, AdminRooms, AdminSales } from './workspaces/admin/AdminPages';
import { AdminGoogleAccess } from './workspaces/admin/AdminGoogleAccess';
import { AdminTransfers } from './workspaces/admin/Transfers';
import { VendorPaymentQR, VendorPaymentsHistory } from './workspaces/vendor/VendorSoundbox';
import { stopSoundboxAudio } from './shared/lib/soundbox-audio';
import { VendorMenu } from './workspaces/vendor/VendorMenu';
import { VendorProfile } from './workspaces/vendor/VendorProfile';
import { SettingsScreen, type SettingsUser } from './workspaces/settings/Settings';
import { Timetable } from './workspaces/student/Timetable';
import { ClubHome } from './workspaces/club/ClubHome';
import { ClubRequestRoom } from './workspaces/club/ClubRequestRoom';
import { ClubFunds } from './workspaces/club/ClubFunds';
import { AdminFunds } from './workspaces/admin/AdminFunds';
import { AdminAnnouncements, AnnouncementsFeed, type AnnouncementRole } from './workspaces/announcements/Announcements';

type Role = 'attendee' | 'outsider' | 'organiser' | 'vendor' | 'gate' | 'admin';
type User = SettingsUser;
type Person = { id: string; displayName: string; role: Role };
type Page = 'home' | 'people' | 'venues' | 'book' | 'requests' | 'proposals' | 'funds' | 'wallet' | 'events' | 'announcements' | 'scan' | 'items' | 'sales' | 'profile' | 'pass' | 'guests' | 'gate' | 'proshow' | 'comedy' | 'attendance' | 'dashboard' | 'settings' | 'admin-sales' | 'admin-attendance' | 'admin-audit' | 'admin-rooms' | 'admin-transfers' | 'admin-funds' | 'admin-google';
type NavigationItem = { page: Page; label: string; shortLabel?: string; icon: () => ReactNode };
type WorkspaceAlert = { id: string; title: string; detail: string; tone: 'info' | 'warning' | 'success' | 'danger'; targetPage: string; createdAt: string };

const roles: Record<Role, { name: string; description: string; icon: () => ReactNode }> = {
  attendee: { name: 'Student', description: 'Free fest event registrations, mock wallet, and show passes.', icon: () => <UserIcon /> },
  outsider: { name: 'Attendee (Outsider)', description: 'Paid event & show passes with direct QR entry and mock wallet.', icon: () => <TicketIcon /> },
  organiser: { name: 'Club organiser', description: "Coordinate your club's events and spaces.", icon: () => <CalendarIcon /> },
  vendor: { name: 'Vendor', description: 'Manage the stall assigned to your account.', icon: () => <StoreIcon /> },
  gate: { name: 'Gate staff', description: 'Manage main gate, proshow, and comedy entry verification.', icon: () => <ShieldCheckIcon /> },
  admin: { name: 'Fest administrator', description: "Manage the fest's operational workflows.", icon: () => <ChartIcon /> },
};

// This describes the visible navigation only. The server still authorizes every action.
// Overview is intentionally placed inside Settings for every workspace.
const roleNavigation: Record<Role, NavigationItem[]> = {
  attendee: [
    { page: 'home', label: 'Home', shortLabel: 'Home', icon: () => <HomeIcon /> },
    { page: 'events', label: 'Events', shortLabel: 'Events', icon: () => <CalendarIcon /> },
    { page: 'wallet', label: 'Pay', shortLabel: 'Pay', icon: () => <WalletIcon /> },
    { page: 'pass', label: 'Passes', shortLabel: 'Passes', icon: () => <TicketIcon /> },
    { page: 'announcements', label: 'Announcements', shortLabel: 'Notices', icon: () => <MegaphoneIcon /> },
  ],
  outsider: [
    { page: 'home', label: 'Home', shortLabel: 'Home', icon: () => <HomeIcon /> },
    { page: 'events', label: 'Events', shortLabel: 'Events', icon: () => <CalendarIcon /> },
    { page: 'wallet', label: 'Pay', shortLabel: 'Pay', icon: () => <WalletIcon /> },
    { page: 'pass', label: 'Passes', shortLabel: 'Passes', icon: () => <TicketIcon /> },
    { page: 'announcements', label: 'Announcements', shortLabel: 'Notices', icon: () => <MegaphoneIcon /> },
  ],
  organiser: [
    { page: 'home', label: 'Home', shortLabel: 'Home', icon: () => <HomeIcon /> },
    { page: 'venues', label: "See what's free", shortLabel: 'Free', icon: () => <CalendarIcon /> },
    { page: 'book', label: 'Request a room', shortLabel: 'Book', icon: () => <InboxIcon /> },
    { page: 'requests', label: 'Bookings', shortLabel: 'Bookings', icon: () => <ReceiptIcon /> },
    { page: 'proposals', label: 'Events', shortLabel: 'Events', icon: () => <TicketIcon /> },
    { page: 'funds', label: 'Funds & bills', shortLabel: 'Funds', icon: () => <WalletIcon /> },
  ],
  vendor: [
    { page: 'scan', label: 'Collect & Soundbox', shortLabel: 'Collect', icon: () => <ScanIcon /> },
    { page: 'items', label: 'Menu & prices', shortLabel: 'Menu', icon: () => <ListIcon /> },
    { page: 'sales', label: 'Payment history', shortLabel: 'History', icon: () => <ReceiptIcon /> },
    { page: 'profile', label: 'Stall details', shortLabel: 'Stall', icon: () => <StoreIcon /> },
    { page: 'announcements', label: 'Announcements', shortLabel: 'Notices', icon: () => <MegaphoneIcon /> },
  ],
  gate: [
    { page: 'gate', label: 'Verify entry pass', shortLabel: 'Main', icon: () => <ScanIcon /> },
    { page: 'proshow', label: 'Proshow entry', shortLabel: 'Proshow', icon: () => <TicketIcon /> },
    { page: 'comedy', label: 'Comedy entry', shortLabel: 'Comedy', icon: () => <TicketIcon /> },
    { page: 'attendance', label: 'Attendance history', shortLabel: 'History', icon: () => <HistoryIcon /> },
    { page: 'announcements', label: 'Announcements', shortLabel: 'Notices', icon: () => <MegaphoneIcon /> },
  ],
  admin: [
    { page: 'home', label: 'Home', shortLabel: 'Home', icon: () => <HomeIcon /> },
    { page: 'venues', label: 'Venue timetable', shortLabel: 'Timetable', icon: () => <CalendarIcon /> },
    { page: 'requests', label: 'Approvals', shortLabel: 'Approvals', icon: () => <InboxIcon /> },
    { page: 'admin-funds', label: 'Funds & bills', shortLabel: 'Funds', icon: () => <WalletIcon /> },
    { page: 'proposals', label: 'Event proposals', shortLabel: 'Proposals', icon: () => <TicketIcon /> },
    { page: 'announcements', label: 'Announcements', shortLabel: 'Notices', icon: () => <MegaphoneIcon /> },
    { page: 'admin-sales', label: 'Sales', shortLabel: 'Sales', icon: () => <ReceiptIcon /> },
    { page: 'admin-transfers', label: 'Transfers', shortLabel: 'Transfers', icon: () => <SwitchIcon /> },
    { page: 'admin-attendance', label: 'Attendance', shortLabel: 'Check-ins', icon: () => <ShieldCheckIcon /> },
    { page: 'admin-rooms', label: 'Rooms & venues', shortLabel: 'Rooms', icon: () => <StoreIcon /> },
    { page: 'guests', label: 'Guests & logistics', shortLabel: 'Guests', icon: () => <GuestIcon /> },
    { page: 'admin-audit', label: 'Audit log', shortLabel: 'Audit', icon: () => <HistoryIcon /> },
    { page: 'admin-google', label: 'Google access', shortLabel: 'Google', icon: () => <GoogleIcon /> },
    { page: 'people', label: 'Demo accounts', shortLabel: 'Accounts', icon: () => <UsersIcon /> },
  ],
};
const defaultPage: Record<Role, Page> = { attendee: 'home', outsider: 'home', organiser: 'home', vendor: 'scan', gate: 'gate', admin: 'home' };

const demoDesks: { role: Role; label: string; subtitle: string }[] = [
  { role: 'attendee', label: 'Student', subtitle: 'Wallet, coupons & entry pass' },
  { role: 'organiser', label: 'Club', subtitle: 'Venue calendar & requests' },
  { role: 'vendor', label: 'Vendor', subtitle: 'QR collect, menu & stall details' },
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
  const authParam = new URLSearchParams(location.search).get('auth');
  const [error, setError] = useState(
    authParam === 'google-denied'
      ? 'This Google account is not authorised for this workspace. Use your @hyderabad.bits-pilani.ac.in account or ask an admin to allowlist your email.'
      : authParam === 'google-failed'
        ? 'Google sign-in could not be completed.'
        : '',
  );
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
  { role: 'vendor', title: 'Vendor workspace', subtitle: 'Manage your menu, stall details, payment QR and sales.' },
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
        <h2>{register ? (accountType === 'outsider' ? 'Create an outsider account' : 'Create a student account') : 'Sign in'}</h2>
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
              onClick={() => setGoogleNotice('Google OAuth backend is ready. Add GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI to .env to enable live Google sign-in.')}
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

function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AT';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

function Workspace({
  user,
  onUserUpdated,
  onSignOut,
  onSignedOutAll,
  onSwitchRole,
}: {
  user: User;
  onUserUpdated: (next: User) => void;
  onSignOut: () => Promise<void>;
  onSignedOutAll: () => void;
  onSwitchRole: (role: Role) => Promise<void>;
}) {
  const [fest, setFest] = useState<Fest | null>(null);
  const [scope, setScope] = useState('');
  const [workspaceError, setWorkspaceError] = useState('');
  const [workspaceRetry, setWorkspaceRetry] = useState(0);
  const [people, setPeople] = useState<Person[] | null>(null);
  const [error, setError] = useState('');
  const [page, setPage] = useState<Page>(defaultPage[user.role]);
  const [busy, setBusy] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [alerts, setAlerts] = useState<WorkspaceAlert[]>([]);
  const [alertsError, setAlertsError] = useState('');
  const [bellOpen, setBellOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const navigation = roleNavigation[user.role];
  const settingsItem: NavigationItem = { page: 'settings', label: 'Settings', shortLabel: 'Settings', icon: () => <SettingsIcon /> };
  const allBottomItems = [...navigation, settingsItem];
  const hasMoreTab = allBottomItems.length > 5;
  const primaryBottomItems = hasMoreTab ? allBottomItems.slice(0, 4) : allBottomItems;
  const overflowBottomItems = hasMoreTab ? allBottomItems.slice(4) : [];
  const activeInMore = overflowBottomItems.some(item => item.page === page);
  const activeItem = page === 'settings' ? settingsItem : (navigation.find(item => item.page === page) ?? navigation[0]!);

  useEffect(() => {
    if (user.role !== 'vendor' || page !== 'scan') {
      stopSoundboxAudio();
    }
  }, [user.role, page]);

  useEffect(() => {
    setPage(defaultPage[user.role]);
    setSearchQuery('');
    setBellOpen(false);
    setProfileOpen(false);
    setMobileSearchOpen(false);
    setMoreOpen(false);
  }, [user.id, user.role]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === '/' && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        setMobileSearchOpen(true);
        requestAnimationFrame(() => document.getElementById('workspace-search')?.focus());
      } else if (e.key === 'Escape') {
        setBellOpen(false);
        setProfileOpen(false);
        setMoreOpen(false);
        if (!searchQuery) setMobileSearchOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [searchQuery]);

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
    async function loadAlerts() {
      try {
        const res = await api<{ items: WorkspaceAlert[] }>('/notifications');
        if (!cancelled) { setAlerts(res.items); setAlertsError(''); }
      } catch (err) {
        if (!cancelled) { setAlerts([]); setAlertsError(message(err)); }
      }
    }
    void load();
    void loadAlerts();
    return () => { cancelled = true; };
  }, [user, workspaceRetry]);

  async function openPeople() {
    setPage('people'); setPeople(null); setError('');
    try { const result = await api<{ users: Person[] }>('/admin/people'); setPeople(result.users); }
    catch (err) { setError(message(err)); }
  }
  function navigate(next: Page) {
    setBellOpen(false);
    setProfileOpen(false);
    setMoreOpen(false);
    if (next === 'people') { void openPeople(); return; }
    setPage(next); setError('');
  }
  async function signOut() {
    stopSoundboxAudio();
    setBusy(true); setError('');
    try { await onSignOut(); } catch (err) { setError(message(err)); } finally { setBusy(false); }
  }
  async function switchRole(targetRole: Role) {
    if (busy) return;
    stopSoundboxAudio();
    setBusy(true);
    setError('');
    setProfileOpen(false);
    try {
      await onSwitchRole(targetRole);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }
  function renderPage() {
    const festStatus = <p role="status">{workspaceError ? 'Fest information unavailable. Retry workspace.' : 'Loading fest information.'}</p>;
    switch (page) {
      case 'home':
        if (user.role === 'admin') {
          return (
            <AdminHome
              displayName={user.displayName}
              festName={fest?.name ?? "ATLAS '27"}
              searchQuery={searchQuery}
              onNavigate={target => navigate(target)}
              onControlsChanged={() => setWorkspaceRetry(n => n + 1)}
            />
          );
        }
        if (user.role === 'organiser') {
          return (
            <ClubHome
              displayName={user.displayName}
              clubName={scope || user.displayName}
              onNavigate={target => navigate(target === 'events' ? 'proposals' : target)}
            />
          );
        }
        return (
          <StudentHome
            displayName={user.displayName}
            isOutsider={user.role === 'outsider'}
            festName={fest?.name ?? "ATLAS '27"}
            searchQuery={searchQuery}
            onNavigate={target => navigate(target)}
          />
        );
      case 'pass': return <AttendeePass/>;
      case 'events': return <EventsCatalog isOutsider={user.role === 'outsider'}/>;
      case 'announcements':
        if (user.role === 'admin') return <AdminAnnouncements searchQuery={searchQuery}/>;
        return (
          <AnnouncementsFeed
            role={user.role as AnnouncementRole}
            searchQuery={searchQuery}
            onNavigate={target => navigate(target)}
          />
        );
      case 'guests': return fest ? <GuestAdmin fest={fest}/> : festStatus;
      case 'gate': return <GateCheckin entryPaused={Boolean(fest?.entry_paused_at)} festClosed={Boolean(fest?.closed_at)}/>;
      case 'proshow': return <ShowGateCheckin category="proshow"/>;
      case 'comedy': return <ShowGateCheckin category="comedy"/>;
      case 'attendance': return <GateHistory/>;
      case 'dashboard':
        return (
          <AdminHome
            displayName={user.displayName}
            festName={fest?.name ?? "ATLAS '27"}
            searchQuery={searchQuery}
            onNavigate={target => navigate(target)}
            onControlsChanged={() => setWorkspaceRetry(n => n + 1)}
          />
        );
      case 'admin-sales': return <AdminSales searchQuery={searchQuery}/>;
      case 'admin-transfers': return <AdminTransfers searchQuery={searchQuery}/>;
      case 'admin-attendance': return <AdminAttendance searchQuery={searchQuery}/>;
      case 'admin-audit': return <AdminAudit searchQuery={searchQuery}/>;
      case 'admin-rooms': return <AdminRooms searchQuery={searchQuery}/>;
      case 'wallet': return <Wallet key={user.id + '-' + user.festId} userId={user.id} festId={user.festId}/>;
      case 'scan': return <VendorPaymentQR/>;
      case 'items': return <VendorMenu/>;
      case 'sales': return <VendorPaymentsHistory/>;
      case 'profile': return <VendorProfile onRenamed={name => setScope(name)}/>;
      case 'venues':
        return (
          <Timetable
            admin={user.role === 'admin'}
            onRequestRoom={() => navigate('book')}
            onOpenApprovals={() => navigate('requests')}
          />
        );
      case 'book':
        return (
          <ClubRequestRoom
            onCreated={() => navigate('requests')}
            onOpenCalendar={() => navigate('venues')}
          />
        );
      case 'funds':
        return <ClubFunds clubName={scope || user.displayName} />;
      case 'admin-funds':
        return <AdminFunds />;
      case 'admin-google':
        return <AdminGoogleAccess searchQuery={searchQuery} />;
      case 'requests': return <BookingRequests admin={user.role === 'admin'}/>;
      case 'proposals': return fest ? <EventProposals fest={fest} admin={user.role === 'admin'}/> : festStatus;
      case 'settings':
        return (
          <SettingsScreen
            user={user}
            roleLabel={roles[user.role].name}
            roleDescription={roles[user.role].description}
            scope={scope}
            fest={fest}
            onUserUpdated={onUserUpdated}
            onSignOut={onSignOut}
            onSignedOutAll={onSignedOutAll}
          />
        );
      case 'people': return <>
        <PageHeader eyebrow="DIRECTORY" title="Demo accounts" description="Read-only directory of synthetic accounts in this fest."/>
        {people ? <div className="panel table-wrap"><table><thead><tr><th>Name</th><th>Role</th></tr></thead><tbody>{people.map(p => <tr key={p.id}><td>{p.displayName}</td><td>{roles[p.role].name}</td></tr>)}</tbody></table>{!people.length && <p>No accounts found.</p>}</div> : !error && <p role="status">Loading accounts.</p>}
      </>;
    }
  }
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
        <button
          type="button"
          aria-current={page === 'settings' ? 'page' : undefined}
          className={page === 'settings' ? 'sidebar-settings-btn selected' : 'sidebar-settings-btn'}
          onClick={() => navigate('settings')}
        >
          <span className="nav-icon"><SettingsIcon /></span>
          <span className="nav-label">Settings</span>
        </button>
      </div>
    </aside>
    <div className="main-area">
      <header className="workspace-header-v2" data-search-open={mobileSearchOpen || searchQuery.length > 0}>
        <div className="topbar-title-block">
          <div className="topbar-brand-mobile"><Brand/></div>
          <strong className="topbar-page-title">{activeItem.label}</strong>
        </div>
        <div className="topbar-right">
          <div className="topbar-search">
            <span className="topbar-search-icon" aria-hidden="true"><SearchIcon width={16} height={16} /></span>
            <input
              id="workspace-search"
              type="search"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search"
              aria-label="Search workspace"
            />
            <kbd className="topbar-search-kbd" aria-hidden="true">/</kbd>
            <button
              type="button"
              className="topbar-search-close"
              aria-label="Close search"
              onClick={() => { setSearchQuery(''); setMobileSearchOpen(false); }}
            >
              <CloseIcon width={16} height={16} />
            </button>
          </div>
          <button
            type="button"
            className="topbar-icon-btn topbar-search-toggle"
            aria-label={mobileSearchOpen ? 'Close search' : 'Search workspace'}
            aria-expanded={mobileSearchOpen || searchQuery.length > 0}
            onClick={() => {
              const next = !(mobileSearchOpen || searchQuery.length > 0);
              setBellOpen(false);
              setProfileOpen(false);
              setMoreOpen(false);
              setMobileSearchOpen(next);
              if (next) requestAnimationFrame(() => document.getElementById('workspace-search')?.focus());
              else setSearchQuery('');
            }}
          >
            <SearchIcon width={18} height={18} />
          </button>
          <ThemeToggleButton />
          <div className="topbar-menu-wrap">
            <button
              type="button"
              className="topbar-bell-btn"
              aria-label={`Notifications (${alerts.length})`}
              aria-expanded={bellOpen}
              onClick={() => { setBellOpen(v => !v); setProfileOpen(false); setMoreOpen(false); }}
            >
              <BellIcon width={18} height={18} />
              {alerts.length > 0 && <span className="topbar-bell-badge">{alerts.length}</span>}
            </button>
            {bellOpen && (
              <>
                <div className="topbar-backdrop" aria-hidden="true" onClick={() => setBellOpen(false)} />
                <div className="topbar-popover" role="region" aria-label="Notifications">
                  <div className="popover-head">
                    <span>Notifications</span>
                    <span className="popover-head-right">
                      <span className="muted">{alerts.length} live</span>
                      <button type="button" className="popover-close-btn" aria-label="Close notifications" onClick={() => setBellOpen(false)}>
                        <CloseIcon width={16} height={16} />
                      </button>
                    </span>
                  </div>
                  {alertsError ? (
                    <p className="popover-empty error" role="alert">{alertsError}</p>
                  ) : alerts.length === 0 ? (
                    <p className="popover-empty">No live alerts for this workspace right now.</p>
                  ) : (
                    <div className="popover-list">
                      {alerts.map(alert => (
                        <button
                          key={alert.id}
                          type="button"
                          className="alert-row"
                          data-tone={alert.tone}
                          onClick={() => navigate(alert.targetPage as Page)}
                        >
                          <strong>{alert.title}</strong>
                          <small>{alert.detail}</small>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
          <div className="topbar-menu-wrap">
            <button
              type="button"
              className="profile-trigger"
              aria-expanded={profileOpen}
              aria-haspopup="menu"
              onClick={() => { setProfileOpen(v => !v); setBellOpen(false); setMoreOpen(false); }}
            >
              <span className="profile-avatar" aria-hidden="true">
                {user.avatarDataUrl ? <img src={user.avatarDataUrl} alt="" /> : initialsOf(user.displayName)}
              </span>
              <span className="profile-copy">
                <strong>{user.displayName}</strong>
                <small>{roles[user.role].name}</small>
              </span>
              <span className="profile-chevron" aria-hidden="true"><ChevronDownIcon width={16} height={16} /></span>
            </button>
            {profileOpen && (
              <>
                <div className="topbar-backdrop" aria-hidden="true" onClick={() => setProfileOpen(false)} />
                <div className="topbar-popover" role="menu" aria-label="Account menu">
                  <button type="button" role="menuitem" className="profile-menu-item" onClick={() => navigate('settings')}>
                    <span className="profile-menu-left"><SettingsIcon width={16} height={16} />Settings &amp; overview</span>
                  </button>
                  <div className="profile-menu-divider" />
                  <div className="switch-role-section">
                    <div className="switch-role-label">
                      <span className="profile-menu-left"><SwitchIcon width={14} height={14} />Switch role</span>
                      <span className="demo-pill">Demo</span>
                    </div>
                    {demoDesks.map(desk => (
                      <button
                        key={desk.role}
                        type="button"
                        role="menuitem"
                        className="switch-role-btn"
                        data-active={user.role === desk.role}
                        disabled={busy || user.role === desk.role}
                        onClick={() => void switchRole(desk.role)}
                      >
                        <span>{desk.label}</span>
                        <small className="muted">{desk.role === user.role ? 'Current' : 'Switch'}</small>
                      </button>
                    ))}
                  </div>
                  <div className="profile-menu-divider" />
                  <button type="button" role="menuitem" className="profile-menu-item" disabled={busy} onClick={() => void signOut()}>
                    <span className="profile-menu-left"><LogOutIcon width={16} height={16} />Sign out</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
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
      {primaryBottomItems.map(item => (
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
      {hasMoreTab && (
        <button
          type="button"
          aria-expanded={moreOpen}
          aria-haspopup="dialog"
          className={moreOpen || activeInMore ? 'selected' : ''}
          onClick={() => { setMoreOpen(v => !v); setBellOpen(false); setProfileOpen(false); }}
        >
          <span className="nav-icon"><MoreHorizontalIcon /></span>
          <span className="bottom-tab-label">More</span>
        </button>
      )}
    </nav>
    {moreOpen && hasMoreTab && (
      <>
        <div className="mobile-more-backdrop" aria-hidden="true" onClick={() => setMoreOpen(false)} />
        <div className="mobile-more-sheet" role="dialog" aria-modal="true" aria-label="More navigation">
          <div className="mobile-more-head">
            <strong>{roles[user.role].name} menu</strong>
            <button type="button" className="popover-close-btn" aria-label="Close menu" onClick={() => setMoreOpen(false)}>
              <CloseIcon width={18} height={18} />
            </button>
          </div>
          <div className="mobile-more-list">
            {overflowBottomItems.map(item => (
              <button
                key={item.page}
                type="button"
                aria-current={page === item.page ? 'page' : undefined}
                className={page === item.page ? 'mobile-more-item selected' : 'mobile-more-item'}
                onClick={() => navigate(item.page)}
              >
                <span className="nav-icon">{item.icon()}</span>
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </div>
      </>
    )}
  </div>;
}

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [authView, setAuthView] = useState<'landing' | 'signin'>(() =>
    ['google-failed', 'google-denied'].includes(new URLSearchParams(location.search).get('auth') ?? '') ? 'signin' : 'landing',
  );
  const [initialRegister, setInitialRegister] = useState(false);
  const [initialAccountType, setInitialAccountType] = useState<'student' | 'outsider'>('student');
  async function refresh() {
    setError('');
    try { const data = await api<{ user: User }>('/auth/me'); setUser(data.user); }
    catch (err) { if (err instanceof RequestError && err.status === 401) { setUser(null); } else { setError(message(err)); throw err; } }
    finally { setLoading(false); }
  }
  async function switchRole(targetRole: Role) {
    stopSoundboxAudio();
    try {
      await api('/auth/login', { email: targetRole + '@example.test', password: 'PearlDemo!2026' });
      await refresh();
    } catch {
      await api('/auth/logout', {});
      setUser(null);
      setInitialRegister(false);
      setAuthView('signin');
    }
  }
  useEffect(() => { void refresh().catch(() => undefined); }, []);
  if (loading) return <main className="center"><Brand/><p role="status">Connecting to workspace.</p></main>;
  if (error && !user) return <main className="center"><Brand/><h1>Unable to connect</h1><p role="alert">{error}</p><button className="primary" onClick={() => void refresh().catch(() => undefined)}>Retry</button></main>;
  if (user) return (
    <Workspace
      user={user}
      onUserUpdated={setUser}
      onSignOut={async () => { stopSoundboxAudio(); await api('/auth/logout', {}); setUser(null); setAuthView('landing'); }}
      onSignedOutAll={() => { stopSoundboxAudio(); setUser(null); setInitialRegister(false); setAuthView('signin'); }}
      onSwitchRole={switchRole}
    />
  );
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
