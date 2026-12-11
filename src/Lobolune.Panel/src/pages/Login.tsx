import { useEffect, useState } from 'react'
import { ArrowLeftIcon, KeyRoundIcon, Loader2Icon, MailCheckIcon, MailIcon } from 'lucide-react'
import { api, ApiError, setAdminKey } from '@/api'
import { authErrorMessage, clearHashError, readHashError } from '@/authErrors'
import { AuthLayout } from '@/components/AuthLayout'
import { Notice } from '@/components/common'
import { PasswordInput } from '@/components/PasswordInput'
import { ProviderButtons } from '@/components/ProviderButtons'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SetPassword } from '@/pages/SetPassword'

type Mode = 'main' | 'link' | 'forgot' | 'key'

const TITLES: Record<Mode, { title: string; hint: string }> = {
  main: { title: 'Entra al panel', hint: 'Con tu cuenta, tu contraseña o un enlace a tu correo.' },
  link: { title: 'Entra con un enlace', hint: 'Te enviamos un enlace a tu correo. Sin contraseñas.' },
  forgot: { title: 'Restablecer la contraseña', hint: 'Te enviamos un enlace para elegir una contraseña nueva.' },
  key: { title: 'Clave de administración', hint: 'Para el administrador de Lobolune: la clave definida en Admin:ApiKey.' },
}

export function Login({ onSuccess }: { onSuccess: () => void }) {
  const [mode, setMode] = useState<Mode>('main')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [key, setKey] = useState('')
  const [sent, setSent] = useState<{ message: string; devLink: string | null } | null>(null)
  const [providers, setProviders] = useState({ google: false, microsoft: false })
  // Se lee una sola vez: el código llega en la dirección al volver del proveedor.
  const [urlError] = useState(() => readHashError())
  const [error, setError] = useState<string | null>(urlError === null ? null : authErrorMessage(urlError))
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    clearHashError()
    api.providers().then(setProviders).catch(() => {})
  }, [])

  async function run(action: () => Promise<void>, onError?: (err: unknown) => string) {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (err) {
      setError(onError ? onError(err) : (err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const submitPassword = (e: React.FormEvent) => {
    e.preventDefault()
    return run(async () => {
      await api.passwordLogin(email.trim(), password)
      // Entrar con una cuenta deja de lado la clave de administración si había una.
      setAdminKey(null)
      onSuccess()
    })
  }

  const requestLink = (e: React.FormEvent) => {
    e.preventDefault()
    return run(
      async () => setSent(await (mode === 'forgot' ? api.requestPasswordReset(email.trim()) : api.loginLink(email.trim()))),
      (err) => (err instanceof ApiError && err.status === 429 ? 'Pediste varios enlaces seguidos. Espera un minuto.' : (err as Error).message),
    )
  }

  const enterWithKey = (e: React.FormEvent) => {
    e.preventDefault()
    setAdminKey(key.trim())
    return run(
      async () => {
        await api.me()
        onSuccess()
      },
      (err) => {
        setAdminKey(null)
        return err instanceof ApiError && err.status === 401
          ? 'Esa clave no es válida. Revisa Admin:ApiKey en la configuración de la API.'
          : (err as Error).message
      },
    )
  }

  const goTo = (next: Mode) => {
    setMode(next)
    setError(null)
    setSent(null)
  }

  if (sent) {
    return (
      <AuthLayout>
        <div className="flex flex-col items-center text-center">
          <div className="mb-4 flex size-11 items-center justify-center rounded-full bg-accent text-accent-foreground">
            <MailCheckIcon className="size-5" />
          </div>
          <h1 className="text-lg font-semibold tracking-tight">Revisa tu correo</h1>
          <p className="mt-1.5 text-sm text-pretty text-muted-foreground">
            Enviamos un enlace a <span className="font-medium text-foreground">{email}</span>. {sent.message}
          </p>
        </div>
        {sent.devLink && (
          <Notice className="mt-5">
            Modo desarrollo: no se envían correos.{' '}
            <a className="font-medium" href={sent.devLink.slice(sent.devLink.indexOf('#'))}>
              Abrir el enlace
            </a>
          </Notice>
        )}
        <Button variant="ghost" className="mt-5 w-full" onClick={() => setSent(null)}>
          <ArrowLeftIcon /> Usar otro correo
        </Button>
      </AuthLayout>
    )
  }

  const emailField = (autoFocus: boolean) => (
    <div className="flex flex-col gap-2">
      <Label htmlFor="login-email">Correo</Label>
      <Input
        id="login-email"
        type="email"
        autoComplete="email"
        autoFocus={autoFocus}
        placeholder="tu@empresa.com"
        className="h-9"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
    </div>
  )

  const hasProviders = providers.google || providers.microsoft
  const spinner = busy && <Loader2Icon className="animate-spin" />

  return (
    <AuthLayout>
      <h1 className="text-lg font-semibold tracking-tight">{TITLES[mode].title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{TITLES[mode].hint}</p>

      {mode === 'main' && hasProviders && (
        <div className="mt-6 flex flex-col gap-5">
          <ProviderButtons providers={providers} action="login" label={(name) => `Continuar con ${name}`} />
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" /> o <span className="h-px flex-1 bg-border" />
          </div>
        </div>
      )}

      <form
        onSubmit={mode === 'main' ? submitPassword : mode === 'key' ? enterWithKey : requestLink}
        className="mt-6 flex flex-col gap-4"
      >
        {mode === 'key' ? (
          <div className="flex flex-col gap-2">
            <Label htmlFor="admin-key">Clave</Label>
            <PasswordInput
              id="admin-key"
              autoComplete="current-password"
              autoFocus
              className="h-9"
              value={key}
              onChange={(e) => setKey(e.target.value)}
            />
          </div>
        ) : (
          emailField(!hasProviders)
        )}
        {mode === 'main' && (
          <div className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-2">
              <Label htmlFor="login-password">Contraseña</Label>
              <button type="button" className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" onClick={() => goTo('forgot')}>
                ¿Olvidaste tu contraseña?
              </button>
            </div>
            <PasswordInput
              id="login-password"
              autoComplete="current-password"
              className="h-9"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
        )}
        {error && <Notice tone="error">{error}</Notice>}
        <Button
          size="lg"
          className="w-full"
          disabled={busy || (mode === 'key' ? !key.trim() : !email.includes('@') || (mode === 'main' && !password))}
        >
          {spinner}
          {mode === 'main' || mode === 'key' ? 'Entrar' : 'Enviarme el enlace'}
        </Button>
      </form>

      <div className="mt-6 flex flex-col gap-1 border-t pt-4">
        {mode === 'main' ? (
          <Button variant="ghost" size="sm" className="w-full text-muted-foreground" onClick={() => goTo('link')}>
            <MailIcon /> Enviarme un enlace por correo
          </Button>
        ) : (
          <Button variant="ghost" size="sm" className="w-full text-muted-foreground" onClick={() => goTo('main')}>
            <ArrowLeftIcon /> Volver a entrar
          </Button>
        )}
        {mode !== 'key' && (
          <Button variant="ghost" size="sm" className="w-full text-muted-foreground" onClick={() => goTo('key')}>
            <KeyRoundIcon /> Entrar con la clave de administración
          </Button>
        )}
      </div>
    </AuthLayout>
  )
}

/** Canjea el enlace del correo (#/acceder/<token>) por una sesión. */
export function Access({ token, onSuccess }: { token: string; onSuccess: () => void }) {
  const [error, setError] = useState<string | null>(null)
  const [setup, setSetup] = useState(false)

  useEffect(() => {
    let cancelled = false
    api
      .verify(token)
      .then(async ({ purpose }) => {
        // El enlace identifica a una persona: deja de usar la clave de administración si había una.
        setAdminKey(null)
        // Una invitación nueva sin contraseña ni proveedor: ofrece crear una antes de entrar.
        if (purpose === 'Invite') {
          const me = await api.me().catch(() => null)
          if (!cancelled && me?.user && !me.user.hasPassword && me.user.externalLogins.length === 0) {
            setSetup(true)
            return
          }
        }
        if (!cancelled) onSuccess()
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message)
      })
    return () => {
      cancelled = true
    }
  }, [token, onSuccess])

  if (setup) return <SetPassword onDone={onSuccess} />

  return (
    <AuthLayout>
      {error ? (
        <div className="flex flex-col gap-4">
          <h1 className="text-lg font-semibold tracking-tight">El enlace no funcionó</h1>
          <Notice tone="error">{error}</Notice>
          <Button asChild size="lg" className="w-full">
            <a href="#/">Pedir un enlace nuevo</a>
          </Button>
        </div>
      ) : (
        <div className="flex items-center justify-center gap-2 py-4 text-sm text-muted-foreground">
          <Loader2Icon className="size-4 animate-spin" /> Entrando…
        </div>
      )}
    </AuthLayout>
  )
}
