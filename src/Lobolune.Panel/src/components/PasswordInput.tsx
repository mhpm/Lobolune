import { useState, type ComponentProps } from 'react'
import { ArrowBigUpDashIcon, EyeIcon, EyeOffIcon } from 'lucide-react'
import { cn } from 'cn'
import { Input } from '@/components/ui/input'

type PasswordInputProps = Omit<ComponentProps<'input'>, 'type'> & {
  /** Visibilidad controlada desde fuera (p. ej. para mostrar una frase sugerida). */
  visible?: boolean
  onVisibleChange?: (visible: boolean) => void
}

/** Campo de contraseña con botón de ojo para mostrarla y aviso de Bloq Mayús. */
export function PasswordInput({ className, visible, onVisibleChange, onKeyUp, onBlur, ...props }: PasswordInputProps) {
  const [ownVisible, setOwnVisible] = useState(false)
  const [capsLock, setCapsLock] = useState(false)
  const shown = visible ?? ownVisible
  const toggle = () => (onVisibleChange ? onVisibleChange(!shown) : setOwnVisible(!shown))

  return (
    <div className="flex flex-col gap-1.5">
      <div className="relative">
        <Input
          {...props}
          type={shown ? 'text' : 'password'}
          spellCheck={false}
          autoCapitalize="off"
          className={cn('pr-10', className)}
          onKeyUp={(e) => {
            setCapsLock(e.getModifierState('CapsLock'))
            onKeyUp?.(e)
          }}
          onBlur={(e) => {
            setCapsLock(false)
            onBlur?.(e)
          }}
        />
        <button
          type="button"
          onClick={toggle}
          aria-label={shown ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          aria-pressed={shown}
          title={shown ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          className="absolute inset-y-0 right-0 flex w-9 items-center justify-center rounded-r-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:outline-none"
        >
          {shown ? <EyeOffIcon className="size-4" /> : <EyeIcon className="size-4" />}
        </button>
      </div>
      {capsLock && (
        <p className="flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400" role="status">
          <ArrowBigUpDashIcon className="size-3.5" aria-hidden="true" />
          Bloq Mayús está activado.
        </p>
      )}
    </div>
  )
}
