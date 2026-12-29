import { useState, type FormEvent } from 'react';
import { api, message } from './api';
import { showInstant } from './booking-time';
import { rupees, toPaise } from './money';
import { QRScanner } from './QRScanner';
import './soundbox.css';

type VerifyResult = {
  vendorName: string;
  mode: 'static' | 'order';
  lockedAmountPaise: number | null;
  note: string | null;
  expiresAt: string | null;
};

type PayReceipt = {
  paymentId: string;
  vendorName: string;
  amountPaise: number;
  balancePaise: number;
};

export function StudentScanPay({
  balancePaise,
  onPaid,
}: {
  balancePaise: number;
  onPaid: () => Promise<void>;
}) {
  const [code, setCode] = useState('');
  const [preview, setPreview] = useState<VerifyResult | null>(null);
  const [amount, setAmount] = useState('50');
  const [receipt, setReceipt] = useState<PayReceipt | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function verifyCode(value: string) {
    const trimmed = value.trim();
    if (!trimmed) return;
    setCode(trimmed);
    setPreview(null);
    setReceipt(null);
    setError('');
    setBusy(true);
    try {
      const res = await api<VerifyResult>('/wallet/pay/verify', { code: trimmed });
      setPreview(res);
      if (res.lockedAmountPaise) {
        setAmount(String(res.lockedAmountPaise / 100));
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  async function confirmPay(e: FormEvent) {
    e.preventDefault();
    if (!preview) return;
    const chargePaise = preview.mode === 'order' ? preview.lockedAmountPaise : toPaise(amount);
    if (!chargePaise || chargePaise < 100 || chargePaise > 1_000_000) {
      setError('Enter a payment amount between ₹1 and ₹10,000.');
      return;
    }
    if (chargePaise > balancePaise) {
      setError('Not enough mock wallet balance. Top up your wallet first.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await api<PayReceipt>('/wallet/pay/confirm', {
        requestId: crypto.randomUUID(),
        code: code.trim(),
        amountPaise: preview.mode === 'static' ? chargePaise : undefined,
      });
      setReceipt(res);
      setPreview(null);
      setCode('');
      await onPaid();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel wallet-section" aria-label="Scan and pay vendor">
      <h2>Scan &amp; pay a stall</h2>
      <p className="muted">
        Scan the vendor&apos;s stall or order QR code with your camera, review the amount, and pay straight from your wallet.
      </p>

      <QRScanner
        kind="coupon"
        disabled={busy}
        onCode={scanned => void verifyCode(scanned)}
      />

      <form onSubmit={e => { e.preventDefault(); void verifyCode(code); }}>
        <label>Or paste vendor VND1 code
          <input
            value={code}
            onChange={e => { setCode(e.target.value); setPreview(null); setReceipt(null); }}
            placeholder="VND1:..."
          />
        </label>
        <button type="submit" className="secondary" disabled={busy || !code.trim()}>
          {busy ? 'Checking…' : 'Review vendor QR'}
        </button>
      </form>

      {error && <p className="error" role="alert">{error}</p>}

      {preview && (
        <form className="scan-pay-confirm" onSubmit={e => void confirmPay(e)}>
          <div>
            <strong>{preview.vendorName}</strong>
            <p className="muted">
              {preview.mode === 'order' ? 'Locked order QR (single use)' : 'Static stall QR — enter amount'}
              {preview.note ? ` · ${preview.note}` : ''}
              {preview.expiresAt ? ` · expires ${showInstant(preview.expiresAt)} IST` : ''}
            </p>
          </div>
          {preview.mode === 'order' && preview.lockedAmountPaise ? (
            <strong className="soundbox-qr-amount text-money">{rupees(preview.lockedAmountPaise)}</strong>
          ) : (
            <label>Amount to pay (₹)
              <input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} required />
            </label>
          )}
          <button type="submit" className="primary" disabled={busy}>
            {busy ? 'Paying…' : 'Pay now'}
          </button>
        </form>
      )}

      {receipt && (
        <div className="scan-pay-receipt" role="status">
          <strong>Paid {rupees(receipt.amountPaise)}!</strong>
          <span>To {receipt.vendorName} · New balance {rupees(receipt.balancePaise)}</span>
        </div>
      )}
    </section>
  );
}
