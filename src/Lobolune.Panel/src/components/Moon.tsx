interface MoonProps {
  /** Fracción iluminada, de 0 (luna nueva) a 1 (luna llena). */
  fraction: number
  size?: number
  /** Para la barra lateral oscura. */
  onNight?: boolean
  className?: string
  title?: string
}

/**
 * Luna creciente dibujada con SVG: la parte iluminada crece de derecha a izquierda.
 * La terminadora es un arco elíptico cuyo radio horizontal es r·|1 − 2f|.
 */
export function Moon({ fraction, size = 56, onNight = false, className, title }: MoonProps) {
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
      <circle cx={c} cy={c} r={r} fill={onNight ? '#2e3a6b' : '#dfe3ec'} />
      {f > 0 && <path d={lit} fill="#f0c866" />}
      {f >= 1 && <circle cx={c} cy={c} r={r} fill="#f0c866" />}
      <circle cx={c} cy={c} r={r} fill="none" stroke={onNight ? '#3d4a7f' : '#c9cfdc'} strokeWidth="1" />
    </svg>
  )
}
