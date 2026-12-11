import { useState } from 'react'
import { Loader2Icon } from 'lucide-react'
import { api, setAdminKey } from '@/api'
import { AuthLayout } from '@/components/AuthLayout'
import { Notice } from '@/components/common'
import { NewPasswordFields } from '@/components/NewPasswordFields'
import { Button } from '@/components/ui/button'
import { passwordProblem } from '@/passwordRules'

/** #/restablecer/<token>: elegir una contraseña nueva desde el enlace de "olvidé mi contraseña". */
export function ResetPassword({ token, onSuccess }: { token: string; onSuccess: () => void }) {
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [expired, setExpired] = useState(false)
  const [busy, setBusy] = useState(false)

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
      await api.confirmPasswordReset(token, password)
      setAdminKey(null)
      onSuccess()
    } catch (err) {
      setError((err as Error).message)
      // Un 400 sin que la contraseña tenga la culpa suele ser un enlace vencido; dejamos el mensaje del API y ofrecemos pedir otro.
      setExpired(true)
      setBusy(false)
    }
  }

  return (
    <AuthLayout>
      <h1 className="text-lg font-semibold tracking-tight">Elige tu contraseña nueva</h1>
      <p className="mt-1 text-sm text-muted-foreground">Al guardarla, entras al panel.</p>
      <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
        <NewPasswordFields idPrefix="reset" password={password} confirm={confirm} onPassword={setPassword} onConfirm={setConfirm} autoFocus />
        {error && <Notice tone="error">{error}</Notice>}
        <Button size="lg" className="w-full" disabled={busy || !password}>
          {busy && <Loader2Icon className="animate-spin" />}
          Guardar y entrar
        </Button>
      </form>
      {expired && (
        <Button asChild variant="ghost" className="mt-4 w-full text-muted-foreground">
          <a href="#/">Pedir un enlace nuevo</a>
        </Button>
      )}
    </AuthLayout>
  )
}
