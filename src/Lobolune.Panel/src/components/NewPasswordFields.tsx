import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

/** Contraseña nueva + confirmación. */
export function NewPasswordFields({
  idPrefix,
  password,
  confirm,
  onPassword,
  onConfirm,
  autoFocus,
}: {
  idPrefix: string
  password: string
  confirm: string
  onPassword: (v: string) => void
  onConfirm: (v: string) => void
  autoFocus?: boolean
}) {
  return (
    <>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${idPrefix}-new`}>Contraseña nueva</Label>
        <Input
          id={`${idPrefix}-new`}
          type="password"
          autoComplete="new-password"
          autoFocus={autoFocus}
          className="h-9"
          value={password}
          onChange={(e) => onPassword(e.target.value)}
        />
        <p className="text-xs text-muted-foreground">Al menos 10 caracteres. Sin más reglas: una frase larga funciona muy bien.</p>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${idPrefix}-confirm`}>Repite la contraseña</Label>
        <Input
          id={`${idPrefix}-confirm`}
          type="password"
          autoComplete="new-password"
          className="h-9"
          value={confirm}
          onChange={(e) => onConfirm(e.target.value)}
        />
      </div>
    </>
  )
}
