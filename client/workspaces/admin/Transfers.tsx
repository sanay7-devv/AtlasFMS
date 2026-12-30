import { useEffect, useState, type FormEvent } from 'react';
import { toDataURL } from 'qrcode';
import { api, message } from '../../shared/lib/api';
import { showInstant } from '../../shared/lib/booking-time';
import { rupees, toPaise } from '../../shared/lib/money';
import { EmptyState, PageHeader, StatusBadge } from '../../shared/components/ui';
import './admin-pages.css';

type TransferItem = {
  id: string;
  direction: 'sent' | 'received';
  counterpartyName: string;
  amountPaise: number;
  reversedAt: string | null;
  reversalReason: string | null;
  createdAt: string;
};

type AdminTransferItem = {
  id: string;
  senderName: string;
  receiverName: string;
  amountPaise: number;
  reversedAt: string | null;
  reversalReason: string | null;
  createdAt: string;
};

type ReceiveQR = {
  tokenId: string;
  code: string;
  expiresAt: string;
  maxTransferPaise: number;
};

type VerifyPreview = {
  receiverName: string;
  expiresAt: string;
  maxTransferPaise: number;
};

const ist = (iso: string) => showInstant(iso) + ' IST';

export function WalletTransfers({ onBalanceChanged }: { onBalanceChanged: () => Promise<void> }) {
  const [items, setItems] = useState<TransferItem[]>([]);
  const [receive, setReceive] = useState<ReceiveQR | null>(null);
  const [qrImg, setQrImg] = useState('');
  const [code, setCode] = useState('');
  const [preview, setPreview] = useState<VerifyPreview | null>(null);
  const [amount, setAmount] = useState('50');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function loadHistory() {
    try {
      const res = await api<{ items: TransferItem[] }>('/wallet/transfers');
      setItems(res.items);
    } catch {
      setItems([]);
    }
  }

  useEffect(() => {
    void loadHistory();
  }, []);

  async function generateQR() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await api<ReceiveQR>('/wallet/transfers/receive-qr', {});
      setReceive(res);
      const rendered = await toDataURL(res.code, { width: 240, margin: 3, errorCorrectionLevel: 'M' });
      setQrImg(rendered);
      setNotice('Receive QR ready — valid for 5 minutes and single use.');
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  async function previewRecipient(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    setPreview(null);
    try {
      const res = await api<VerifyPreview>('/wallet/transfers/verify', { code: code.trim() });
      setPreview(res);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  async function sendTransfer(e: FormEvent) {
    e.preventDefault();
    const paise = toPaise(amount);
    if (paise === null || paise < 100 || paise > 100_000) {
      setError('Enter a transfer amount between ₹1 and ₹1,000.');
      return;
    }
    if (!preview) {
      setError('Preview the receiver QR code first.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await api<{ transferId: string; receiverName: string; amountPaise: number; balancePaise: number }>(
        '/wallet/transfers/send',
        {
          requestId: crypto.randomUUID(),
          code: code.trim(),
          amountPaise: paise,
          password,
        },
      );
      setNotice(`Sent ${rupees(res.amountPaise)} to ${res.receiverName}.`);
      setCode('');
      setPassword('');
      setPreview(null);
      await Promise.all([loadHistory(), onBalanceChanged()]);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel wallet-section" aria-label="QR wallet transfers">
      <h2>QR peer transfer (max ₹1,000)</h2>
      <p className="muted">
        Send or receive mock wallet balance with any student or outsider. Every outgoing transfer requires your password.
      </p>
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="booking-notice" role="status">{notice}</p>}

      <div className="transfer-grid">
        <div className="transfer-box">
          <h3>Receive money</h3>
          <p className="muted">Generate a single-use QR valid for 5 minutes.</p>
          <button type="button" className="secondary" disabled={busy} onClick={() => void generateQR()}>
            Generate receive QR
          </button>
          {receive && qrImg && (
            <div className="transfer-qr-wrap">
              <img className="coupon-qr" src={qrImg} alt="Receive transfer QR code" width={180} height={180} />
              <small className="muted">Expires {ist(receive.expiresAt)}</small>
              <label>Manual transfer code
                <input readOnly value={receive.code} onFocus={e => e.target.select()} aria-label="Manual transfer code" />
              </label>
            </div>
          )}
        </div>

        <div className="transfer-box">
          <h3>Send money</h3>
          <form onSubmit={e => void previewRecipient(e)}>
            <label>Receiver TRF1 QR code
              <input
                value={code}
                onChange={e => { setCode(e.target.value); setPreview(null); }}
                placeholder="TRF1:..."
                required
              />
            </label>
            <button type="submit" className="secondary" disabled={busy || !code.trim()}>
              Preview recipient
            </button>
          </form>

          {preview && (
            <form onSubmit={e => void sendTransfer(e)} className="transfer-confirm-form">
              <p className="booking-notice">
                Recipient: <strong>{preview.receiverName}</strong> (expires {ist(preview.expiresAt)})
              </p>
              <label>Amount (₹1–₹1,000)
                <input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} required />
              </label>
              <label>Confirm with your password
                <input
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  minLength={12}
                  maxLength={128}
                  autoComplete="current-password"
                  required
                />
              </label>
              <button type="submit" className="primary" disabled={busy}>
                {busy ? 'Sending…' : 'Confirm & send'}
              </button>
            </form>
          )}
        </div>
      </div>

      {items.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Direction</th><th>Peer</th><th>Amount</th><th>Status</th><th>Time (IST)</th></tr>
            </thead>
            <tbody>
              {items.map(t => (
                <tr key={t.id}>
                  <td>{t.direction === 'sent' ? 'Sent' : 'Received'}</td>
                  <td><strong>{t.counterpartyName}</strong></td>
                  <td className="text-money">{rupees(t.amountPaise)}</td>
                  <td>
                    <StatusBadge tone={t.reversedAt ? 'rejected' : 'approved'}>
                      {t.reversedAt ? 'Reversed' : 'Completed'}
                    </StatusBadge>
                  </td>
                  <td>{ist(t.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function AdminTransfers({ searchQuery = '' }: { searchQuery?: string }) {
  const [items, setItems] = useState<AdminTransferItem[] | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reversingId, setReversingId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    setError('');
    try {
      const res = await api<{ items: AdminTransferItem[] }>('/admin/transfers');
      setItems(res.items);
    } catch (e) {
      setError(message(e));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function reverseTransfer(id: string) {
    if (reason.trim().length < 3) {
      setError('Enter a brief reversal reason (at least 3 characters).');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await api<{ amountPaise: number }>('/admin/transfers/' + id + '/reverse', { reason: reason.trim() });
      setNotice(`Reversed ${rupees(res.amountPaise)} safely back to sender.`);
      setReversingId(null);
      setReason('');
      await load();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  const q = searchQuery.trim().toLowerCase();
  const visible = (items ?? []).filter(
    t => !q || t.senderName.toLowerCase().includes(q) || t.receiverName.toLowerCase().includes(q),
  );

  return (
    <div className="admin-page">
      <PageHeader
        eyebrow="ADMIN · TRANSFERS"
        title="Peer wallet transfers"
        description="Monitor inter-wallet QR transfers and safely reverse mistakes without ever pushing a wallet negative."
        actions={<button type="button" className="secondary" onClick={() => void load()}>Refresh</button>}
      />
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="booking-notice" role="status">{notice}</p>}

      {!items ? (
        !error && <p role="status">Loading transfers…</p>
      ) : visible.length === 0 ? (
        <EmptyState title="No transfers yet" description="Completed student and outsider QR transfers will appear here." />
      ) : (
        <section className="panel table-wrap">
          <table>
            <thead>
              <tr><th>Sender</th><th>Receiver</th><th>Amount</th><th>Status</th><th>Time (IST)</th><th>Action</th></tr>
            </thead>
            <tbody>
              {visible.map(t => (
                <tr key={t.id}>
                  <td><strong>{t.senderName}</strong></td>
                  <td>{t.receiverName}</td>
                  <td className="text-money">{rupees(t.amountPaise)}</td>
                  <td>
                    <StatusBadge tone={t.reversedAt ? 'rejected' : 'approved'}>
                      {t.reversedAt ? 'Reversed' : 'Completed'}
                    </StatusBadge>
                    {t.reversalReason && <div><small className="muted">{t.reversalReason}</small></div>}
                  </td>
                  <td>{ist(t.createdAt)}</td>
                  <td>
                    {t.reversedAt ? (
                      <span className="muted">—</span>
                    ) : reversingId === t.id ? (
                      <div className="reverse-inline">
                        <input
                          value={reason}
                          onChange={e => setReason(e.target.value)}
                          placeholder="Reason"
                          aria-label="Reversal reason"
                        />
                        <button type="button" className="primary" disabled={busy} onClick={() => void reverseTransfer(t.id)}>
                          Confirm
                        </button>
                        <button type="button" className="secondary" disabled={busy} onClick={() => { setReversingId(null); setReason(''); }}>
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button type="button" className="secondary" onClick={() => { setReversingId(t.id); setReason(''); }}>
                        Reverse
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
