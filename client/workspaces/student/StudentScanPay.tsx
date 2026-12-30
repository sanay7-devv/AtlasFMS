import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, message, RequestError } from '../../shared/lib/api';
import { showInstant } from '../../shared/lib/booking-time';
import { rupees, toPaise } from '../../shared/lib/money';
import { QRScanner } from '../../shared/components/QRScanner';
import { StatusBadge } from '../../shared/components/ui';
import '../vendor/soundbox.css';

type MenuItemPreview = {
  id: string;
  name: string;
  description: string | null;
  pricePaise: number;
  category: string;
};

type PaymentLineItem = {
  itemName: string;
  unitPricePaise: number;
  quantity: number;
  lineTotalPaise: number;
};

type VerifyResult = {
  vendorName: string;
  vendorCategory?: string;
  vendorZone?: string | null;
  mode: 'static' | 'order';
  lockedAmountPaise: number | null;
  note: string | null;
  expiresAt: string | null;
  menuItems?: MenuItemPreview[];
};

type PayReceipt = {
  paymentId: string;
  verificationCode?: string;
  vendorName: string;
  amountPaise: number;
  note?: string | null;
  items?: PaymentLineItem[];
  balancePaise: number;
};

const QUICK_AMOUNTS = ['20', '50', '100', '200', '500'] as const;

const CATEGORY_LABELS: Record<string, string> = {
  'hot-drinks': 'Hot drinks',
  'cold-drinks': 'Cold drinks',
  snacks: 'Snacks',
  meals: 'Meals',
  sweets: 'Sweets',
  merch: 'Merchandise',
  other: 'Other',
};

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
  const [payMode, setPayMode] = useState<'menu' | 'custom'>('custom');
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [amount, setAmount] = useState('50');
  const [note, setNote] = useState('');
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
    setQuantities({});
    setNote('');
    setReceipt(null);
    setError('');
    attemptIdRef.current = '';
  }

  function updateQty(itemId: string, delta: number) {
    setQuantities(prev => {
      const next = Math.max(0, Math.min(50, (prev[itemId] ?? 0) + delta));
      const copy = { ...prev };
      if (next === 0) delete copy[itemId];
      else copy[itemId] = next;
      return copy;
    });
    setError('');
  }

  async function verifyCode(value: string, keepError = '') {
    const trimmed = value.trim();
    if (!trimmed) {
      setError('Scan a vendor QR or paste a VND1 code first.');
      return;
    }
    setCode(trimmed);
    setPreview(null);
    setReceipt(null);
    setQuantities({});
    attemptIdRef.current = '';

    const hint = codeNamespaceError(trimmed);
    if (hint) {
      setError(hint);
      return;
    }

    setError(keepError);
    setBusy(true);
    try {
      const res = await api<VerifyResult>('/wallet/pay/verify', { code: trimmed });
      setPreview(res);
      attemptIdRef.current = crypto.randomUUID();
      if (res.mode === 'order' && res.lockedAmountPaise) {
        setAmount(String(res.lockedAmountPaise / 100));
        setPayMode('custom');
      } else if (res.menuItems && res.menuItems.length > 0) {
        setPayMode('menu');
      } else {
        setPayMode('custom');
      }
      if (!keepError) setError('');
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  const menuItems = preview?.menuItems ?? [];
  const selectedEntries = menuItems
    .filter(item => (quantities[item.id] ?? 0) > 0)
    .map(item => ({
      item,
      quantity: quantities[item.id]!,
      lineTotalPaise: item.pricePaise * quantities[item.id]!,
    }));
  const selectedCount = selectedEntries.reduce((sum, e) => sum + e.quantity, 0);
  const menuSubtotalPaise = selectedEntries.reduce((sum, e) => sum + e.lineTotalPaise, 0);

  const usingMenu = preview?.mode === 'static' && payMode === 'menu';
  const chargePaise = preview
    ? preview.mode === 'order'
      ? preview.lockedAmountPaise
      : usingMenu
        ? (menuSubtotalPaise > 0 ? menuSubtotalPaise : null)
        : toPaise(amount)
    : null;
  const insufficient = chargePaise !== null && chargePaise > balancePaise;

  async function confirmPay(e: FormEvent) {
    e.preventDefault();
    if (!preview) return;
    if (usingMenu && selectedEntries.length === 0) {
      setError('Select at least one menu item, or switch to Custom amount.');
      return;
    }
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
      const trimmedNote = note.trim();
      const res = await api<PayReceipt>('/wallet/pay/confirm', {
        requestId: attemptIdRef.current,
        code: code.trim(),
        ...(preview.mode === 'static'
          ? usingMenu
            ? {
                items: selectedEntries.map(e => ({
                  itemId: e.item.id,
                  quantity: e.quantity,
                  expectedUnitPricePaise: e.item.pricePaise,
                })),
                ...(trimmedNote ? { note: trimmedNote } : {}),
              }
            : {
                amountPaise: chargePaise,
                ...(trimmedNote ? { note: trimmedNote } : {}),
              }
          : {}),
      });
      setReceipt(res);
      setPreview(null);
      setQuantities({});
      setNote('');
      setCode('');
      attemptIdRef.current = '';
      await onPaid();
    } catch (err) {
      const msg = message(err);
      if (err instanceof RequestError && (err.code === 'PRICE_CHANGED' || err.code === 'ITEM_UNAVAILABLE')) {
        await verifyCode(code, msg);
        return;
      }
      setError(msg);
    } finally {
      setBusy(false);
    }
  }

  const groupedCategories = Array.from(new Set(menuItems.map(i => i.category)));

  return (
    <section className="panel wallet-section scan-pay-card" aria-label="Scan and pay vendor">
      <h2>Scan &amp; pay a stall</h2>
      <p className="muted">
        Scan the vendor&apos;s stall or order QR code to pick items from their menu, add a note, and pay from your wallet.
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
                {preview.mode === 'order'
                  ? 'Locked order QR (single use)'
                  : [preview.vendorCategory, preview.vendorZone].filter(Boolean).join(' · ') || 'Static stall QR'}
                {preview.mode === 'order' && preview.note ? ` · ${preview.note}` : ''}
                {preview.expiresAt ? ` · expires ${showInstant(preview.expiresAt)} IST` : ''}
              </p>
            </div>
            <StatusBadge tone="approved">Verified</StatusBadge>
          </div>

          {preview.mode === 'order' && preview.lockedAmountPaise ? (
            <strong className="soundbox-qr-amount text-money">{rupees(preview.lockedAmountPaise)}</strong>
          ) : (
            <div className="scan-pay-amount-block">
              {menuItems.length > 0 && (
                <div className="booking-days" role="group" aria-label="Payment mode">
                  <button
                    type="button"
                    className="secondary"
                    aria-pressed={payMode === 'menu'}
                    disabled={busy}
                    onClick={() => { setPayMode('menu'); setError(''); }}
                  >
                    Pick from menu ({menuItems.length})
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    aria-pressed={payMode === 'custom'}
                    disabled={busy}
                    onClick={() => { setPayMode('custom'); setError(''); }}
                  >
                    Custom amount
                  </button>
                </div>
              )}

              {usingMenu ? (
                <div className="scan-pay-menu">
                  {groupedCategories.map(cat => (
                    <div key={cat} className="scan-pay-menu-group">
                      <span className="scan-pay-menu-cat">{CATEGORY_LABELS[cat] ?? cat}</span>
                      <div className="scan-pay-menu-list">
                        {menuItems.filter(item => item.category === cat).map(item => {
                          const qty = quantities[item.id] ?? 0;
                          return (
                            <div key={item.id} className={qty > 0 ? 'scan-pay-menu-row selected' : 'scan-pay-menu-row'}>
                              <div className="scan-pay-menu-copy">
                                <strong>{item.name}</strong>
                                {item.description && <small className="muted">{item.description}</small>}
                                <span className="scan-pay-menu-price">{rupees(item.pricePaise)}</span>
                              </div>
                              {qty === 0 ? (
                                <button
                                  type="button"
                                  className="secondary scan-pay-add-btn"
                                  disabled={busy}
                                  aria-label={`Add ${item.name}`}
                                  onClick={() => updateQty(item.id, 1)}
                                >
                                  + Add
                                </button>
                              ) : (
                                <div className="scan-pay-stepper" role="group" aria-label={`Quantity for ${item.name}`}>
                                  <button
                                    type="button"
                                    className="secondary"
                                    disabled={busy}
                                    aria-label={`Remove one ${item.name}`}
                                    onClick={() => updateQty(item.id, -1)}
                                  >
                                    −
                                  </button>
                                  <span aria-live="polite">{qty}</span>
                                  <button
                                    type="button"
                                    className="secondary"
                                    disabled={busy || qty >= 50}
                                    aria-label={`Add one more ${item.name}`}
                                    onClick={() => updateQty(item.id, 1)}
                                  >
                                    +
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}

                  {selectedEntries.length > 0 && (
                    <div className="scan-pay-subtotal">
                      <span>{selectedCount} {selectedCount === 1 ? 'item' : 'items'} selected</span>
                      <strong className="text-money">{rupees(menuSubtotalPaise)}</strong>
                    </div>
                  )}
                </div>
              ) : (
                <>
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
                </>
              )}

              <label>
                Note for the stall (optional)
                <input
                  maxLength={120}
                  value={note}
                  disabled={busy}
                  onChange={e => setNote(e.target.value)}
                  placeholder="e.g. Less sugar, extra chutney"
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
            <button
              type="submit"
              className="primary"
              disabled={busy || insufficient || (usingMenu && selectedEntries.length === 0)}
            >
              {busy
                ? 'Paying…'
                : chargePaise
                  ? `Pay ${rupees(chargePaise)}`
                  : 'Pay now'}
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
          <div className="scan-pay-receipt-head">
            <strong>Paid {rupees(receipt.amountPaise)}!</strong>
            {receipt.verificationCode && (
              <span className="scan-pay-code-pill">#{receipt.verificationCode}</span>
            )}
          </div>
          <span>To {receipt.vendorName} · New balance {rupees(receipt.balancePaise)}</span>
          {receipt.items && receipt.items.length > 0 && (
            <ul className="scan-pay-receipt-items">
              {receipt.items.map((line, idx) => (
                <li key={`${line.itemName}-${idx}`}>
                  {line.quantity}× {line.itemName} · {rupees(line.lineTotalPaise)}
                </li>
              ))}
            </ul>
          )}
          {receipt.note && <small>Note: {receipt.note}</small>}
        </div>
      )}
    </section>
  );
}
