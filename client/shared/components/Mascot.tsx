// Original Toon Mela mascots, drawn as flat shapes with ink outlines.
// Patang (kite) guides and announces, Dholu (drum) celebrates success,
// Kulhad (clay cup) waits in empty and offline states.

export type MascotName = 'patang' | 'dholu' | 'kulhad';

interface MascotProps {
  size?: number;
  className?: string;
  /** Pass a title only when the mascot is the only place the message lives. */
  title?: string;
}

export function PatangMascot({ size = 96, className, title }: MascotProps) {
  return (
    <svg
      viewBox="0 0 120 120"
      width={size}
      height={size}
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      {title ? <title>{title}</title> : null}
      <path d="M60 94c0 8-8 10-7 18" stroke="var(--ink)" strokeWidth="3" strokeLinecap="round" />
      <path
        d="M56 101l-8-4v8zM56 101l8-4v8z"
        fill="var(--tomato)"
        stroke="var(--ink)"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="M53 110l-7-3.5v7zM53 110l7-3.5v7z"
        fill="var(--tomato)"
        stroke="var(--ink)"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="M60 8 106 50 60 94 14 50Z"
        fill="var(--mustard)"
        stroke="var(--ink)"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="M60 8v23M60 73v21M14 50h24M82 50h24"
        stroke="var(--ink)"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <circle cx="60" cy="52" r="21" fill="var(--surface)" stroke="var(--ink)" strokeWidth="3" />
      <circle cx="52" cy="49" r="2.6" fill="var(--ink)" />
      <circle cx="68" cy="49" r="2.6" fill="var(--ink)" />
      <path d="M52 57c3 4 13 4 16 0" stroke="var(--ink)" strokeWidth="3" strokeLinecap="round" />
      <circle cx="46.5" cy="57" r="2.6" fill="var(--tomato)" />
      <circle cx="73.5" cy="57" r="2.6" fill="var(--tomato)" />
    </svg>
  );
}

export function DholuMascot({ size = 96, className, title }: MascotProps) {
  return (
    <svg
      viewBox="0 0 120 120"
      width={size}
      height={size}
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      {title ? <title>{title}</title> : null}
      <path
        d="M26 42c12-8 56-8 68 0v36c-12 8-56 8-68 0z"
        fill="var(--mustard)"
        stroke="var(--ink)"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="M40 39.5c-4 13-4 27 0 41M80 39.5c4 13 4 27 0 41"
        stroke="var(--ink)"
        strokeWidth="2.5"
        strokeLinecap="round"
        opacity="0.35"
      />
      <ellipse cx="26" cy="60" rx="11" ry="20" fill="var(--surface)" stroke="var(--ink)" strokeWidth="3" />
      <ellipse cx="94" cy="60" rx="11" ry="20" fill="var(--surface)" stroke="var(--ink)" strokeWidth="3" />
      <path
        d="M48 56c2.5-3.5 6-3.5 8.5 0M63.5 56c2.5-3.5 6-3.5 8.5 0"
        stroke="var(--ink)"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path d="M52 65c4 4.5 12 4.5 16 0" stroke="var(--ink)" strokeWidth="3" strokeLinecap="round" />
      <circle cx="44" cy="63" r="2.6" fill="var(--tomato)" />
      <circle cx="76" cy="63" r="2.6" fill="var(--tomato)" />
      <path d="M101 22l3 8M112 30l-7 4M104 14l-1 9" stroke="var(--ink)" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function KulhadMascot({ size = 96, className, title }: MascotProps) {
  return (
    <svg
      viewBox="0 0 120 120"
      width={size}
      height={size}
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      {title ? <title>{title}</title> : null}
      <ellipse cx="60" cy="105" rx="36" ry="7" fill="var(--surface)" stroke="var(--ink)" strokeWidth="3" />
      <path
        d="M32 44h56l-7 48c-.7 6-5 10-11 10H50c-6 0-10.3-4-11-10z"
        fill="var(--tomato)"
        stroke="var(--ink)"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <ellipse cx="60" cy="44" rx="28" ry="8" fill="var(--tomato)" stroke="var(--ink)" strokeWidth="3" />
      <ellipse cx="60" cy="44" rx="19" ry="4" fill="var(--ink)" />
      <circle cx="51" cy="66" r="2.6" fill="var(--ink)" />
      <circle cx="69" cy="66" r="2.6" fill="var(--ink)" />
      <path d="M56 76h8" stroke="var(--ink)" strokeWidth="3" strokeLinecap="round" />
      <circle cx="43" cy="73" r="2.8" fill="var(--mustard)" />
      <circle cx="77" cy="73" r="2.8" fill="var(--mustard)" />
    </svg>
  );
}

export function Mascot({ name, ...props }: MascotProps & { name: MascotName }) {
  if (name === 'dholu') return <DholuMascot {...props} />;
  if (name === 'kulhad') return <KulhadMascot {...props} />;
  return <PatangMascot {...props} />;
}
