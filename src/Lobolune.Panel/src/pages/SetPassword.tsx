import { useEffect, useState } from 'react'
import { Loader2Icon } from 'lucide-react'
import { api, type ExternalProvider } from '@/api'
import { AuthLayout } from '@/components/AuthLayout'
import { Notice } from '@/components/common'
import { NewPasswordFields } from '@/components/NewPasswordFields'
import { ProviderButtons } from '@/components/ProviderButtons'
import { Button } from '@/components/ui/button'
import { PROVIDER_NAMES } from '@/authErrors'
import { passwordProblem } from '@/passwordRules'

/** Primer paso tras aceptar una invitación: crear una contraseña o vincular un proveedor (se puede omitir). */
export function SetPassword({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [providers, setProviders] = useState({ google: false, microsoft: false })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api.providers().then(setProviders).catch(() => {})
  }, [])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const problem = passwordProblem(password, confirm)
    if (problem) {
      setError(problem)
      return
    }
    setBusy(true)
    setError(null)
    try {
      await api.changePassword(null, password)
      onDone()
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  const providerNames = (Object.keys(PROVIDER_NAMES) as ExternalProvider[]).filter((p) => providers[p]).map((p) => PROVIDER_NAMES[p])
  const hasProviders = providerNames.length > 0

  return (
    <AuthLayout>
      <h1 className="text-lg font-semibold tracking-tight">Crea tu contraseña</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Así podrás entrar sin esperar un correo.
        {hasProviders && ` Si prefieres, vincula tu cuenta de ${providerNames.join(' o ')}.`}
      </p>
      <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
        <NewPasswordFields idPrefix="setup" password={password} confirm={confirm} onPassword={setPassword} onConfirm={setConfirm} autoFocus />
        {error && <Notice tone="error">{error}</Notice>}
        <Button size="lg" className="w-full" disabled={busy || !password}>
          {busy && <Loader2Icon className="animate-spin" />}
          Guardar contraseña
        </Button>
      </form>
      {hasProviders && (
        <div className="mt-5 flex flex-col gap-3">
          <p className="text-center text-xs text-muted-foreground">o</p>
          <ProviderButtons providers={providers} action="link" label={(name) => `Vincular ${name}`} />
        </div>
      )}
      <Button variant="ghost" className="mt-4 w-full text-muted-foreground" onClick={onDone}>
        Omitir por ahora
      </Button>
    </AuthLayout>
  )
}
