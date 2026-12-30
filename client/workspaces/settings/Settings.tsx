import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { api, message, RequestError, type Fest } from '../../shared/lib/api';
import {
  modes,
  readMode,
  readTheme,
  resolveMode,
  saveMode,
  saveTheme,
  themes,
  type Theme,
  type ThemeMode,
} from '../../shared/lib/appearance';
import {
  CheckIcon,
  EyeIcon,
  EyeOffIcon,
  KeyRoundIcon,
  LogOutIcon,
  MonitorIcon,
  MoonIcon,
  RefreshIcon,
  SunIcon,
  TrashIcon,
  UploadIcon,
} from '../../shared/components/icons';
import './settings.css';

export type SettingsUser = {
  id: string;
  displayName: string;
  email: string;
  role: 'attendee' | 'outsider' | 'organiser' | 'vendor' | 'gate' | 'admin';
  festId: string;
  clubId: string | null;
  vendorId: string | null;
  bio: string | null;
  avatarDataUrl: string | null;
};

type ActiveSession = {
  id: string;
  deviceLabel: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  isCurrent: boolean;
};

type HistoryCategory = 'account' | 'transaction' | 'event' | 'activity';
type HistoryFilter = 'all' | HistoryCategory;
type SectionTab = 'all' | 'profile' | 'appearance' | 'password' | 'sessions' | 'history';

type HistoryItem = {
  id: string;
  action: string;
  category: HistoryCategory;
  title: string;
  detail: string | null;
  amountPaise: number | null;
  occurredAt: string;
};

const PALETTE_INFO: Record<Theme, { name: string; hint: string }> = {
  festival: { name: 'Festival', hint: 'Warm paper, ink-blue & marigold' },
  fall: { name: 'Fall', hint: 'Maple primary & parchment' },
  dew: { name: 'Dew', hint: 'Mint paper & deep teal' },
  rays: { name: 'Rays', hint: 'Butter paper & cobalt' },
  professional: { name: 'Professional', hint: 'Quiet neutrals & teal' },
};

const MODE_OPTIONS: { value: ThemeMode; label: string; hint: string }[] = [
  { value: 'light', label: 'Light', hint: 'Bright paper' },
  { value: 'dark', label: 'Dark', hint: 'Dim paper' },
  { value: 'system', label: 'System', hint: 'Follow this device' },
];

const CATEGORY_LABELS: Record<HistoryCategory, string> = {
  transaction: 'Transaction',
  event: 'Event',
  account: 'Account',
  activity: 'Activity',
};

const istFormat = (value: string) =>
  new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(value));

function formatSignedPaise(paise: number): string {
  const abs = (Math.abs(paise) / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return paise >= 0 ? `+₹${abs}` : `−₹${abs}`;
}

function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AT';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

function getPasswordChecks(value: string) {
  return {
    minLength: value.length >= 12,
    uppercase: /[A-Z]/.test(value),
    lowercase: /[a-z]/.test(value),
    number: /[0-9]/.test(value),
    special: /[^A-Za-z0-9\s]/.test(value),
  };
}

async function resizeImageToDataUrl(file: File): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('Choose a PNG, JPEG, or WebP image.');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read that image file.'));
      el.src = objectUrl;
    });
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image resizing is unavailable in this browser.');

    const srcSize = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - srcSize) / 2;
    const sy = (img.naturalHeight - srcSize) / 2;
    ctx.drawImage(img, sx, sy, srcSize, srcSize, 0, 0, size, size);

    const candidates: [string, number][] = [
      ['image/webp', 0.86],
      ['image/jpeg', 0.84],
      ['image/jpeg', 0.65],
      ['image/png', 1],
    ];
    for (const [mime, quality] of candidates) {
      const url = canvas.toDataURL(mime, quality);
      if (url.startsWith(`data:${mime};base64,`) && url.length <= 190_000) {
        return url;
      }
    }
    throw new Error('Image is still too large after resizing. Try a simpler image.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function SettingsScreen({
  user,
  roleLabel,
  roleDescription,
  scope,
  fest,
  onUserUpdated,
  onSignOut,
  onSignedOutAll,
}: {
  user: SettingsUser;
  roleLabel: string;
  roleDescription: string;
  scope: string;
  fest: Fest | null;
  onUserUpdated: (next: SettingsUser) => void;
  onSignOut: () => Promise<void>;
  onSignedOutAll: () => void;
}) {
  const [activeTab, setActiveTab] = useState<SectionTab>('all');
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('all');

  // Profile state
  const fileInput = useRef<HTMLInputElement>(null);
  const [displayName, setDisplayName] = useState(user.displayName);
  const [bio, setBio] = useState(user.bio ?? '');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMessage, setProfileMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [avatarSaving, setAvatarSaving] = useState(false);

  // Appearance state
  const [theme, setTheme] = useState<Theme>(readTheme);
  const [mode, setMode] = useState<ThemeMode>(readMode);
  const [storageSaved, setStorageSaved] = useState(true);

  // Password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [signOutOthers, setSignOutOthers] = useState(true);
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMessage, setPwMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  // Sessions & history state
  const [sessions, setSessions] = useState<ActiveSession[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [sessionsError, setSessionsError] = useState('');
  const [sessionBusy, setSessionBusy] = useState(false);
  const [sessionNotice, setSessionNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  // Sign out state
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    setDisplayName(user.displayName);
    setBio(user.bio ?? '');
  }, [user.id, user.displayName, user.bio]);

  useEffect(() => {
    const sync = () => setMode(readMode());
    window.addEventListener('atlas:mode-change', sync);
    return () => window.removeEventListener('atlas:mode-change', sync);
  }, []);

  const loadSecurityData = useCallback(async () => {
    setSessionsLoading(true);
    setSessionsError('');
    try {
      const [sRes, hRes] = await Promise.all([
        api<{ sessions: ActiveSession[] }>('/settings/sessions'),
        api<{ items: HistoryItem[] }>('/settings/history'),
      ]);
      setSessions(sRes.sessions);
      setHistory(hRes.items);
    } catch (err) {
      setSessionsError(message(err));
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSecurityData();
  }, [loadSecurityData, user.id]);

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    if (profileSaving) return;
    setProfileSaving(true);
    setProfileMessage(null);
    try {
      const res = await api<{ user: SettingsUser }>('/settings/profile', {
        displayName: displayName.trim(),
        bio: bio.trim() || null,
      });
      onUserUpdated(res.user);
      setProfileMessage({ tone: 'success', text: 'Profile updated.' });
      void loadSecurityData();
    } catch (err) {
      setProfileMessage({ tone: 'error', text: message(err) });
    } finally {
      setProfileSaving(false);
    }
  }

  async function handleAvatarChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || avatarSaving) return;
    setAvatarSaving(true);
    setProfileMessage(null);
    try {
      const avatarDataUrl = await resizeImageToDataUrl(file);
      const res = await api<{ user: SettingsUser }>('/settings/avatar', { avatarDataUrl });
      onUserUpdated(res.user);
      setProfileMessage({ tone: 'success', text: 'Profile picture updated.' });
      void loadSecurityData();
    } catch (err) {
      setProfileMessage({ tone: 'error', text: message(err) });
    } finally {
      setAvatarSaving(false);
    }
  }

  async function removeAvatar() {
    if (avatarSaving) return;
    setAvatarSaving(true);
    setProfileMessage(null);
    try {
      const res = await api<{ user: SettingsUser }>('/settings/avatar', { avatarDataUrl: null });
      onUserUpdated(res.user);
      setProfileMessage({ tone: 'success', text: 'Profile picture removed.' });
      void loadSecurityData();
    } catch (err) {
      setProfileMessage({ tone: 'error', text: message(err) });
    } finally {
      setAvatarSaving(false);
    }
  }

  function selectTheme(value: Theme) {
    setTheme(value);
    setStorageSaved(saveTheme(value));
  }

  function selectMode(value: ThemeMode) {
    setMode(value);
    setStorageSaved(saveMode(value));
    window.dispatchEvent(new Event('atlas:mode-change'));
  }

  async function handlePasswordSubmit(event: FormEvent) {
    event.preventDefault();
    if (pwSaving) return;
    setPwMessage(null);

    if (newPassword !== confirmPassword) {
      setPwMessage({ tone: 'error', text: 'New password and confirmation do not match.' });
      return;
    }
    setPwSaving(true);
    try {
      const res = await api<{ ok: boolean; revokedOthers: number }>('/settings/password', {
        currentPassword,
        newPassword,
        confirmPassword,
        signOutOthers,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      const extra =
        res.revokedOthers > 0
          ? ` Signed out ${res.revokedOthers} other active session${res.revokedOthers === 1 ? '' : 's'}.`
          : '';
      setPwMessage({ tone: 'success', text: `Password updated.${extra}` });
      void loadSecurityData();
    } catch (err) {
      if (err instanceof RequestError && err.status === 401) {
        onSignedOutAll();
        return;
      }
      setPwMessage({ tone: 'error', text: message(err) });
    } finally {
      setPwSaving(false);
    }
  }

  async function revokeSession(id: string) {
    if (sessionBusy) return;
    setSessionBusy(true);
    setSessionNotice(null);
    try {
      const res = await api<{ ok: boolean; signedOutCurrent: boolean }>(`/settings/sessions/${id}/revoke`, {});
      if (res.signedOutCurrent) {
        onSignedOutAll();
        return;
      }
      setSessionNotice({ tone: 'success', text: 'Session signed out.' });
      await loadSecurityData();
    } catch (err) {
      setSessionNotice({ tone: 'error', text: message(err) });
    } finally {
      setSessionBusy(false);
    }
  }

  async function revokeOthers() {
    if (sessionBusy) return;
    setSessionBusy(true);
    setSessionNotice(null);
    try {
      const res = await api<{ ok: boolean; revokedCount: number }>('/settings/sessions/revoke-others', {});
      setSessionNotice({
        tone: 'success',
        text:
          res.revokedCount > 0
            ? `Signed out ${res.revokedCount} other active session${res.revokedCount === 1 ? '' : 's'}.`
            : 'No other active sessions to sign out.',
      });
      await loadSecurityData();
    } catch (err) {
      setSessionNotice({ tone: 'error', text: message(err) });
    } finally {
      setSessionBusy(false);
    }
  }

  async function revokeAll() {
    if (sessionBusy) return;
    if (!window.confirm('Sign out of all active sessions, including this device? You will need to sign back in.')) {
      return;
    }
    setSessionBusy(true);
    setSessionNotice(null);
    try {
      await api('/settings/sessions/revoke-all', {});
      onSignedOutAll();
    } catch (err) {
      setSessionNotice({ tone: 'error', text: message(err) });
      setSessionBusy(false);
    }
  }

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await onSignOut();
    } catch {
      setSigningOut(false);
    }
  }

  const resolved = resolveMode(mode);
  const checks = getPasswordChecks(newPassword);
  const otherSessionCount = sessions.filter(s => !s.isCurrent).length;
  const isDemoAccount = user.email.endsWith('@example.test');
  const showSection = (name: Exclude<SectionTab, 'all'>) => activeTab === 'all' || activeTab === name;

  const filteredHistory = historyFilter === 'all'
    ? history
    : history.filter(item => item.category === historyFilter);

  const countByCategory = (cat: HistoryCategory) => history.filter(i => i.category === cat).length;

  return (
    <div className="settings-page">
      <header className="settings-header">
        <p className="settings-eyebrow">Settings</p>
        <h1>Account settings</h1>
        <p>Profile, appearance, password, active sessions, transactions and full activity for {user.displayName}.</p>
      </header>

      <nav className="settings-jump-nav" aria-label="Settings sections">
        {([
          ['all', 'All'],
          ['profile', 'Profile'],
          ['appearance', 'Appearance'],
          ['password', 'Password'],
          ['sessions', `Sessions${sessions.length ? ` (${sessions.length})` : ''}`],
          ['history', 'History'],
        ] as [SectionTab, string][]).map(([tab, label]) => (
          <button
            key={tab}
            type="button"
            className="settings-jump-btn"
            aria-pressed={activeTab === tab}
            onClick={() => setActiveTab(tab)}
          >
            <span>{label}</span>
            {tab === 'history' && history.length > 0 && (
              <span className="settings-jump-count">{history.length}</span>
            )}
          </button>
        ))}
      </nav>

      {/* Profile */}
      {showSection('profile') && (
        <section className="settings-section" aria-labelledby="settings-profile-heading">
          <div>
            <h2 id="settings-profile-heading">Profile</h2>
            <p className="settings-section-desc">Update your display name, profile picture, and optional bio.</p>
          </div>
          <div className="settings-panel">
            <div className="settings-profile-top">
              <div className="settings-avatar-frame" aria-hidden="true">
                {user.avatarDataUrl ? (
                  <img src={user.avatarDataUrl} alt="" />
                ) : (
                  initialsOf(user.displayName)
                )}
              </div>
              <div className="settings-avatar-actions">
                <div className="settings-avatar-btns">
                  <input
                    ref={fileInput}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={e => void handleAvatarChange(e)}
                    hidden
                  />
                  <button
                    type="button"
                    className="secondary settings-btn-inline"
                    disabled={avatarSaving}
                    onClick={() => fileInput.current?.click()}
                  >
                    <UploadIcon width={18} height={18} />
                    {avatarSaving ? 'Uploading...' : user.avatarDataUrl ? 'Change photo' : 'Upload photo'}
                  </button>
                  {user.avatarDataUrl && (
                    <button
                      type="button"
                      className="secondary settings-btn-inline"
                      disabled={avatarSaving}
                      onClick={() => void removeAvatar()}
                    >
                      <TrashIcon width={18} height={18} />
                      Remove
                    </button>
                  )}
                </div>
                <small className="settings-field-help">PNG, JPEG, or WebP. Automatically cropped &amp; resized to 256×256.</small>
              </div>
            </div>

            <dl className="settings-facts">
              <div>
                <dt>Email</dt>
                <dd>{user.email}</dd>
              </div>
              <div>
                <dt>Workspace role</dt>
                <dd>
                  {roleLabel}
                  <span className="settings-fact-sub">{roleDescription}</span>
                </dd>
              </div>
              {scope && (
                <div>
                  <dt>Assignment</dt>
                  <dd>{scope}</dd>
                </div>
              )}
              {fest && (
                <>
                  <div>
                    <dt>Fest opens (IST)</dt>
                    <dd>{istFormat(fest.starts_at)}</dd>
                  </div>
                  <div>
                    <dt>Fest closes (IST)</dt>
                    <dd>{istFormat(fest.ends_at)}</dd>
                  </div>
                </>
              )}
            </dl>

            <form className="settings-form" onSubmit={e => void saveProfile(e)}>
              {profileMessage && (
                <div className="settings-alert" data-tone={profileMessage.tone} role={profileMessage.tone === 'error' ? 'alert' : 'status'}>
                  {profileMessage.text}
                </div>
              )}
              <div className="settings-two-col">
                <label className="settings-field">
                  <span className="settings-label-row">
                    <span>Display name</span>
                  </span>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={displayName}
                    onChange={e => { setDisplayName(e.target.value); setProfileMessage(null); }}
                    placeholder="Your display name"
                  />
                </label>
                <label className="settings-field">
                  <span className="settings-label-row">
                    <span>Bio / note</span>
                    <span className="settings-field-help">{bio.length}/160</span>
                  </span>
                  <input
                    type="text"
                    maxLength={160}
                    value={bio}
                    onChange={e => { setBio(e.target.value); setProfileMessage(null); }}
                    placeholder="Optional short note, club role, or desk"
                  />
                </label>
              </div>
              <div className="settings-actions">
                <button type="submit" className="primary settings-btn-inline" disabled={profileSaving}>
                  {profileSaving ? 'Saving...' : 'Save profile'}
                </button>
                <button
                  type="button"
                  className="secondary settings-btn-inline"
                  disabled={profileSaving}
                  onClick={() => {
                    setDisplayName(user.displayName);
                    setBio(user.bio ?? '');
                    setProfileMessage(null);
                  }}
                >
                  Reset
                </button>
              </div>
            </form>
          </div>
        </section>
      )}

      {/* Appearance */}
      {showSection('appearance') && (
        <section className="settings-section" aria-labelledby="settings-appearance-heading">
          <div>
            <h2 id="settings-appearance-heading">Appearance</h2>
            <p className="settings-section-desc">Choose how ATLAS looks on this device.</p>
          </div>
          <div className="settings-panel">
            <fieldset className="settings-fieldset">
              <legend className="settings-legend">Theme</legend>
              <p className="settings-legend-hint">Colour family. Saved on this device.</p>
              <div className="settings-palette-grid" role="radiogroup" aria-label="Colour family">
                {themes.map(value => {
                  const checked = theme === value;
                  return (
                    <label key={value} className="settings-choice-card" data-checked={checked}>
                      <input
                        type="radio"
                        name="settings-theme"
                        value={value}
                        checked={checked}
                        onChange={() => selectTheme(value)}
                      />
                      <span
                        className={'settings-swatch-box' + (resolved === 'dark' ? ' dark' : '')}
                        data-theme={value}
                        aria-hidden="true"
                      >
                        <span className="settings-swatch-dot" />
                        <span className="settings-swatch-dot-alt" />
                      </span>
                      <span className="settings-choice-copy">
                        <strong>{PALETTE_INFO[value].name}</strong>
                        <small>{PALETTE_INFO[value].hint}</small>
                      </span>
                      {checked && <CheckIcon width={20} height={20} />}
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <fieldset className="settings-fieldset">
              <legend className="settings-legend">Mode</legend>
              <div className="settings-mode-grid" role="radiogroup" aria-label="Colour mode">
                {modes.map(option => {
                  const checked = mode === option;
                  const info = MODE_OPTIONS.find(m => m.value === option)!;
                  return (
                    <label key={option} className="settings-choice-card" data-checked={checked}>
                      <input
                        type="radio"
                        name="settings-mode"
                        value={option}
                        checked={checked}
                        onChange={() => selectMode(option)}
                      />
                      <span className="settings-mode-icon" aria-hidden="true">
                        {option === 'light' ? <SunIcon width={20} height={20} /> : option === 'dark' ? <MoonIcon width={20} height={20} /> : <MonitorIcon width={20} height={20} />}
                      </span>
                      <span className="settings-choice-copy">
                        <strong>{info.label}</strong>
                        <small>{info.hint}</small>
                      </span>
                      {checked && <CheckIcon width={20} height={20} />}
                    </label>
                  );
                })}
              </div>
              <p className="settings-status-line" role="status">
                This device is showing <strong>{PALETTE_INFO[theme].name} · {resolved}</strong>
                {mode === 'system' ? ', following your device setting.' : '.'}
                {!storageSaved ? ' (Storage unavailable; lasts until reload.)' : ''}
              </p>
            </fieldset>
          </div>
        </section>
      )}

      {/* Password */}
      {showSection('password') && (
        <section className="settings-section" aria-labelledby="settings-password-heading">
          <div>
            <h2 id="settings-password-heading">Password</h2>
            <p className="settings-section-desc">
              Change the password you use to sign in with <strong>{user.email}</strong>.
            </p>
          </div>
          <div className="settings-panel">
            {isDemoAccount && (
              <div className="settings-alert" data-tone="info">
                Seeded demo accounts start with <code>PearlDemo!2026</code>. If you change this password,
                use your new password to sign in (the quick demo role-switcher will prompt you to sign in).
              </div>
            )}

            <form className="settings-form-plain" onSubmit={e => void handlePasswordSubmit(e)} noValidate>
              {pwMessage && (
                <div className="settings-alert" data-tone={pwMessage.tone} role={pwMessage.tone === 'error' ? 'alert' : 'status'}>
                  {pwMessage.text}
                </div>
              )}

              <label className="settings-field">
                <span>Current password</span>
                <span className="password-field">
                  <input
                    type={showCurrent ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={currentPassword}
                    onChange={e => { setCurrentPassword(e.target.value); setPwMessage(null); }}
                    placeholder="Your current password"
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() => setShowCurrent(v => !v)}
                    aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
                  >
                    {showCurrent ? <EyeOffIcon width={18} height={18} /> : <EyeIcon width={18} height={18} />}
                  </button>
                </span>
              </label>

              <div className="settings-two-col">
                <label className="settings-field">
                  <span>New password</span>
                  <span className="password-field">
                    <input
                      type={showNew ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={newPassword}
                      onChange={e => { setNewPassword(e.target.value); setPwMessage(null); }}
                      placeholder="At least 12 characters"
                    />
                    <button
                      type="button"
                      className="password-toggle"
                      onClick={() => setShowNew(v => !v)}
                      aria-label={showNew ? 'Hide new password' : 'Show new password'}
                    >
                      {showNew ? <EyeOffIcon width={18} height={18} /> : <EyeIcon width={18} height={18} />}
                    </button>
                  </span>
                </label>

                <label className="settings-field">
                  <span>Confirm new password</span>
                  <span className="password-field">
                    <input
                      type={showConfirm ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={confirmPassword}
                      onChange={e => { setConfirmPassword(e.target.value); setPwMessage(null); }}
                      placeholder="Type it once more"
                    />
                    <button
                      type="button"
                      className="password-toggle"
                      onClick={() => setShowConfirm(v => !v)}
                      aria-label={showConfirm ? 'Hide confirmation password' : 'Show confirmation password'}
                    >
                      {showConfirm ? <EyeOffIcon width={18} height={18} /> : <EyeIcon width={18} height={18} />}
                    </button>
                  </span>
                </label>
              </div>

              <ul className="settings-rules" aria-label="Password requirements">
                <li data-ok={checks.minLength}><span className="settings-rule-dot" aria-hidden="true" />At least 12 characters</li>
                <li data-ok={checks.uppercase}><span className="settings-rule-dot" aria-hidden="true" />One uppercase letter (A–Z)</li>
                <li data-ok={checks.lowercase}><span className="settings-rule-dot" aria-hidden="true" />One lowercase letter (a–z)</li>
                <li data-ok={checks.number}><span className="settings-rule-dot" aria-hidden="true" />One number (0–9)</li>
                <li data-ok={checks.special}><span className="settings-rule-dot" aria-hidden="true" />One special character (!@#$…)</li>
                <li data-ok={Boolean(newPassword && newPassword === confirmPassword)}>
                  <span className="settings-rule-dot" aria-hidden="true" />Matches confirmation
                </li>
              </ul>

              <label className="settings-checkbox">
                <input
                  type="checkbox"
                  checked={signOutOthers}
                  onChange={e => setSignOutOthers(e.target.checked)}
                />
                Sign out all other active sessions after changing password
              </label>

              <div className="settings-actions">
                <button type="submit" className="primary settings-btn-inline" disabled={pwSaving}>
                  <KeyRoundIcon width={18} height={18} />
                  {pwSaving ? 'Updating password...' : 'Update password'}
                </button>
                <button
                  type="button"
                  className="secondary settings-btn-inline"
                  disabled={pwSaving}
                  onClick={() => {
                    setCurrentPassword('');
                    setNewPassword('');
                    setConfirmPassword('');
                    setPwMessage(null);
                  }}
                >
                  Clear
                </button>
              </div>
            </form>
          </div>
        </section>
      )}

      {/* Active Sessions */}
      {showSection('sessions') && (
        <section className="settings-section" aria-labelledby="settings-sessions-heading">
          <div className="settings-section-head">
            <div>
              <h2 id="settings-sessions-heading">Active sessions</h2>
              <p className="settings-section-desc">
                Review every browser or device currently signed in to your account.
              </p>
            </div>
            <button
              type="button"
              className="secondary settings-btn-inline"
              disabled={sessionsLoading || sessionBusy}
              onClick={() => void loadSecurityData()}
            >
              <RefreshIcon width={18} height={18} />
              Refresh
            </button>
          </div>
          <div className="settings-panel">
            {sessionNotice && (
              <div className="settings-alert" data-tone={sessionNotice.tone} role={sessionNotice.tone === 'error' ? 'alert' : 'status'}>
                {sessionNotice.text}
              </div>
            )}
            {sessionsError && (
              <div className="settings-alert" data-tone="error" role="alert">
                {sessionsError}
              </div>
            )}
            {sessionsLoading ? (
              <p role="status" className="muted">Loading active sessions...</p>
            ) : sessions.length === 0 ? (
              <p className="muted">No active sessions found.</p>
            ) : (
              <ul className="settings-session-list">
                {sessions.map(session => (
                  <li key={session.id} className="settings-session-item" data-current={session.isCurrent}>
                    <div className="settings-session-copy">
                      <span className="settings-session-title">
                        {session.deviceLabel}
                        {session.isCurrent && <span className="settings-current-pill">This device</span>}
                      </span>
                      <span className="settings-session-meta">
                        Signed in {istFormat(session.createdAt)} · Last active {istFormat(session.lastSeenAt)} · Expires {istFormat(session.expiresAt)} (IST)
                      </span>
                    </div>
                    {!session.isCurrent && (
                      <button
                        type="button"
                        className="secondary settings-btn-inline"
                        disabled={sessionBusy}
                        onClick={() => void revokeSession(session.id)}
                      >
                        Revoke
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}

            <div className="settings-actions">
              <button
                type="button"
                className="secondary settings-btn-inline"
                disabled={sessionBusy || otherSessionCount === 0}
                onClick={() => void revokeOthers()}
              >
                Sign out other sessions{otherSessionCount > 0 ? ` (${otherSessionCount})` : ''}
              </button>
              <button
                type="button"
                className="settings-btn-danger"
                disabled={sessionBusy || sessions.length === 0}
                onClick={() => void revokeAll()}
              >
                <LogOutIcon width={18} height={18} />
                Sign out of all active sessions
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Full Activity & Transactions History */}
      {showSection('history') && (
        <section className="settings-section" aria-labelledby="settings-history-heading">
          <div className="settings-section-head">
            <div>
              <h2 id="settings-history-heading">Transactions &amp; activity history</h2>
              <p className="settings-section-desc">
                All logins, wallet transactions, coupons, event passes, and workspace actions for your account (IST).
              </p>
            </div>
            <button
              type="button"
              className="secondary settings-btn-inline"
              disabled={sessionsLoading}
              onClick={() => void loadSecurityData()}
            >
              <RefreshIcon width={18} height={18} />
              Refresh
            </button>
          </div>
          <div className="settings-panel">
            <div className="settings-filter-row" role="group" aria-label="Filter history">
              {([
                ['all', `All (${history.length})`],
                ['transaction', `Transactions (${countByCategory('transaction')})`],
                ['event', `Events (${countByCategory('event')})`],
                ['account', `Account & logins (${countByCategory('account')})`],
                ['activity', `Other activity (${countByCategory('activity')})`],
              ] as [HistoryFilter, string][]).map(([filter, label]) => (
                <button
                  key={filter}
                  type="button"
                  className="settings-filter-chip"
                  aria-pressed={historyFilter === filter}
                  onClick={() => setHistoryFilter(filter)}
                >
                  {label}
                </button>
              ))}
            </div>

            {sessionsLoading ? (
              <p role="status" className="muted">Loading activity history...</p>
            ) : filteredHistory.length === 0 ? (
              <p className="muted">
                {historyFilter === 'all'
                  ? 'No transactions or activity recorded yet.'
                  : 'No items in this category yet.'}
              </p>
            ) : (
              <ul className="settings-history-list">
                {filteredHistory.map(item => (
                  <li key={item.id} className="settings-history-item">
                    <div className="settings-history-main">
                      <div className="settings-history-title-row">
                        <strong>{item.title}</strong>
                        <span className="settings-history-badge" data-cat={item.category}>
                          {CATEGORY_LABELS[item.category]}
                        </span>
                      </div>
                      {item.detail && <span className="settings-history-detail">{item.detail}</span>}
                    </div>
                    <div className="settings-history-right">
                      {item.amountPaise !== null && (
                        <span className="settings-amount" data-dir={item.amountPaise >= 0 ? 'credit' : 'debit'}>
                          {formatSignedPaise(item.amountPaise)}
                        </span>
                      )}
                      <span className="settings-history-time">{istFormat(item.occurredAt)} IST</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      {/* Sign out */}
      {activeTab === 'all' && (
        <section className="settings-section" aria-labelledby="settings-signout-heading">
          <div>
            <h2 id="settings-signout-heading">Sign out</h2>
          </div>
          <div className="settings-panel">
            <div className="settings-signout-row">
              <div>
                <span className="settings-signout-title">Sign out on this device</span>
                <p className="settings-section-desc">
                  You&apos;ll need your email and password to sign back in. Sessions expire automatically after 8 hours.
                </p>
              </div>
              <button
                type="button"
                className="settings-btn-danger"
                disabled={signingOut}
                onClick={() => void handleSignOut()}
              >
                <LogOutIcon width={18} height={18} />
                {signingOut ? 'Signing out...' : 'Sign out'}
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
