// Patang, from the candidate-supplied Toon Mela design reference.
interface MascotProps {
  size?: number
  className?: string
  /** Pass a title only when the mascot is the only place the message lives. */
  title?: string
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
      <path
        d="M60 94c0 8-8 10-7 18"
        stroke="var(--ink)"
        strokeWidth="3"
        strokeLinecap="round"
      />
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
      <path
        d="M52 57c3 4 13 4 16 0"
        stroke="var(--ink)"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <circle cx="46.5" cy="57" r="2.6" fill="var(--tomato)" />
      <circle cx="73.5" cy="57" r="2.6" fill="var(--tomato)" />
    </svg>
  )
}

