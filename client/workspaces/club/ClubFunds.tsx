import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { api, message } from '../../shared/lib/api';
import { UploadIcon } from '../../shared/components/icons';
import './club.css';

type FundRequest = {
  id: string;
  clubName: string;
  title: string;
  category: string;
  purpose: string;
  requestedPaise: number;
  approvedPaise: number | null;
  maxAllowedPaise: number | null;
  billedPaise: number;
  status: 'pending' | 'approved' | 'rejected' | 'disbursed';
  adminNote: string | null;
  createdAt: string;
};

type Bill = {
  id: string;
  fundRequestId: string;
  fundTitle: string;
  vendorName: string;
  billNumber: string | null;
  billDate: string;
  description: string;
  amountPaise: number;
  receiptMime: string;
  withinMargin: boolean;
  status: 'submitted' | 'approved' | 'rejected' | 'reimbursed';
  adminNote: string | null;
  createdAt: string;
};

const inr = (paise: number) =>
  '₹' + (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

async function readReceiptFile(file: File): Promise<string> {
  if (file.type === 'application/pdf') {
    if (file.size > 1024 * 1024) throw new Error('PDF receipt must be under 1 MB.');
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Could not read PDF file.'));
      reader.readAsDataURL(file);
    });
  }
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('Attach a PNG, JPEG, WebP image, or PDF receipt.');
  }
  if (file.size <= 900 * 1024) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Could not read image file.'));
      reader.readAsDataURL(file);
    });
  }
  // Auto-resize large photos to fit comfortably under 1 MB.
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image.'));
      el.src = url;
    });
    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image resizing unavailable.');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const out = canvas.toDataURL('image/jpeg', 0.82);
    if (out.length > 1_400_000) throw new Error('Image is still too large after resizing. Try a smaller file.');
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function ClubFunds({ clubName }: { clubName: string }) {
  const [requests, setRequests] = useState<FundRequest[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [totals, setTotals] = useState({ requestedPaise: 0, approvedPaise: 0, disbursedPaise: 0, billedPaise: 0 });
  const [marginPct, setMarginPct] = useState(10);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Fund request form
  const [fundTitle, setFundTitle] = useState('');
  const [fundCategory, setFundCategory] = useState('production');
  const [fundRupees, setFundRupees] = useState('');
  const [fundPurpose, setFundPurpose] = useState('');
  const [fundSaving, setFundSaving] = useState(false);

  // Bill form
  const fileRef = useRef<HTMLInputElement>(null);
  const [selectedFundId, setSelectedFundId] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [billNumber, setBillNumber] = useState('');
  const [billDate, setBillDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [billRupees, setBillRupees] = useState('');
  const [billDesc, setBillDesc] = useState('');
  const [receiptDataUrl, setReceiptDataUrl] = useState('');
  const [receiptName, setReceiptName] = useState('');
  const [billSaving, setBillSaving] = useState(false);

  // Receipt viewer
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [viewReceipt, setViewReceipt] = useState<{ mime: string; dataUrl: string; vendorName: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [fRes, bRes] = await Promise.all([
        api<{ requests: FundRequest[]; totals: typeof totals; safeMarginPercent: number }>('/funds'),
        api<{ bills: Bill[] }>('/reimbursements'),
      ]);
      setRequests(fRes.requests);
      setTotals(fRes.totals);
      setMarginPct(fRes.safeMarginPercent);
      setBills(bRes.bills);
      const firstEligible = fRes.requests.find(r => r.status === 'approved' || r.status === 'disbursed');
      setSelectedFundId(prev => prev || firstEligible?.id || '');
    } catch (err) {
      setError(message(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const eligibleFunds = requests.filter(r => r.status === 'approved' || r.status === 'disbursed');
  const activeFund = eligibleFunds.find(r => r.id === selectedFundId) ?? null;
  const billPaise = Math.round(Number(billRupees || 0) * 100);
  const projectedTotal = activeFund ? activeFund.billedPaise + (Number.isFinite(billPaise) ? billPaise : 0) : 0;
  const inMargin = activeFund && activeFund.approvedPaise !== null && activeFund.maxAllowedPaise !== null
    && projectedTotal > activeFund.approvedPaise && projectedTotal <= activeFund.maxAllowedPaise;
  const overMargin = activeFund && activeFund.maxAllowedPaise !== null && projectedTotal > activeFund.maxAllowedPaise;

  async function submitFund(e: FormEvent) {
    e.preventDefault();
    if (fundSaving) return;
    setError('');
    setNotice('');
    const paise = Math.round(Number(fundRupees) * 100);
    if (!Number.isFinite(paise) || paise < 100) {
      setError('Enter a valid amount of at least ₹1.');
      return;
    }
    setFundSaving(true);
    try {
      await api('/funds', {
        id: crypto.randomUUID(),
        title: fundTitle.trim(),
        category: fundCategory,
        purpose: fundPurpose.trim(),
        requestedPaise: paise,
      });
      setFundTitle('');
      setFundRupees('');
      setFundPurpose('');
      setNotice('Fund request submitted for admin approval.');
      await load();
    } catch (err) {
      setError(message(err));
    } finally {
      setFundSaving(false);
    }
  }

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      const dataUrl = await readReceiptFile(file);
      setReceiptDataUrl(dataUrl);
      setReceiptName(file.name);
    } catch (err) {
      setError(message(err));
    }
  }

  async function submitBill(e: FormEvent) {
    e.preventDefault();
    if (billSaving) return;
    setError('');
    setNotice('');
    if (!selectedFundId) {
      setError('Select an approved fund request first.');
      return;
    }
    if (!receiptDataUrl) {
      setError('Attach a PNG, JPEG, WebP image or PDF receipt.');
      return;
    }
    if (!Number.isFinite(billPaise) || billPaise < 100) {
      setError('Enter a valid bill amount of at least ₹1.');
      return;
    }
    setBillSaving(true);
    try {
      const res = await api<{ withinMargin: boolean }>('/reimbursements', {
        id: crypto.randomUUID(),
        fundRequestId: selectedFundId,
        vendorName: vendorName.trim(),
        billNumber: billNumber.trim() || undefined,
        billDate,
        description: billDesc.trim(),
        amountPaise: billPaise,
        receiptDataUrl,
      });
      setVendorName('');
      setBillNumber('');
      setBillRupees('');
      setBillDesc('');
      setReceiptDataUrl('');
      setReceiptName('');
      setNotice(
        res.withinMargin
          ? `Bill submitted within the ${marginPct}% safe margin. Admin will review the variance.`
          : 'Reimbursement bill submitted for admin review.',
      );
      await load();
    } catch (err) {
      setError(message(err));
    } finally {
      setBillSaving(false);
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

  return (
    <div className="club-page">
      <header className="club-header">
        <div>
          <p className="club-eyebrow">Finance · {clubName}</p>
          <h1>Funds &amp; reimbursement bills</h1>
          <p>
            Request event funds first. Once approved, submit bills against that fund request (up to a {marginPct}% safe margin above approved budget).
          </p>
        </div>
      </header>

      {error && <p className="error" role="alert">{error}</p>}
      {notice && <div className="settings-alert" data-tone="success" role="status">{notice}</div>}

      <div className="club-stat-grid">
        <div className="club-stat-card"><small>Total requested</small><strong>{inr(totals.requestedPaise)}</strong></div>
        <div className="club-stat-card"><small>Approved funds</small><strong>{inr(totals.approvedPaise)}</strong></div>
        <div className="club-stat-card"><small>Disbursed</small><strong>{inr(totals.disbursedPaise)}</strong></div>
        <div className="club-stat-card"><small>Bills submitted</small><strong>{inr(totals.billedPaise)}</strong></div>
      </div>

      {/* Request Funds */}
      <form className="club-card" onSubmit={e => void submitFund(e)}>
        <h2>Request funds</h2>
        <div className="club-form-grid">
          <label className="club-field">
            Title
            <input required maxLength={120} value={fundTitle} onChange={e => setFundTitle(e.target.value)} placeholder="e.g. Sound system rental" />
          </label>
          <label className="club-field">
            Category
            <select value={fundCategory} onChange={e => setFundCategory(e.target.value)}>
              <option value="production">Production</option>
              <option value="equipment">Equipment</option>
              <option value="logistics">Logistics</option>
              <option value="hospitality">Hospitality</option>
              <option value="publicity">Publicity</option>
              <option value="other">Other</option>
            </select>
          </label>
          <label className="club-field">
            Requested amount (₹)
            <input type="number" min={1} step="0.01" required value={fundRupees} onChange={e => setFundRupees(e.target.value)} placeholder="2500.00" />
          </label>
          <label className="club-field">
            Purpose / breakdown
            <input required maxLength={1000} value={fundPurpose} onChange={e => setFundPurpose(e.target.value)} placeholder="What this budget covers" />
          </label>
        </div>
        <div className="settings-actions">
          <button type="submit" className="primary settings-btn-inline" disabled={fundSaving}>
            {fundSaving ? 'Submitting...' : 'Submit fund request'}
          </button>
        </div>
      </form>

      {/* Submit Reimbursement Bill */}
      <form className="club-card" onSubmit={e => void submitBill(e)}>
        <h2>Submit reimbursement bill</h2>
        {eligibleFunds.length === 0 ? (
          <div className="settings-alert" data-tone="info">
            Bills can only be submitted after an admin approves a fund request. Submit a fund request above first.
          </div>
        ) : (
          <>
            <div className="club-form-grid">
              <label className="club-field">
                Approved fund request
                <select value={selectedFundId} onChange={e => setSelectedFundId(e.target.value)} required>
                  {eligibleFunds.map(f => (
                    <option key={f.id} value={f.id}>
                      {f.title} (Approved {inr(f.approvedPaise ?? 0)} · Max w/ margin {inr(f.maxAllowedPaise ?? 0)})
                    </option>
                  ))}
                </select>
              </label>
              <label className="club-field">
                Bill amount (₹)
                <input type="number" min={1} step="0.01" required value={billRupees} onChange={e => setBillRupees(e.target.value)} placeholder="1200.00" />
              </label>
              <label className="club-field">
                Vendor name
                <input required maxLength={120} value={vendorName} onChange={e => setVendorName(e.target.value)} placeholder="Shop / supplier name" />
              </label>
              <label className="club-field">
                Bill number (optional)
                <input maxLength={60} value={billNumber} onChange={e => setBillNumber(e.target.value)} placeholder="INV-001" />
              </label>
              <label className="club-field">
                Bill date
                <input type="date" required value={billDate} onChange={e => setBillDate(e.target.value)} />
              </label>
              <label className="club-field">
                Receipt file (PNG, JPEG, WebP, or PDF · max 1 MB)
                <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,application/pdf" onChange={e => void handleFileChange(e)} hidden />
                <button type="button" className="secondary settings-btn-inline" onClick={() => fileRef.current?.click()}>
                  <UploadIcon width={16} height={16} />
                  {receiptName ? `Selected: ${receiptName}` : 'Upload receipt'}
                </button>
              </label>
            </div>

            {activeFund && (
              <div
                className="settings-alert"
                data-tone={overMargin ? 'error' : inMargin ? 'info' : 'success'}
                role="status"
              >
                {overMargin
                  ? `Exceeds the ${marginPct}% safe margin cap (${inr(activeFund.maxAllowedPaise ?? 0)}). Reduce amount or request additional funds.`
                  : inMargin
                    ? `Within the ${marginPct}% safe margin (${inr(projectedTotal)} vs ${inr(activeFund.approvedPaise ?? 0)} approved). Will be flagged for admin review.`
                    : `Budget remaining: ${inr(Math.max(0, (activeFund.approvedPaise ?? 0) - activeFund.billedPaise))} approved (up to ${inr(Math.max(0, (activeFund.maxAllowedPaise ?? 0) - activeFund.billedPaise))} with ${marginPct}% margin).`}
              </div>
            )}

            <label className="club-field">
              Notes / description (optional)
              <input maxLength={500} value={billDesc} onChange={e => setBillDesc(e.target.value)} placeholder="Items purchased on this bill" />
            </label>

            <div className="settings-actions">
              <button type="submit" className="primary settings-btn-inline" disabled={billSaving || Boolean(overMargin)}>
                {billSaving ? 'Submitting bill...' : 'Submit bill'}
              </button>
            </div>
          </>
        )}
      </form>

      {/* Lists */}
      <section className="club-card">
        <h2>Your fund requests</h2>
        {loading ? (
          <p role="status" className="muted">Loading fund requests...</p>
        ) : requests.length === 0 ? (
          <p className="muted">No fund requests yet.</p>
        ) : (
          <ul className="club-list">
            {requests.map(r => (
              <li key={r.id} className="club-list-row">
                <div className="club-list-copy">
                  <strong>{r.title} · {inr(r.requestedPaise)}</strong>
                  <small>
                    {r.category} · {r.purpose}
                    {r.approvedPaise !== null ? ` · Approved ${inr(r.approvedPaise)} · Billed ${inr(r.billedPaise)}` : ''}
                    {r.adminNote ? ` · Note: ${r.adminNote}` : ''}
                  </small>
                </div>
                <span className="club-badge" data-status={r.status}>{r.status}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="club-card">
        <h2>Submitted reimbursement bills</h2>
        {loading ? (
          <p role="status" className="muted">Loading bills...</p>
        ) : bills.length === 0 ? (
          <p className="muted">No bills submitted yet.</p>
        ) : (
          <ul className="club-list">
            {bills.map(b => (
              <li key={b.id} className="club-list-row">
                <div className="club-list-copy">
                  <strong>{b.vendorName} · {inr(b.amountPaise)}</strong>
                  <small>
                    Fund: {b.fundTitle} · Date: {b.billDate}
                    {b.billNumber ? ` · #${b.billNumber}` : ''}
                    {b.adminNote ? ` · Note: ${b.adminNote}` : ''}
                  </small>
                </div>
                <div className="settings-actions">
                  {b.withinMargin && <span className="club-badge" data-margin="true">Within 10% margin</span>}
                  <span className="club-badge" data-status={b.status}>{b.status}</span>
                  <button type="button" className="secondary settings-btn-inline" onClick={() => void openReceipt(b.id)}>
                    View receipt
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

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
