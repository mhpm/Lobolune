import { useMemo, useState } from 'react'
import { CheckIcon, CircleCheckIcon, CircleXIcon, CopyIcon, WandSparklesIcon } from 'lucide-react'
import { cn } from 'cn'
import { Moon } from '@/components/Moon'
import { PasswordInput } from '@/components/PasswordInput'
import { Label } from '@/components/ui/label'
import { MIN_PASSWORD_LENGTH, measurePassword, suggestPassphrase, type StrengthScore } from '@/passwordStrength'

const SEGMENT_COLORS: Record<StrengthScore, string> = {
  0: 'bg-destructive',
  1: 'bg-orange-500',
  2: 'bg-amber-500',
  3: 'bg-lime-500',
  4: 'bg-emerald-500',
}

/** Contraseña nueva + confirmación, con medidor de fortaleza, coincidencia, ojo y frase sugerida. */
export function NewPasswordFields({
  idPrefix,
  password,
  confirm,
  onPassword,
  onConfirm,
  autoFocus,
  email,
}: {
  idPrefix: string
  password: string
  confirm: string
  onPassword: (v: string) => void
  onConfirm: (v: string) => void
  autoFocus?: boolean
  /** Para avisar si la contraseña se parece al correo. */
  email?: string | null
}) {
  const [visible, setVisible] = useState(false)
  const [suggested, setSuggested] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const strength = useMemo(() => measurePassword(password, email), [password, email])
  const hintId = `${idPrefix}-new-hint`
  const matchId = `${idPrefix}-confirm-status`

  function suggest() {
    const phrase = suggestPassphrase()
    onPassword(phrase)
    onConfirm(phrase)
    setSuggested(phrase)
    setVisible(true)
    setCopied(false)
  }

  async function copy() {
    if (!suggested) return
    await navigator.clipboard.writeText(suggested)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const showSuggestion = suggested !== null && password === suggested
  const match: 'empty' | 'ok' | 'typing' | 'mismatch' =
    confirm.length === 0 ? 'empty' : confirm === password ? 'ok' : password.startsWith(confirm) ? 'typing' : 'mismatch'

  return (
    <>
      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-2">
          <Label htmlFor={`${idPrefix}-new`}>Contraseña nueva</Label>
          <button
            type="button"
            onClick={suggest}
            className="inline-flex items-center gap-1 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            <WandSparklesIcon className="size-3.5" aria-hidden="true" />
            Sugerir una frase
          </button>
        </div>
        <PasswordInput
          id={`${idPrefix}-new`}
          autoComplete="new-password"
          autoFocus={autoFocus}
          className="h-9"
          aria-describedby={hintId}
          visible={visible}
          onVisibleChange={setVisible}
          value={password}
          onChange={(e) => {
            onPassword(e.target.value)
            setCopied(false)
          }}
        />
        <div id={hintId} aria-live="polite">
          {password.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Al menos {MIN_PASSWORD_LENGTH} caracteres. Sin más reglas: una frase larga funciona muy bien.
            </p>
          ) : (
            <StrengthMeter score={strength.score} moon={strength.moon} label={strength.label} tip={strength.tip} length={[...password].length} />
          )}
        </div>
        {showSuggestion && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-dashed bg-muted/40 px-3 py-2 text-xs">
            <span className="text-muted-foreground">Anótala o guárdala en tu gestor de contraseñas.</span>
            <button
              type="button"
              onClick={copy}
              className="inline-flex shrink-0 items-center gap-1 font-medium text-foreground underline-offset-4 hover:underline"
            >
              {copied ? <CheckIcon className="size-3.5" aria-hidden="true" /> : <CopyIcon className="size-3.5" aria-hidden="true" />}
              {copied ? 'Copiada' : 'Copiar'}
            </button>
          </div>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${idPrefix}-confirm`}>Repite la contraseña</Label>
        <PasswordInput
          id={`${idPrefix}-confirm`}
          autoComplete="new-password"
          className={cn('h-9', match === 'ok' && 'border-emerald-500/60 focus-visible:border-emerald-500 focus-visible:ring-emerald-500/30')}
          aria-describedby={matchId}
          aria-invalid={match === 'mismatch' || undefined}
          visible={visible}
          onVisibleChange={setVisible}
          value={confirm}
          onChange={(e) => onConfirm(e.target.value)}
        />
        <p id={matchId} aria-live="polite" className="min-h-4 text-xs">
          {match === 'ok' && (
            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
              <CircleCheckIcon className="size-3.5" aria-hidden="true" /> Coinciden
            </span>
          )}
          {match === 'typing' && <span className="text-muted-foreground">Sigue escribiendo…</span>}
          {match === 'mismatch' && (
            <span className="inline-flex items-center gap-1 text-destructive">
              <CircleXIcon className="size-3.5" aria-hidden="true" /> No coinciden
            </span>
          )}
        </p>
      </div>
    </>
  )
}

/** Luna que se llena con la fortaleza, cuatro segmentos y el consejo más útil. */
function StrengthMeter({ score, moon, label, tip, length }: { score: StrengthScore; moon: number; label: string; tip: string | null; length: number }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2.5">
        <Moon fraction={moon} size={22} title={`Fortaleza: ${label}`} className="shrink-0 transition-all" />
        <div className="flex flex-1 gap-1" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className={cn(
                'h-1.5 flex-1 rounded-full transition-colors duration-300',
                i < Math.max(score, 1) ? SEGMENT_COLORS[score] : 'bg-muted',
              )}
            />
          ))}
        </div>
        <span className={cn('text-xs tabular-nums', length < MIN_PASSWORD_LENGTH ? 'text-destructive' : 'text-muted-foreground')}>
          {length}/{MIN_PASSWORD_LENGTH}+
        </span>
      </div>
      <p className="text-xs">
        <span className="font-medium">{label}</span>
        {tip && <span className="text-muted-foreground"> — {tip}</span>}
      </p>
    </div>
  )
}
