import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, message } from './api';
import { showInstant } from './booking-time';
import { rupees, toPaise } from './money';
import { QRScanner } from './QRScanner';
import { StatusBadge } from './ui';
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

const QUICK_AMOUNTS = ['20', '50', '100', '200', '500'] as const;

function codeNamespaceError(value: string): string | null {
  if (/^POC1:/i.test(value)) {
    return 'That is a legacy coupon code (POC1:), not a vendor payment QR (VND1:).';
  }
  if (/^TRF1:/i.test(value)) {
    return 'That is a peer transfer code (TRF1:). Use the QR peer transfer section below.';
  }
  if (/^(PEN1|POS1):/i.test(value)) {
    return 'That is an entry pass QR, not a vendor payment QR (VND1:).';
  }
  return null;
}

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
  const confirmRef = useRef<HTMLFormElement>(null);
  const attemptIdRef = useRef('');

  useEffect(() => {
    if (preview && confirmRef.current) {
      confirmRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [preview]);

  function resetVerification(nextCode = '') {
    setCode(nextCode);
    setPreview(null);
    setReceipt(null);
    setError('');
    attemptIdRef.current = '';
  }

  async function verifyCode(value: string) {
    const trimmed = value.trim();
    if (!trimmed) {
      setError('Scan a vendor QR or paste a VND1 code first.');
      return;
    }
    setCode(trimmed);
    setPreview(null);
    setReceipt(null);
    attemptIdRef.current = '';

    const hint = codeNamespaceError(trimmed);
    if (hint) {
      setError(hint);
      return;
    }

    setError('');
    setBusy(true);
    try {
      const res = await api<VerifyResult>('/wallet/pay/verify', { code: trimmed });
      setPreview(res);
      attemptIdRef.current = crypto.randomUUID();
      if (res.lockedAmountPaise) {
        setAmount(String(res.lockedAmountPaise / 100));
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  const chargePaise = preview
    ? preview.mode === 'order'
      ? preview.lockedAmountPaise
      : toPaise(amount)
    : null;
  const insufficient = chargePaise !== null && chargePaise > balancePaise;

  async function confirmPay(e: FormEvent) {
    e.preventDefault();
    if (!preview) return;
    if (!chargePaise || chargePaise < 100 || chargePaise > 1_000_000) {
      setError('Enter a payment amount between ₹1 and ₹10,000.');
      return;
    }
    if (chargePaise > balancePaise) {
      setError('Not enough mock wallet balance. Top up your wallet first.');
      return;
    }
    if (!attemptIdRef.current) {
      attemptIdRef.current = crypto.randomUUID();
    }
    setBusy(true);
    setError('');
    try {
      const res = await api<PayReceipt>('/wallet/pay/confirm', {
        requestId: attemptIdRef.current,
        code: code.trim(),
        amountPaise: preview.mode === 'static' ? chargePaise : undefined,
      });
      setReceipt(res);
      setPreview(null);
      setCode('');
      attemptIdRef.current = '';
      await onPaid();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel wallet-section scan-pay-card" aria-label="Scan and pay vendor">
      <h2>Scan &amp; pay a stall</h2>
      <p className="muted">
        Scan the vendor&apos;s stall or order QR code with your camera, upload a QR image, or paste the VND1 code to verify before paying.
      </p>

      <QRScanner
        kind="vendor"
        disabled={busy}
        onCode={scanned => void verifyCode(scanned)}
      />

      <form
        className="scan-pay-form"
        onSubmit={e => {
          e.preventDefault();
          void verifyCode(code);
        }}
      >
        <label htmlFor="vendor-pay-code">
          Or paste vendor VND1 code
          <input
            id="vendor-pay-code"
            value={code}
            onChange={e => resetVerification(e.target.value)}
            placeholder="VND1:..."
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="go"
            disabled={busy}
          />
        </label>
        <div className="scan-pay-input-actions">
          <button type="submit" className="secondary" disabled={busy || !code.trim()}>
            {busy && !preview ? 'Verifying…' : 'Verify vendor'}
          </button>
          {(code || preview || error) && (
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => resetVerification('')}
            >
              Clear
            </button>
          )}
        </div>
      </form>

      {error && <p className="error" role="alert">{error}</p>}

      {preview && (
        <form ref={confirmRef} className="scan-pay-confirm" onSubmit={e => void confirmPay(e)}>
          <div className="scan-pay-verified-head">
            <div className="scan-pay-verified-copy">
              <strong>{preview.vendorName}</strong>
              <p className="muted">
                {preview.mode === 'order' ? 'Locked order QR (single use)' : 'Static stall QR — enter amount'}
                {preview.note ? ` · ${preview.note}` : ''}
                {preview.expiresAt ? ` · expires ${showInstant(preview.expiresAt)} IST` : ''}
              </p>
            </div>
            <StatusBadge tone="approved">Verified</StatusBadge>
          </div>
          {preview.mode === 'order' && preview.lockedAmountPaise ? (
            <strong className="soundbox-qr-amount text-money">{rupees(preview.lockedAmountPaise)}</strong>
          ) : (
            <div className="scan-pay-amount-block">
              <div className="preset-row" role="group" aria-label="Quick payment amounts">
                {QUICK_AMOUNTS.map(amt => (
                  <button
                    key={amt}
                    type="button"
                    className="secondary preset-chip"
                    aria-pressed={amount === amt}
                    disabled={busy}
                    onClick={() => {
                      setAmount(amt);
                      setError('');
                    }}
                  >
                    ₹{amt}
                  </button>
                ))}
              </div>
              <label>
                Amount to pay (₹)
                <input
                  inputMode="decimal"
                  value={amount}
                  onChange={e => {
                    setAmount(e.target.value);
                    setError('');
                  }}
                  required
                />
              </label>
            </div>
          )}
          {insufficient && (
            <p className="scan-pay-warning" role="status">
              Insufficient balance ({rupees(balancePaise)} available). Top up first.
            </p>
          )}
          <div className="scan-pay-confirm-actions">
            <button type="submit" className="primary" disabled={busy || insufficient}>
              {busy ? 'Paying…' : 'Pay now'}
            </button>
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => resetVerification('')}
            >
              Change vendor
            </button>
          </div>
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
