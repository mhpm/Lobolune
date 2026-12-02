import { useEffect, useState } from 'react'
import { api, ApiError, setAdminKey } from '../api'
import { Moon } from '../components/Moon'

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

  return (
    <div className="center-page">
      <div className="login-card">
        <h1>
          <Moon fraction={0.62} size={40} className="moon-rise" title="Lobolune" />
          Lobolune
        </h1>

        {mode === 'email' && !sent && (
          <form onSubmit={requestLink} className="login-form">
            <p>Escribe tu correo y te enviamos un enlace para entrar. No necesitas contraseña.</p>
            <div className="field">
              <label htmlFor="login-email">Correo</label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            {error && (
              <div className="notice error" role="alert">
                {error}
              </div>
            )}
            <button className="button primary" disabled={busy || !email.includes('@')}>
              Enviarme el enlace
            </button>
          </form>
        )}

        {mode === 'email' && sent && (
          <div className="login-form">
            <p>
              Revisa tu bandeja de entrada en <strong>{email}</strong>. {sent.message}
            </p>
            {sent.devLink && (
              <div className="notice moonlit">
                Modo desarrollo: no se envían correos.{' '}
                <a href={sent.devLink.slice(sent.devLink.indexOf('#'))}>Abrir el enlace</a>
              </div>
            )}
            <button className="link-button" onClick={() => setSent(null)}>
              Usar otro correo
            </button>
          </div>
        )}

        {mode === 'key' && (
          <form onSubmit={enterWithKey} className="login-form">
            <p>Para el administrador de Lobolune: entra con la clave definida en Admin:ApiKey.</p>
            <div className="field">
              <label htmlFor="admin-key">Clave de administración</label>
              <input id="admin-key" type="password" autoComplete="current-password" autoFocus value={key} onChange={(e) => setKey(e.target.value)} />
            </div>
            {error && (
              <div className="notice error" role="alert">
                {error}
              </div>
            )}
            <button className="button primary" disabled={busy || !key.trim()}>
              Entrar
            </button>
          </form>
        )}

        <button
          className="link-button login-switch"
          onClick={() => {
            setMode(mode === 'email' ? 'key' : 'email')
            setError(null)
          }}
        >
          {mode === 'email' ? 'Entrar con la clave de administración' : 'Entrar con mi correo'}
        </button>
      </div>
    </div>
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
    <div className="center-page">
      <div className="login-card">
        <h1>
          <Moon fraction={0.62} size={40} className="moon-rise" title="Lobolune" />
          Lobolune
        </h1>
        {error ? (
          <>
            <div className="notice error" role="alert">
              {error}
            </div>
            <a className="button primary" href="#/">
              Pedir un enlace nuevo
            </a>
          </>
        ) : (
          <p>Entrando…</p>
        )}
      </div>
    </div>
  )
}
