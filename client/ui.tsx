import type { ReactNode } from 'react';

type StatusTone = 'approved' | 'pending' | 'rejected';
const symbols: Record<StatusTone, string> = { approved: '✓', pending: '◷', rejected: '!' };

/** Presentational only: callers supply actual server-derived status and label. */
export function StatusBadge({ tone, children }: { tone: StatusTone; children: ReactNode }) {
  return <span className={'booking-status ' + tone}><span className="status-symbol" aria-hidden="true">{symbols[tone]}</span><span>{children}</span></span>;
}
