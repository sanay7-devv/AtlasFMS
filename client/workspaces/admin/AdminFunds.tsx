import { useCallback, useEffect, useRef, useState } from 'react';
import { api, message } from '../../shared/lib/api';
import { RefreshIcon } from '../../shared/components/icons';
import '../club/club.css';

type FundRequest = {
  id: string;
  clubName: string;
  title: string;
  category: string;
  purpose: string;
  requestedPaise: number;
  approvedPaise: number | null;
  billedPaise: number;
  status: 'pending' | 'approved' | 'rejected' | 'disbursed';
  adminNote: string | null;
  requestedByName: string;
  decidedByName: string | null;
};

type Bill = {
  id: string;
  clubName: string;
  fundTitle: string;
  fundApprovedPaise: number;
  vendorName: string;
  billNumber: string | null;
  billDate: string;
  description: string;
  amountPaise: number;
  receiptMime: string;
  withinMargin: boolean;
  status: 'submitted' | 'approved' | 'rejected' | 'reimbursed';
  adminNote: string | null;
  submittedByName: string;
  decidedByName: string | null;
};

const inr = (paise: number) =>
  '₹' + (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function AdminFunds() {
  const [requests, setRequests] = useState<FundRequest[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [totals, setTotals] = useState({ requestedPaise: 0, approvedPaise: 0, disbursedPaise: 0, billedPaise: 0 });
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [tab, setTab] = useState<'funds' | 'bills'>('funds');

  const dialogRef = useRef<HTMLDialogElement>(null);
  const [viewReceipt, setViewReceipt] = useState<{ mime: string; dataUrl: string; vendorName: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [fRes, bRes] = await Promise.all([
        api<{ requests: FundRequest[]; totals: typeof totals }>('/funds'),
        api<{ bills: Bill[] }>('/reimbursements'),
      ]);
      setRequests(fRes.requests);
      setTotals(fRes.totals);
      setBills(bRes.bills);
    } catch (err) {
      setError(message(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function decideFund(r: FundRequest, decision: 'approve' | 'reject' | 'disburse') {
    setError('');
    setNotice('');
    let body: Record<string, unknown> = { decision };
    if (decision === 'approve') {
      const entered = window.prompt(`Approved amount in ₹ for "${r.title}" (${r.clubName}):`, String((r.requestedPaise / 100).toFixed(2)));
      if (entered === null) return;
      const paise = Math.round(Number(entered) * 100);
      if (!Number.isFinite(paise) || paise < 100) {
        setError('Enter a valid amount of at least ₹1.');
        return;
      }
      body = { decision, approvedPaise: paise };
    } else if (decision === 'reject') {
      const reason = window.prompt(`Rejection reason for "${r.title}":`);
      if (!reason?.trim()) return;
      body = { decision, adminNote: reason.trim() };
    }
    setBusyId(r.id);
    try {
      await api(`/funds/${r.id}/decision`, body);
      setNotice(`Fund request ${decision === 'disburse' ? 'marked disbursed' : decision + 'd'}.`);
      await load();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusyId(null);
    }
  }

  async function decideBill(b: Bill, decision: 'approve' | 'reject' | 'reimburse') {
    setError('');
    setNotice('');
    let body: Record<string, unknown> = { decision };
    if (decision === 'reject') {
      const reason = window.prompt(`Rejection reason for bill from "${b.vendorName}" (${b.clubName}):`);
      if (!reason?.trim()) return;
      body = { decision, adminNote: reason.trim() };
    }
    setBusyId(b.id);
    try {
      await api(`/reimbursements/${b.id}/decision`, body);
      setNotice(`Bill ${decision === 'reimburse' ? 'marked reimbursed' : decision + 'd'}.`);
      await load();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusyId(null);
    }
  }

  async function openReceipt(id: string) {
    try {
      const res = await api<{ mime: string; dataUrl: string; vendorName: string }>(`/reimbursements/${id}/receipt`);
      setViewReceipt(res);
      dialogRef.current?.showModal();
    } catch (err) {
      setError(message(err));
    }
  }

  const pendingFunds = requests.filter(r => r.status === 'pending').length;
  const pendingBills = bills.filter(b => b.status === 'submitted').length;

  return (
    <div className="club-page">
      <header className="club-header">
        <div>
          <p className="club-eyebrow">ADMIN FINANCE</p>
          <h1>Club funds &amp; reimbursements</h1>
          <p>Review fund requests and reimbursement bills across all clubs. Every decision is audited under your admin login.</p>
        </div>
        <button type="button" className="secondary settings-btn-inline" onClick={() => void load()} disabled={loading}>
          <RefreshIcon width={16} height={16} />
          Refresh
        </button>
      </header>

      {error && <p className="error" role="alert">{error}</p>}
      {notice && <div className="settings-alert" data-tone="success" role="status">{notice}</div>}

      <div className="club-stat-grid">
        <div className="club-stat-card"><small>Pending funds</small><strong>{pendingFunds}</strong></div>
        <div className="club-stat-card"><small>Approved funds</small><strong>{inr(totals.approvedPaise)}</strong></div>
        <div className="club-stat-card"><small>Pending bills</small><strong>{pendingBills}</strong></div>
        <div className="club-stat-card"><small>Total billed</small><strong>{inr(totals.billedPaise)}</strong></div>
      </div>

      <div className="tt-mode-tabs" role="group" aria-label="Finance queue">
        <button type="button" className="tt-mode-tab" aria-pressed={tab === 'funds'} onClick={() => setTab('funds')}>
          Fund requests ({requests.length})
        </button>
        <button type="button" className="tt-mode-tab" aria-pressed={tab === 'bills'} onClick={() => setTab('bills')}>
          Reimbursement bills ({bills.length})
        </button>
      </div>

      {tab === 'funds' ? (
        <section className="club-card">
          <h2>Fund requests</h2>
          {loading ? (
            <p role="status" className="muted">Loading fund requests...</p>
          ) : requests.length === 0 ? (
            <p className="muted">No fund requests submitted yet.</p>
          ) : (
            <ul className="club-list">
              {requests.map(r => (
                <li key={r.id} className="club-list-row">
                  <div className="club-list-copy">
                    <strong>{r.clubName} · {r.title} ({inr(r.requestedPaise)})</strong>
                    <small>
                      {r.category} · {r.purpose} · Requested by {r.requestedByName}
                      {r.approvedPaise !== null ? ` · Approved ${inr(r.approvedPaise)} · Billed ${inr(r.billedPaise)}` : ''}
                      {r.decidedByName ? ` · Decided by ${r.decidedByName}` : ''}
                      {r.adminNote ? ` · Note: ${r.adminNote}` : ''}
                    </small>
                  </div>
                  <div className="settings-actions">
                    <span className="club-badge" data-status={r.status}>{r.status}</span>
                    {r.status === 'pending' && (
                      <>
                        <button type="button" className="primary settings-btn-inline" disabled={busyId === r.id} onClick={() => void decideFund(r, 'approve')}>Approve</button>
                        <button type="button" className="secondary settings-btn-inline" disabled={busyId === r.id} onClick={() => void decideFund(r, 'reject')}>Reject</button>
                      </>
                    )}
                    {r.status === 'approved' && (
                      <button type="button" className="primary settings-btn-inline" disabled={busyId === r.id} onClick={() => void decideFund(r, 'disburse')}>Mark disbursed</button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <section className="club-card">
          <h2>Reimbursement bills</h2>
          {loading ? (
            <p role="status" className="muted">Loading reimbursement bills...</p>
          ) : bills.length === 0 ? (
            <p className="muted">No reimbursement bills submitted yet.</p>
          ) : (
            <ul className="club-list">
              {bills.map(b => (
                <li key={b.id} className="club-list-row">
                  <div className="club-list-copy">
                    <strong>{b.clubName} · {b.vendorName} ({inr(b.amountPaise)})</strong>
                    <small>
                      Fund: {b.fundTitle} (approved {inr(b.fundApprovedPaise)}) · Date: {b.billDate} · By {b.submittedByName}
                      {b.decidedByName ? ` · Decided by ${b.decidedByName}` : ''}
                      {b.adminNote ? ` · Note: ${b.adminNote}` : ''}
                    </small>
                  </div>
                  <div className="settings-actions">
                    {b.withinMargin && <span className="club-badge" data-margin="true">Within 10% margin</span>}
                    <span className="club-badge" data-status={b.status}>{b.status}</span>
                    <button type="button" className="secondary settings-btn-inline" onClick={() => void openReceipt(b.id)}>View receipt</button>
                    {b.status === 'submitted' && (
                      <>
                        <button type="button" className="primary settings-btn-inline" disabled={busyId === b.id} onClick={() => void decideBill(b, 'approve')}>Approve</button>
                        <button type="button" className="secondary settings-btn-inline" disabled={busyId === b.id} onClick={() => void decideBill(b, 'reject')}>Reject</button>
                      </>
                    )}
                    {b.status === 'approved' && (
                      <button type="button" className="primary settings-btn-inline" disabled={busyId === b.id} onClick={() => void decideBill(b, 'reimburse')}>Mark reimbursed</button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <dialog ref={dialogRef} className="club-receipt-dialog">
        <div className="settings-section-head">
          <h2>Receipt · {viewReceipt?.vendorName}</h2>
          <button type="button" className="secondary settings-btn-inline" onClick={() => dialogRef.current?.close()}>Close</button>
        </div>
        {viewReceipt && (
          viewReceipt.mime === 'application/pdf' ? (
            <iframe className="club-receipt-pdf" src={viewReceipt.dataUrl} title="Receipt PDF" />
          ) : (
            <img className="club-receipt-img" src={viewReceipt.dataUrl} alt={`Receipt from ${viewReceipt.vendorName}`} />
          )
        )}
      </dialog>
    </div>
  );
}
