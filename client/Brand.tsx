export const ATLAS_FULL_FORM = 'Access, Transactions, Logistics, Administration & Scheduling';

export function Brand({ showFullForm = false }: { showFullForm?: boolean }) {
  return (
    <div className={showFullForm ? 'brand brand-with-tagline' : 'brand'}>
      <span className="brand-mark" aria-hidden="true">A</span>
      <span className="brand-copy">
        <span className="brand-name">ATLAS</span>
        {showFullForm && <small className="brand-tagline">{ATLAS_FULL_FORM}</small>}
      </span>
    </div>
  );
}
