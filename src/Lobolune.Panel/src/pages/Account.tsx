import { useEffect, useState } from 'react'
import { Loader2Icon, UnlinkIcon } from 'lucide-react'
import { toast } from 'sonner'
import { api, type ExternalProvider, type Me } from '@/api'
import { authErrorMessage, clearHashError, PROVIDER_NAMES, readHashError } from '@/authErrors'
import { ErrorNotice, Notice, Section } from '@/components/common'
import { NewPasswordFields } from '@/components/NewPasswordFields'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { passwordProblem } from '@/passwordRules'

/** #/cuenta: contraseña y proveedores vinculados de la persona que tiene la sesión. */
export function Account({ me, onChanged }: { me: Me; onChanged: () => void }) {
  const user = me.user
  const [linkError] = useState(() => readHashError())
  useEffect(() => clearHashError(), [])

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Mi cuenta</h1>
        <p className="mt-1 text-sm text-muted-foreground">{user ? user.email : 'Estás usando la clave de administración.'}</p>
      </header>
      {linkError !== null && <Notice tone="error">{authErrorMessage(linkError)}</Notice>}
      {user ? (
        <>
          <PasswordSection hasPassword={user.hasPassword} email={user.email} onChanged={onChanged} />
          <ProvidersSection logins={user.externalLogins} onChanged={onChanged} />
        </>
      ) : (
        <Notice>
          La contraseña y los proveedores pertenecen a una persona. Con la clave de administración no aplican: cierra la sesión y entra con tu correo para
          usarlos.
        </Notice>
      )}
    </div>
  )
}

function PasswordSection({ hasPassword, email, onChanged }: { hasPassword: boolean; email: string; onChanged: () => void }) {
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const problem = passwordProblem(password, confirm, email)
    if (problem) {
      setError(problem)
      return
    }
    setBusy(true)
    setError(null)
    try {
      await api.changePassword(hasPassword ? current : null, password)
      toast.success(hasPassword ? 'Contraseña cambiada' : 'Contraseña creada')
      setCurrent('')
      setPassword('')
      setConfirm('')
      onChanged()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section
      title={hasPassword ? 'Cambiar contraseña' : 'Crear una contraseña'}
      description={hasPassword ? 'Te pedimos la actual para confirmar que eres tú.' : 'Con una contraseña puedes entrar sin esperar un correo.'}
    >
      <form onSubmit={submit} className="flex max-w-sm flex-col gap-4">
        {hasPassword && (
          <div className="flex flex-col gap-2">
            <Label htmlFor="account-current">Contraseña actual</Label>
            <Input
              id="account-current"
              type="password"
              autoComplete="current-password"
              className="h-9"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
            />
          </div>
        )}
        <NewPasswordFields idPrefix="account" password={password} confirm={confirm} onPassword={setPassword} onConfirm={setConfirm} />
        {error && <Notice tone="error">{error}</Notice>}
        <Button className="self-start" disabled={busy || !password || (hasPassword && !current)}>
          {busy && <Loader2Icon className="animate-spin" />}
          {hasPassword ? 'Cambiar contraseña' : 'Crear contraseña'}
        </Button>
      </form>
    </Section>
  )
}

function ProvidersSection({ logins, onChanged }: { logins: { provider: ExternalProvider; email: string | null }[]; onChanged: () => void }) {
  const [configured, setConfigured] = useState<{ google: boolean; microsoft: boolean } | null>(null)
  const [busy, setBusy] = useState<ExternalProvider | null>(null)
  const [error, setError] = useState<unknown>(null)

  useEffect(() => {
    api.providers().then(setConfigured).catch(() => setConfigured({ google: false, microsoft: false }))
  }, [])

  async function unlink(provider: ExternalProvider) {
    setBusy(provider)
    setError(null)
    try {
      await api.unlinkExternal(provider)
      toast.success(`${PROVIDER_NAMES[provider]} desvinculado`)
      onChanged()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(null)
    }
  }

  // Se muestra lo configurado y, por si se quitó la configuración, lo que ya estaba vinculado.
  const rows = (Object.keys(PROVIDER_NAMES) as ExternalProvider[])
    .map((provider) => ({ provider, linked: logins.find((l) => l.provider === provider), enabled: configured?.[provider] ?? false }))
    .filter((r) => r.enabled || r.linked)

  if (configured === null) return null
  if (rows.length === 0) return null

  return (
    <Section title="Cuentas vinculadas" description="Entra con un clic usando tu cuenta de Google o Microsoft. Debe ser una cuenta con el mismo correo con el que te invitaron.">
      <ErrorNotice error={error} />
      <ul className="flex flex-col divide-y">
        {rows.map(({ provider, linked, enabled }) => (
          <li key={provider} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
            <div className="min-w-0">
              <p className="text-sm font-medium">{PROVIDER_NAMES[provider]}</p>
              <p className="truncate text-sm text-muted-foreground">{linked ? (linked.email ?? 'Vinculada') : 'Sin vincular'}</p>
            </div>
            {linked ? (
              <Button variant="outline" size="sm" disabled={busy === provider} onClick={() => unlink(provider)}>
                {busy === provider ? <Loader2Icon className="animate-spin" /> : <UnlinkIcon />}
                Desvincular
              </Button>
            ) : (
              enabled && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    window.location.href = `/auth/external/${provider}/link`
                  }}
                >
                  Vincular
                </Button>
              )
            )}
          </li>
        ))}
      </ul>
    </Section>
  )
}
