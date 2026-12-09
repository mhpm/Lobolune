import { useEffect, useState, type ReactNode } from 'react'
import { ThemeToggle } from '@/components/ThemeToggle'
import { ArrowLeftIcon, KeyRoundIcon, Loader2Icon, MailCheckIcon, MailIcon } from 'lucide-react'
import { api, ApiError, setAdminKey } from '@/api'
import { Notice } from '@/components/common'
import { Logo } from '@/components/Moon'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-svh flex-col items-center justify-center bg-background px-4 py-12">
      <ThemeToggle className="absolute top-4 right-4" />
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center justify-center gap-2.5">
          <Logo size={32} />
          <span className="text-lg font-semibold tracking-tight">Lobolune</span>
        </div>
        <div className="rounded-2xl border bg-card p-6 shadow-sm sm:p-8">{children}</div>
      </div>
    </div>
  )
}

export function Login({ onSuccess }: { onSuccess: () => void }) {
  const [mode, setMode] = useState<'email' | 'key'>('email')
  const [email, setEmail] = useState('')
  const [key, setKey] = useState('')
  const [sent, setSent] = useState<{ message: string; devLink: string | null } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function requestLink(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      setSent(await api.loginLink(email.trim()))
    } catch (err) {
      setError(err instanceof ApiError && err.status === 429 ? 'Pediste varios enlaces seguidos. Espera un minuto.' : (err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function enterWithKey(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setAdminKey(key.trim())
    try {
      await api.me()
      onSuccess()
    } catch (err) {
      setAdminKey(null)
      setError(err instanceof ApiError && err.status === 401 ? 'Esa clave no es válida. Revisa Admin:ApiKey en la configuración de la API.' : (err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const switchMode = () => {
    setMode(mode === 'email' ? 'key' : 'email')
    setError(null)
  }

  if (mode === 'email' && sent) {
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

  return (
    <AuthLayout>
      <h1 className="text-lg font-semibold tracking-tight">{mode === 'email' ? 'Entra al panel' : 'Clave de administración'}</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {mode === 'email'
          ? 'Te enviamos un enlace a tu correo. Sin contraseñas.'
          : 'Para el administrador de Lobolune: la clave definida en Admin:ApiKey.'}
      </p>

      <form onSubmit={mode === 'email' ? requestLink : enterWithKey} className="mt-6 flex flex-col gap-4">
        {mode === 'email' ? (
          <div className="flex flex-col gap-2">
            <Label htmlFor="login-email">Correo</Label>
            <Input
              id="login-email"
              type="email"
              autoComplete="email"
              autoFocus
              placeholder="tu@empresa.com"
              className="h-9"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <Label htmlFor="admin-key">Clave</Label>
            <Input
              id="admin-key"
              type="password"
              autoComplete="current-password"
              autoFocus
              className="h-9"
              value={key}
              onChange={(e) => setKey(e.target.value)}
            />
          </div>
        )}
        {error && <Notice tone="error">{error}</Notice>}
        <Button size="lg" className="w-full" disabled={busy || (mode === 'email' ? !email.includes('@') : !key.trim())}>
          {busy && <Loader2Icon className="animate-spin" />}
          {mode === 'email' ? 'Enviarme el enlace' : 'Entrar'}
        </Button>
      </form>

      <div className="mt-6 border-t pt-4">
        <Button variant="ghost" size="sm" className="w-full text-muted-foreground" onClick={switchMode}>
          {mode === 'email' ? <KeyRoundIcon /> : <MailIcon />}
          {mode === 'email' ? 'Entrar con la clave de administración' : 'Entrar con mi correo'}
        </Button>
      </div>
    </AuthLayout>
  )
}

/** Canjea el enlace del correo (#/acceder/<token>) por una sesión. */
export function Access({ token, onSuccess }: { token: string; onSuccess: () => void }) {
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    api
      .verify(token)
      .then(() => {
        // El enlace identifica a una persona: deja de usar la clave de administración si había una.
        setAdminKey(null)
        if (!cancelled) onSuccess()
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message)
      })
    return () => {
      cancelled = true
    }
  }, [token, onSuccess])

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
