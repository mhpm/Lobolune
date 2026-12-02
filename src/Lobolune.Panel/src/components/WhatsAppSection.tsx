import { useEffect, useState } from 'react'
import { api, type Tenant, type WhatsAppConnection } from '../api'
import { CopyButton, ErrorNotice, Field, Section } from './ui'

/** Conexión del número de WhatsApp Business de la empresa (WhatsApp Cloud API de Meta). */
export function WhatsAppSection({ tenant, onChanged }: { tenant: Tenant; onChanged: () => void }) {
  const [connection, setConnection] = useState<WhatsAppConnection | null>(null)
  const [phoneNumberId, setPhoneNumberId] = useState('')
  const [displayPhone, setDisplayPhone] = useState('')
  const [accessToken, setAccessToken] = useState('')
  const [appSecret, setAppSecret] = useState('')
  const [isActive, setIsActive] = useState(true)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<unknown>(null)

  function apply(c: WhatsAppConnection) {
    setConnection(c)
    setPhoneNumberId(c.phoneNumberId ?? '')
    setDisplayPhone(c.displayPhone ?? '')
    setIsActive(c.connected ? c.isActive : true)
    setAccessToken('')
    setAppSecret('')
  }

  useEffect(() => {
    api.whatsapp(tenant.id).then(apply).catch(setError)
  }, [tenant.id])

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setSaved(false)
    try {
      apply(await api.saveWhatsapp(tenant.id, { phoneNumberId: phoneNumberId.trim(), displayPhone, accessToken, appSecret, isActive }))
      setSaved(true)
      onChanged()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function disconnect() {
    if (!window.confirm('El asistente dejará de responder por WhatsApp. Las conversaciones anteriores se conservan. ¿Desconectar?')) return
    try {
      await api.deleteWhatsapp(tenant.id)
      apply(await api.whatsapp(tenant.id))
      onChanged()
    } catch (err) {
      setError(err)
    }
  }

  if (!connection) {
    return (
      <Section title="WhatsApp" description="El mismo asistente, respondiendo en el WhatsApp de la empresa.">
        <ErrorNotice error={error} />
        {!error && <p className="hint">Cargando…</p>}
      </Section>
    )
  }

  const ready = connection.connected && connection.hasAccessToken && connection.hasAppSecret
  const needsSecrets = !connection.hasAccessToken || !connection.hasAppSecret

  return (
    <Section
      title="WhatsApp"
      description="El mismo asistente, con los mismos documentos y reglas, respondiendo en el WhatsApp Business de la empresa. Lo que escala llega a la misma bandeja."
    >
      <div className={`notice ${ready && connection.isActive ? 'success' : 'moonlit'}`}>
        {!connection.connected
          ? 'Sin conectar. Necesitas una cuenta de WhatsApp Business en Meta (developers.facebook.com).'
          : !ready
            ? 'Faltan datos para que funcione: el token de acceso y el secreto de la app.'
            : connection.isActive
              ? `Conectado${connection.displayPhone ? ` con ${connection.displayPhone}` : ''}. El asistente responde los mensajes que lleguen a ese número.`
              : 'Conectado pero en pausa: los mensajes se ignoran.'}
      </div>

      <form onSubmit={save} className="invite-form">
        <div className="row">
          <Field label="Phone number ID" hint="En Meta: WhatsApp, Configuración de la API.">
            {(id) => (
              <input id={id} type="text" inputMode="numeric" value={phoneNumberId} placeholder="106540352242922" onChange={(e) => setPhoneNumberId(e.target.value)} />
            )}
          </Field>
          <Field label="Número (para mostrar)">
            {(id) => <input id={id} type="text" value={displayPhone} placeholder="+52 55 1234 5678" onChange={(e) => setDisplayPhone(e.target.value)} />}
          </Field>
        </div>
        <Field
          label={connection.hasAccessToken ? 'Token de acceso (guardado; escribe uno para reemplazarlo)' : 'Token de acceso'}
          hint="Usa un token permanente de un usuario del sistema, no el temporal de 24 horas."
        >
          {(id) => <input id={id} type="password" autoComplete="off" value={accessToken} onChange={(e) => setAccessToken(e.target.value)} />}
        </Field>
        <Field
          label={connection.hasAppSecret ? 'Secreto de la app (guardado; escribe uno para reemplazarlo)' : 'Secreto de la app'}
          hint="En Meta: Configuración de la app, Básica. Sirve para comprobar que los mensajes vienen de Meta."
        >
          {(id) => <input id={id} type="password" autoComplete="off" value={appSecret} onChange={(e) => setAppSecret(e.target.value)} />}
        </Field>
        {connection.connected && (
          <label className="checkbox">
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
            <span>Responder por WhatsApp</span>
          </label>
        )}
        <ErrorNotice error={error} />
        {saved && <div className="notice success">Guardado.</div>}
        <div className="form-actions">
          <button className="button primary" disabled={busy || !phoneNumberId.trim()}>
            {connection.connected ? 'Guardar' : 'Conectar WhatsApp'}
          </button>
          {connection.connected && (
            <button type="button" className="button danger" onClick={disconnect}>
              Desconectar
            </button>
          )}
        </div>
      </form>

      {connection.connected && (
        <div className="steps">
          <span className="label">En Meta, configura el webhook de la app</span>
          <ol>
            <li>
              En WhatsApp, Configuración, edita el webhook y pega la URL de devolución de llamada:
              <div className="key-box">
                <code>{connection.webhookUrl}</code>
                <CopyButton text={connection.webhookUrl} />
              </div>
            </li>
            <li>
              En Token de verificación, pega:
              <div className="key-box">
                <code>{connection.verifyToken}</code>
                <CopyButton text={connection.verifyToken ?? ''} />
              </div>
            </li>
            <li>
              Verifica y guarda. Luego suscríbete al campo <code>messages</code>.
            </li>
            <li>Escribe al número desde tu WhatsApp para probar.</li>
          </ol>
          {needsSecrets && <span className="hint">Completa el token y el secreto arriba antes de probar.</span>}
          <span className="hint">
            WhatsApp solo permite respuestas libres dentro de las 24 horas siguientes al último mensaje del cliente. Si el equipo
            responde después, el panel avisa que no se pudo entregar.
          </span>
        </div>
      )}
    </Section>
  )
}
