import type { ReactNode } from 'react';
import { Mascot, type MascotName } from './Mascot';

export type StatusTone =
  | 'approved'
  | 'pending'
  | 'rejected'
  | 'cancelled'
  | 'used'
  | 'revoked'
  | 'expired';

const symbols: Record<StatusTone, string> = {
  approved: '✓',
  pending: '◷',
  rejected: '!',
  cancelled: '–',
  used: '✓',
  revoked: '×',
  expired: '○',
};

/** Presentational only: callers supply actual server-derived status and label. */
export function StatusBadge({ tone, children }: { tone: StatusTone; children: ReactNode }) {
  return (
    <span className={'booking-status ' + tone}>
      <span className="status-symbol" aria-hidden="true">{symbols[tone]}</span>
      <span>{children}</span>
    </span>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div className="page-header-copy">
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {description && <p className="lead">{description}</p>}
      </div>
      {actions && <div className="page-header-actions">{actions}</div>}
    </header>
  );
}

export function MetricCard({
  label,
  value,
  hint,
  tone = 'default',
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  tone?: 'default' | 'accent' | 'mustard' | 'success' | 'danger';
}) {
  return (
    <article className={'metric-card metric-tone-' + tone}>
      <span className="metric-label">{label}</span>
      <strong className="metric-value text-money">{value}</strong>
      {hint && <small className="metric-hint">{hint}</small>}
    </article>
  );
}

export function EmptyState({
  mascot = 'kulhad',
  title,
  description,
  action,
}: {
  mascot?: MascotName;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state" role="status">
      <Mascot name={mascot} size={84} className="empty-state-mascot" />
      <h2>{title}</h2>
      {description && <p className="muted">{description}</p>}
      {action && <div className="empty-state-action">{action}</div>}
    </div>
  );
}

export function TicketStub({
  railLabel = 'Admit one',
  children,
  rail,
  stamp,
  className,
}: {
  railLabel?: string;
  children: ReactNode;
  rail?: ReactNode;
  stamp?: string;
  className?: string;
}) {
  return (
    <article className={className ? 'ticket-stub ' + className : 'ticket-stub'}>
      <div className="ticket-stub-body">
        {children}
        {stamp && <span className="ticket-stamp">{stamp}</span>}
      </div>
      <div className="ticket-stub-rail">
        {rail ?? <span className="ticket-rail-label">{railLabel}</span>}
      </div>
    </article>
  );
}
