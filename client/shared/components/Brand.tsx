export const ATLAS_FULL_FORM = 'Access, Transactions, Logistics, Administration & Scheduling';

function KiteMark() {
  return (
    <svg
      className="brand-kite"
      viewBox="0 0 32 32"
      width="32"
      height="32"
      aria-hidden="true"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="M16 2 29 14 16 27 3 14Z"
        fill="var(--mustard)"
        stroke="var(--ink)"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="M16 2v8M16 19v8M3 14h6M23 14h6"
        stroke="var(--ink)"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path d="M16 27c0 2-2 2.5-2 4" stroke="var(--ink)" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function Brand({ showFullForm = false }: { showFullForm?: boolean }) {
  return (
    <div className={showFullForm ? 'brand brand-with-tagline' : 'brand'}>
      <KiteMark />
      <span className="brand-mark" aria-hidden="true">A</span>
      <span className="brand-copy">
        <span className="brand-name">ATLAS</span>
        {showFullForm && <small className="brand-tagline">{ATLAS_FULL_FORM}</small>}
      </span>
    </div>
  );
}
