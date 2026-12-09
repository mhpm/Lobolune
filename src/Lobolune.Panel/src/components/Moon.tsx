interface MoonProps {
  /** Fracción iluminada, de 0 (luna nueva) a 1 (luna llena). */
  fraction: number
  size?: number
  className?: string
  title?: string
}

/**
 * Luna creciente dibujada con SVG: la parte iluminada crece de derecha a izquierda.
 * La terminadora es un arco elíptico cuyo radio horizontal es r·|1 − 2f|.
 */
export function Moon({ fraction, size = 56, className, title }: MoonProps) {
  const f = Math.min(1, Math.max(0, fraction))
  const r = 20
  const c = 24
  const rx = Math.abs(1 - 2 * f) * r
  const sweep = f > 0.5 ? 1 : 0
  const lit = `M ${c} ${c - r} A ${r} ${r} 0 0 1 ${c} ${c + r} A ${rx} ${r} 0 0 ${sweep} ${c} ${c - r} Z`

  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      role="img"
      aria-label={title ?? `Configuración al ${Math.round(f * 100)}%`}
    >
      <circle cx={c} cy={c} r={r} className="fill-moon-dark" />
      {f > 0 && f < 1 && <path d={lit} className="fill-moon" />}
      {f >= 1 && <circle cx={c} cy={c} r={r} className="fill-moon" />}
    </svg>
  )
}

/** Logotipo: la luna sobre un cuadrado índigo. */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 24 24">
        <path d="M15.5 3.2a9 9 0 1 0 5.3 12.6A7.2 7.2 0 0 1 15.5 3.2Z" fill="currentColor" />
      </svg>
    </span>
  )
}
