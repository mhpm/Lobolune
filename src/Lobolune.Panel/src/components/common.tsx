import { useId, useState, type ReactNode } from 'react'
import { CheckIcon, CircleAlertIcon, CircleCheckIcon, CopyIcon, InfoIcon, PlusIcon, TriangleAlertIcon, XIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ApiError } from '@/api'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'

/** Bloque de configuración: un título, para qué sirve y sus campos. */
export function Section({
  title,
  description,
  action,
  children,
  className,
}: {
  title: string
  description?: ReactNode
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <Card className={cn('gap-5 py-5 shadow-xs', className)}>
      <CardHeader className="px-5">
        <CardTitle className="text-[0.95rem] font-semibold">{title}</CardTitle>
        {description && <CardDescription className="max-w-prose leading-relaxed">{description}</CardDescription>}
        {action && <CardAction>{action}</CardAction>}
      </CardHeader>
      <CardContent className="flex flex-col gap-5 px-5">{children}</CardContent>
    </Card>
  )
}

export function Field({
  label,
  hint,
  className,
  children,
}: {
  label: string
  hint?: ReactNode
  className?: string
  children: (id: string) => ReactNode
}) {
  const id = useId()
  return (
    <div className={cn('flex min-w-0 flex-col gap-2', className)}>
      <Label htmlFor={id}>{label}</Label>
      {children(id)}
      {hint && <p className="text-xs leading-relaxed text-muted-foreground">{hint}</p>}
    </div>
  )
}

/** Dos o tres campos lado a lado en pantallas anchas, uno debajo de otro en el teléfono. */
export function FieldRow({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('grid gap-5 sm:grid-cols-2', className)}>{children}</div>
}

/** Lista de textos editable: reglas, temas sensibles, dominios. */
export function ListEditor({
  items,
  onChange,
  placeholder,
  addLabel,
  multiline = false,
}: {
  items: string[]
  onChange: (items: string[]) => void
  placeholder: string
  addLabel: string
  multiline?: boolean
}) {
  const update = (index: number, value: string) => onChange(items.map((item, i) => (i === index ? value : item)))
  const remove = (index: number) => onChange(items.filter((_, i) => i !== index))

  return (
    <div className="flex flex-col gap-2">
      {items.map((item, index) => (
        <div className="flex items-start gap-2" key={index}>
          {multiline ? (
            <Textarea
              value={item}
              rows={2}
              className="min-h-0"
              placeholder={placeholder}
              aria-label={`${addLabel} ${index + 1}`}
              onChange={(e) => update(index, e.target.value)}
            />
          ) : (
            <Input
              value={item}
              placeholder={placeholder}
              aria-label={`${addLabel} ${index + 1}`}
              onChange={(e) => update(index, e.target.value)}
            />
          )}
          <Button type="button" variant="ghost" size="icon" className="text-muted-foreground" onClick={() => remove(index)} aria-label="Quitar">
            <XIcon />
          </Button>
        </div>
      ))}
      <div>
        <Button type="button" variant="outline" size="sm" onClick={() => onChange([...items, ''])}>
          <PlusIcon /> {addLabel}
        </Button>
      </div>
    </div>
  )
}

type Tone = 'info' | 'success' | 'warning' | 'error'

const TONES: Record<Tone, { icon: typeof InfoIcon; className: string }> = {
  info: { icon: InfoIcon, className: 'border-primary/20 bg-accent/60 text-accent-foreground *:data-[slot=alert-description]:text-accent-foreground/90' },
  success: {
    icon: CircleCheckIcon,
    className: 'border-emerald-600/20 bg-emerald-50 text-emerald-800 *:data-[slot=alert-description]:text-emerald-800/90 dark:bg-emerald-950/40 dark:text-emerald-300',
  },
  warning: {
    icon: TriangleAlertIcon,
    className: 'border-amber-500/25 bg-amber-50 text-amber-900 *:data-[slot=alert-description]:text-amber-900/90 dark:bg-amber-950/40 dark:text-amber-200',
  },
  error: {
    icon: CircleAlertIcon,
    className: 'border-destructive/25 bg-destructive/5 text-destructive *:data-[slot=alert-description]:text-destructive/90',
  },
}

export function Notice({ tone = 'info', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  const { icon: Icon, className: toneClass } = TONES[tone]
  return (
    <Alert className={cn('px-3 py-2.5', toneClass, className)}>
      <Icon />
      <AlertDescription className="text-pretty">{children}</AlertDescription>
    </Alert>
  )
}

export function ErrorNotice({ error, className }: { error: unknown; className?: string }) {
  if (!error) return null
  const message = error instanceof Error ? error.message : String(error)
  const details = error instanceof ApiError ? error.details.filter((d) => d !== message) : []
  return (
    <Notice tone="error" className={className}>
      {message}
      {details.length > 0 && (
        <ul className="mt-1 list-disc pl-4">
          {details.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      )}
    </Notice>
  )
}

export function EmptyState({
  icon: Icon,
  title,
  action,
  children,
}: {
  icon: typeof InfoIcon
  title: string
  action?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed px-6 py-10 text-center">
      <div className="mb-1 flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Icon className="size-5" />
      </div>
      <p className="font-medium">{title}</p>
      {children && <p className="max-w-sm text-sm text-pretty text-muted-foreground">{children}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  )
}

export function CopyButton({ text, label = 'Copiar', className }: { text: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className={className}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          setCopied(true)
          setTimeout(() => setCopied(false), 1600)
        } catch {
          // Sin permiso de portapapeles: el texto sigue visible para copiarlo a mano.
        }
      }}
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
      {copied ? 'Copiado' : label}
    </Button>
  )
}

/** Un valor para copiar tal cual: claves, URLs, tokens. */
export function KeyBox({ value }: { value: string }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border bg-muted/50 py-1 pr-1 pl-3">
      <code className="min-w-0 flex-1 truncate bg-transparent p-0 text-[0.8rem]" title={value}>
        {value}
      </code>
      <CopyButton text={value} />
    </div>
  )
}

export function Snippet({ title, code }: { title: string; code: string }) {
  return (
    <div className="overflow-hidden rounded-lg border">
      <div className="flex items-center justify-between gap-3 border-b bg-muted/50 py-1.5 pr-1.5 pl-3">
        <span className="truncate font-mono text-xs text-muted-foreground">{title}</span>
        <CopyButton text={code} />
      </div>
      <pre className="overflow-x-auto bg-card p-3 text-[0.8rem] leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  )
}

/** Control segmentado: elegir una opción entre pocas (filtros, plataforma). */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T
  options: { value: T; label: ReactNode }[]
  onChange: (value: T) => void
  label: string
  className?: string
}) {
  return (
    <div role="group" aria-label={label} className={cn('scrollbar-none flex max-w-full overflow-x-auto', className)}>
      <div className="inline-flex shrink-0 gap-0.5 rounded-lg bg-muted p-0.5">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={value === o.value}
            onClick={() => onChange(o.value)}
            className="inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-[0.8rem] font-medium whitespace-nowrap text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-xs"
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

export function Loading({ label = 'Cargando…' }: { label?: string }) {
  return <p className="py-2 text-sm text-muted-foreground">{label}</p>
}

export function formatDate(value: string) {
  return new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

/** "hace 5 min", "ayer"… para listas donde la fecha exacta importa menos. */
export function timeAgo(value: string) {
  const seconds = (Date.now() - new Date(value).getTime()) / 1000
  const rtf = new Intl.RelativeTimeFormat('es', { numeric: 'auto', style: 'short' })
  if (seconds < 60) return 'ahora'
  if (seconds < 3600) return rtf.format(-Math.floor(seconds / 60), 'minute')
  if (seconds < 86400) return rtf.format(-Math.floor(seconds / 3600), 'hour')
  if (seconds < 86400 * 7) return rtf.format(-Math.floor(seconds / 86400), 'day')
  return new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' }).format(new Date(value))
}
