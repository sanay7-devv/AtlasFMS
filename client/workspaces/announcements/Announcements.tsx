import { useEffect, useState, type FormEvent } from 'react';
import { api, message } from '../../shared/lib/api';
import { showInstant } from '../../shared/lib/booking-time';
import {
  ArrowRightIcon,
  EditIcon,
  EyeIcon,
  EyeOffIcon,
  MegaphoneIcon,
  PinIcon,
  PlusIcon,
  RefreshIcon,
  TrashIcon,
} from '../../shared/components/icons';
import { EmptyState, PageHeader } from '../../shared/components/ui';
import './announcements.css';

export type AnnouncementRole = 'attendee' | 'outsider' | 'vendor' | 'gate';
export type AnnouncementTone = 'info' | 'highlight' | 'warning';
export type AnnouncementPage =
  | 'home'
  | 'events'
  | 'wallet'
  | 'pass'
  | 'scan'
  | 'sales'
  | 'gate'
  | 'proshow'
  | 'comedy'
  | 'attendance';

export type AnnouncementItem = {
  id: string;
  tag: string;
  title: string;
  body: string;
  tone: AnnouncementTone;
  targetRoles: AnnouncementRole[];
  targetPage: AnnouncementPage | null;
  pinned: boolean;
  published: boolean;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  authorName: string | null;
};

const ROLE_OPTIONS: { id: AnnouncementRole; label: string }[] = [
  { id: 'attendee', label: 'Student' },
  { id: 'outsider', label: 'Attendee' },
  { id: 'vendor', label: 'Vendor' },
  { id: 'gate', label: 'Gate staff' },
];

const ROLE_LABEL: Record<AnnouncementRole, string> = {
  attendee: 'Student',
  outsider: 'Attendee',
  vendor: 'Vendor',
  gate: 'Gate staff',
};

const TONE_OPTIONS: { id: AnnouncementTone; label: string; hint: string }[] = [
  { id: 'info', label: 'Info', hint: 'Everyday notice' },
  { id: 'highlight', label: 'Highlight', hint: 'Schedule or key update' },
  { id: 'warning', label: 'Warning', hint: 'Closures, delays, urgent' },
];

const PAGE_OPTIONS: { id: AnnouncementPage; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'events', label: 'Events & shows' },
  { id: 'wallet', label: 'Pay / Wallet' },
  { id: 'pass', label: 'Entry passes' },
  { id: 'scan', label: 'Collect & Soundbox (Vendor)' },
  { id: 'sales', label: 'Payment history (Vendor)' },
  { id: 'gate', label: 'Verify entry pass (Gate)' },
  { id: 'proshow', label: 'Proshow entry (Gate)' },
  { id: 'comedy', label: 'Comedy entry (Gate)' },
  { id: 'attendance', label: 'Attendance history (Gate)' },
];

const ALLOWED_PAGES_BY_ROLE: Record<AnnouncementRole, AnnouncementPage[]> = {
  attendee: ['home', 'events', 'wallet', 'pass'],
  outsider: ['home', 'events', 'wallet', 'pass'],
  vendor: ['scan', 'sales'],
  gate: ['gate', 'proshow', 'comedy', 'attendance'],
};

const PAGE_LABEL: Record<AnnouncementPage, string> = Object.fromEntries(
  PAGE_OPTIONS.map(p => [p.id, p.label]),
) as Record<AnnouncementPage, string>;

const ist = (iso: string) => `${showInstant(iso)} IST`;

export function AnnouncementsFeed({
  role,
  searchQuery = '',
  onNavigate,
}: {
  role: AnnouncementRole;
  searchQuery?: string;
  onNavigate: (page: AnnouncementPage) => void;
}) {
  const [items, setItems] = useState<AnnouncementItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'all' | 'pinned' | 'highlight' | 'warning'>('all');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const res = await api<{ announcements: AnnouncementItem[] }>('/announcements');
      setItems(res.announcements);
    } catch (e) {
      setError(message(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [role]);

  const q = searchQuery.trim().toLowerCase();
  const visible = items.filter(item => {
    if (filter === 'pinned' && !item.pinned) return false;
    if (filter === 'highlight' && item.tone !== 'highlight') return false;
    if (filter === 'warning' && item.tone !== 'warning') return false;
    if (!q) return true;
    return (
      item.title.toLowerCase().includes(q) ||
      item.body.toLowerCase().includes(q) ||
      item.tag.toLowerCase().includes(q)
    );
  });

  const allowedPages = ALLOWED_PAGES_BY_ROLE[role];

  return (
    <div className="ann-page">
      <PageHeader
        eyebrow="NOTICES"
        title="Announcements"
        description={`Official fest updates for ${ROLE_LABEL[role].toLowerCase()} accounts. Times shown in IST.`}
        actions={
          <button type="button" className="secondary ann-icon-btn" onClick={() => void load()} disabled={loading}>
            <RefreshIcon width={16} height={16} />
            <span>Refresh</span>
          </button>
        }
      />

      {error && (
        <div className="error" role="alert">
          <p>{error}</p>
          <button type="button" className="secondary" onClick={() => void load()}>
            Try again
          </button>
        </div>
      )}

      {!loading && items.length > 0 && (
        <div className="ann-toolbar">
          <div className="ann-filters" role="group" aria-label="Filter announcements">
            {(
              [
                ['all', `All (${items.length})`],
                ['pinned', `Pinned (${items.filter(i => i.pinned).length})`],
                ['highlight', `Highlights (${items.filter(i => i.tone === 'highlight').length})`],
                ['warning', `Warnings (${items.filter(i => i.tone === 'warning').length})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className="ann-filter-chip"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {loading ? (
        <p role="status">Loading announcements…</p>
      ) : visible.length === 0 ? (
        <EmptyState
          mascot="kulhad"
          title={items.length === 0 ? 'No announcements right now.' : 'No matching announcements.'}
          description={
            items.length === 0
              ? 'Schedule changes, gate updates, and fest office notices will land here.'
              : 'Try clearing your filter or search query to see all published notices.'
          }
          action={
            items.length > 0 ? (
              <button type="button" className="secondary" onClick={() => setFilter('all')}>
                Show all notices
              </button>
            ) : undefined
          }
        />
      ) : (
        <ul className="ann-board" aria-label="Published announcements">
          {visible.map(item => {
            const canOpen = item.targetPage !== null && allowedPages.includes(item.targetPage);
            return (
              <li key={item.id} className={item.pinned ? 'ann-card ann-card-pinned' : 'ann-card'}>
                <div className="ann-card-top">
                  <div className="ann-pills">
                    <span
                      className={
                        item.tone === 'highlight'
                          ? 'ann-tag ann-tag-highlight'
                          : item.tone === 'warning'
                            ? 'ann-tag ann-tag-warning'
                            : 'ann-tag'
                      }
                    >
                      {item.tag}
                    </span>
                    {item.pinned && (
                      <span className="ann-tag ann-tag-pinned">
                        <PinIcon width={12} height={12} />
                        Pinned
                      </span>
                    )}
                    {item.tone === 'warning' && <span className="ann-tag ann-tag-warning">Important</span>}
                  </div>
                  <span className="ann-time text-money">{ist(item.publishedAt ?? item.updatedAt)}</span>
                </div>
                <h2 className="ann-headline">{item.title}</h2>
                <p className="ann-body">{item.body}</p>
                {canOpen && item.targetPage && (
                  <button
                    type="button"
                    className="ann-open-btn"
                    onClick={() => onNavigate(item.targetPage!)}
                  >
                    <span>Open {PAGE_LABEL[item.targetPage]}</span>
                    <ArrowRightIcon width={16} height={16} />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

type DraftState = {
  tag: string;
  title: string;
  body: string;
  tone: AnnouncementTone;
  targetRoles: AnnouncementRole[];
  targetPage: '' | AnnouncementPage;
  pinned: boolean;
  published: boolean;
};

const emptyDraft: DraftState = {
  tag: '',
  title: '',
  body: '',
  tone: 'info',
  targetRoles: ['attendee', 'outsider', 'vendor', 'gate'],
  targetPage: '',
  pinned: false,
  published: true,
};

function AnnouncementDialog({
  editing,
  onClose,
  onSaved,
}: {
  editing: AnnouncementItem | null;
  onClose: () => void;
  onSaved: (items: AnnouncementItem[], notice: string) => void;
}) {
  const [form, setForm] = useState<DraftState>(() =>
    editing
      ? {
          tag: editing.tag,
          title: editing.title,
          body: editing.body,
          tone: editing.tone,
          targetRoles: [...editing.targetRoles],
          targetPage: editing.targetPage ?? '',
          pinned: editing.pinned,
          published: editing.published,
        }
      : { ...emptyDraft },
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !saving) onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, saving]);

  function toggleRole(roleId: AnnouncementRole) {
    setForm(current => {
      const has = current.targetRoles.includes(roleId);
      const next = has ? current.targetRoles.filter(r => r !== roleId) : [...current.targetRoles, roleId];
      return { ...current, targetRoles: next };
    });
    setError('');
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (form.targetRoles.length === 0) {
      setError('Select at least one audience.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload = {
        tag: form.tag,
        title: form.title,
        body: form.body,
        tone: form.tone,
        targetRoles: form.targetRoles,
        targetPage: form.targetPage === '' ? null : form.targetPage,
        pinned: form.pinned,
        published: form.published,
      };
      if (editing) {
        const res = await api<{ announcements: AnnouncementItem[] }>(
          `/admin/announcements/${editing.id}`,
          payload,
          'PATCH',
        );
        onSaved(res.announcements, 'Announcement updated.');
      } else {
        const res = await api<{ announcements: AnnouncementItem[] }>(
          '/admin/announcements',
          payload,
          'POST',
        );
        onSaved(res.announcements, payload.published ? 'Announcement published.' : 'Draft saved.');
      }
      onClose();
    } catch (e) {
      setError(message(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="ann-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ann-dialog-title"
      onClick={e => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="ann-modal">
        <div className="ann-modal-head">
          <div>
            <h2 id="ann-dialog-title">{editing ? 'Edit announcement' : 'New announcement'}</h2>
            <p>Published notices show up for selected roles and in their notification bell right away.</p>
          </div>
        </div>

        <form className="ann-form" onSubmit={e => void handleSubmit(e)}>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}

          <div className="ann-grid-2">
            <div className="ann-field">
              <label htmlFor="ann-tag">Tag</label>
              <input
                id="ann-tag"
                value={form.tag}
                onChange={e => setForm(f => ({ ...f, tag: e.target.value }))}
                minLength={2}
                maxLength={16}
                required
                placeholder="Schedule"
              />
            </div>

            <div className="ann-field">
              <label htmlFor="ann-tone">Weight</label>
              <select
                id="ann-tone"
                value={form.tone}
                onChange={e => setForm(f => ({ ...f, tone: e.target.value as AnnouncementTone }))}
              >
                {TONE_OPTIONS.map(opt => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label} — {opt.hint}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <fieldset className="ann-fieldset">
            <legend>Audience</legend>
            <div className="ann-audience-grid">
              {ROLE_OPTIONS.map(opt => (
                <label key={opt.id} className="ann-checkbox">
                  <input
                    type="checkbox"
                    checked={form.targetRoles.includes(opt.id)}
                    onChange={() => toggleRole(opt.id)}
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="ann-field">
            <label htmlFor="ann-title">Headline</label>
            <input
              id="ann-title"
              value={form.title}
              onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
              minLength={5}
              maxLength={70}
              required
              placeholder="e.g. Main stage doors close at 2 PM sharp"
            />
          </div>

          <div className="ann-field">
            <label htmlFor="ann-body">Message</label>
            <textarea
              id="ann-body"
              value={form.body}
              onChange={e => setForm(f => ({ ...f, body: e.target.value }))}
              minLength={12}
              maxLength={200}
              required
              rows={3}
              placeholder="One or two lines people can act on."
            />
            <div className="ann-field-foot">
              <span>Up to 200 characters.</span>
              <span className="text-money">{form.body.length}/200</span>
            </div>
          </div>

          <div className="ann-field">
            <label htmlFor="ann-page">Quick link (optional)</label>
            <select
              id="ann-page"
              value={form.targetPage}
              onChange={e => setForm(f => ({ ...f, targetPage: e.target.value as '' | AnnouncementPage }))}
            >
              <option value="">No link — plain notice</option>
              {PAGE_OPTIONS.map(opt => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="ann-toggle-row">
            <label htmlFor="ann-pinned" className="ann-toggle-copy">
              <strong>Pin to top</strong>
              <small>Keeps this notice above newer announcements.</small>
            </label>
            <input
              id="ann-pinned"
              type="checkbox"
              checked={form.pinned}
              onChange={e => setForm(f => ({ ...f, pinned: e.target.checked }))}
            />
          </div>

          <div className="ann-toggle-row">
            <label htmlFor="ann-publish" className="ann-toggle-copy">
              <strong>Publish straight away</strong>
              <small>Off keeps it as a draft visible only to admins.</small>
            </label>
            <input
              id="ann-publish"
              type="checkbox"
              checked={form.published}
              onChange={e => setForm(f => ({ ...f, published: e.target.checked }))}
            />
          </div>

          <div className="ann-modal-foot">
            <button type="button" className="secondary" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="primary ann-icon-btn" disabled={saving}>
              <MegaphoneIcon width={16} height={16} />
              <span>
                {saving
                  ? 'Saving…'
                  : editing
                    ? 'Save changes'
                    : form.published
                      ? 'Publish announcement'
                      : 'Save draft'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function AdminAnnouncements({ searchQuery = '' }: { searchQuery?: string }) {
  const [items, setItems] = useState<AnnouncementItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<AnnouncementItem | null>(null);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const res = await api<{ announcements: AnnouncementItem[] }>('/admin/announcements');
      setItems(res.announcements);
    } catch (e) {
      setError(message(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function patch(item: AnnouncementItem, body: Record<string, unknown>, okText: string) {
    if (busyId) return;
    setBusyId(item.id);
    setError('');
    setNotice('');
    try {
      const res = await api<{ announcements: AnnouncementItem[] }>(
        `/admin/announcements/${item.id}`,
        body,
        'PATCH',
      );
      setItems(res.announcements);
      setNotice(okText);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusyId(null);
    }
  }

  async function remove(item: AnnouncementItem) {
    if (busyId) return;
    setBusyId(item.id);
    setError('');
    setNotice('');
    try {
      const res = await api<{ announcements: AnnouncementItem[] }>(
        `/admin/announcements/${item.id}`,
        undefined,
        'DELETE',
      );
      setItems(res.announcements);
      setConfirmDeleteId(null);
      setNotice('Announcement deleted.');
    } catch (e) {
      setError(message(e));
    } finally {
      setBusyId(null);
    }
  }

  const q = searchQuery.trim().toLowerCase();
  const visible = items.filter(
    item =>
      !q ||
      item.title.toLowerCase().includes(q) ||
      item.body.toLowerCase().includes(q) ||
      item.tag.toLowerCase().includes(q),
  );
  const liveCount = items.filter(i => i.published).length;
  const draftCount = items.length - liveCount;
  const pinnedCount = items.filter(i => i.pinned).length;

  return (
    <div className="ann-page">
      <PageHeader
        eyebrow="FEST OFFICE · NOTICES"
        title="Announcements"
        description="Create, edit, pin, publish, hide, or delete notices sent to students, attendees, vendors, and gate staff."
        actions={
          <>
            <button type="button" className="secondary ann-icon-btn" onClick={() => void load()} disabled={loading}>
              <RefreshIcon width={16} height={16} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              className="primary ann-icon-btn"
              onClick={() => {
                setEditing(null);
                setDialogOpen(true);
              }}
            >
              <PlusIcon width={16} height={16} />
              <span>New announcement</span>
            </button>
          </>
        }
      />

      {notice && (
        <p className="ann-status-banner" role="status">
          {notice}
        </p>
      )}
      {error && (
        <div className="error" role="alert">
          <p>{error}</p>
        </div>
      )}

      {loading ? (
        <p role="status">Loading announcements…</p>
      ) : visible.length === 0 ? (
        <EmptyState
          mascot="kulhad"
          title={items.length === 0 ? 'No announcements yet.' : 'No matching announcements.'}
          description={
            items.length === 0
              ? 'Write a notice for students, attendees, vendors, or gate staff — schedule changes, stall alerts, or gate instructions.'
              : 'Try clearing your search query to see every draft and live notice.'
          }
          action={
            items.length === 0 ? (
              <button
                type="button"
                className="primary ann-icon-btn"
                onClick={() => {
                  setEditing(null);
                  setDialogOpen(true);
                }}
              >
                <PlusIcon width={16} height={16} />
                <span>New announcement</span>
              </button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="ann-toolbar">
            <span className="ann-count text-money">
              {liveCount} live · {draftCount} draft · {pinnedCount} pinned
            </span>
          </div>

          <ul className="ann-board" aria-label="Notice board">
            {visible.map(item => {
              const busy = busyId === item.id;
              return (
                <li key={item.id} className={item.pinned ? 'ann-admin-row ann-card-pinned' : 'ann-admin-row'}>
                  <div className="ann-admin-copy">
                    <div className="ann-pills">
                      <span
                        className={
                          item.tone === 'highlight'
                            ? 'ann-tag ann-tag-highlight'
                            : item.tone === 'warning'
                              ? 'ann-tag ann-tag-warning'
                              : 'ann-tag'
                        }
                      >
                        {item.tag}
                      </span>
                      <span className={item.published ? 'ann-tag ann-tag-live' : 'ann-tag ann-tag-draft'}>
                        {item.published ? 'Live' : 'Draft'}
                      </span>
                      {item.pinned && (
                        <span className="ann-tag ann-tag-pinned">
                          <PinIcon width={12} height={12} />
                          Pinned
                        </span>
                      )}
                      {item.targetRoles.map(r => (
                        <span key={r} className="ann-tag ann-tag-audience">
                          {ROLE_LABEL[r]}
                        </span>
                      ))}
                    </div>
                    <h2 className="ann-headline">{item.title}</h2>
                    <p className="ann-body">{item.body}</p>
                    <p className="ann-meta text-money">
                      <span>
                        {item.published
                          ? `Live since ${ist(item.publishedAt ?? item.updatedAt)}`
                          : `Drafted ${ist(item.createdAt)}`}
                      </span>
                      {item.targetPage && <span>· links to {PAGE_LABEL[item.targetPage]}</span>}
                      {item.authorName && <span>· by {item.authorName}</span>}
                    </p>
                  </div>

                  <div className="ann-actions">
                    <button
                      type="button"
                      className="secondary ann-icon-btn"
                      disabled={busy}
                      aria-label={`${item.pinned ? 'Unpin' : 'Pin'} announcement: ${item.title}`}
                      onClick={() =>
                        void patch(
                          item,
                          { pinned: !item.pinned },
                          item.pinned ? 'Announcement unpinned.' : 'Announcement pinned to top.',
                        )
                      }
                    >
                      <PinIcon width={15} height={15} />
                      <span>{item.pinned ? 'Unpin' : 'Pin'}</span>
                    </button>
                    <button
                      type="button"
                      className="secondary ann-icon-btn"
                      disabled={busy}
                      aria-label={`Edit announcement: ${item.title}`}
                      onClick={() => {
                        setEditing(item);
                        setDialogOpen(true);
                      }}
                    >
                      <EditIcon width={15} height={15} />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      className="secondary ann-icon-btn"
                      disabled={busy}
                      aria-label={`${item.published ? 'Hide' : 'Publish'} announcement: ${item.title}`}
                      onClick={() =>
                        void patch(
                          item,
                          { published: !item.published },
                          item.published ? 'Announcement hidden.' : 'Announcement published.',
                        )
                      }
                    >
                      {item.published ? <EyeOffIcon width={15} height={15} /> : <EyeIcon width={15} height={15} />}
                      <span>{item.published ? 'Hide' : 'Publish'}</span>
                    </button>
                    {confirmDeleteId === item.id ? (
                      <span className="ann-confirm-inline">
                        <button
                          type="button"
                          className="secondary ann-icon-btn ann-delete-btn"
                          disabled={busy}
                          onClick={() => void remove(item)}
                        >
                          Confirm delete
                        </button>
                        <button
                          type="button"
                          className="secondary ann-icon-btn"
                          disabled={busy}
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Cancel
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="secondary ann-icon-btn ann-delete-btn"
                        disabled={busy}
                        aria-label={`Delete announcement: ${item.title}`}
                        onClick={() => setConfirmDeleteId(item.id)}
                      >
                        <TrashIcon width={15} height={15} />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {dialogOpen && (
        <AnnouncementDialog
          editing={editing}
          onClose={() => {
            setDialogOpen(false);
            setEditing(null);
          }}
          onSaved={(next, msg) => {
            setItems(next);
            setNotice(msg);
          }}
        />
      )}
    </div>
  );
}
