import { useState } from 'react'
import { api, type TenantKeys } from '../api'
import { CopyButton, ErrorNotice, Field } from '../components/ui'

const toSlug = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)

export function NewTenant({ onCreated, onOpen }: { onCreated: () => void; onOpen: (tenantId: string) => void }) {
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [slugTouched, setSlugTouched] = useState(false)
  const [assistant, setAssistant] = useState('')
  const [adminEmail, setAdminEmail] = useState('')
  const [adminName, setAdminName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [keys, setKeys] = useState<TenantKeys | null>(null)

  const effectiveSlug = slugTouched ? slug : toSlug(name)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const created = await api.createTenant(effectiveSlug, name.trim(), {
        persona: {
          assistantName: assistant.trim() || 'Luna',
          companyName: name.trim(),
          tone: 'cercano y profesional',
          language: 'español',
          extraInstructions: null,
        },
      }, { email: adminEmail.trim(), name: adminName.trim() })
      setKeys(created)
      onCreated()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  if (keys) {
    return (
      <div className="content">
        <h1 className="page-title">{name} ya tiene asistente</h1>
        <p className="lede">
          Guarda la clave secreta ahora: solo se muestra esta vez. Si la pierdes, puedes generar claves nuevas desde Integración.
        </p>
        <div className="field">
          <span className="label">Clave pública, va en el sitio</span>
          <div className="key-box">
            <code>{keys.publicKey}</code>
            <CopyButton text={keys.publicKey} />
          </div>
        </div>
        <div className="field" style={{ marginTop: 14 }}>
          <span className="label">Clave secreta, solo para servidores</span>
          <div className="key-box">
            <code>{keys.secretKey}</code>
            <CopyButton text={keys.secretKey} />
          </div>
        </div>
        {keys.invitedEmail ? (
          <div className="notice success" style={{ marginTop: 18 }}>
            Le enviamos a {keys.invitedEmail} un correo para entrar como administrador de {name}. Desde ahí invita a su propio equipo.
            {keys.devInviteLink && (
              <>
                {' '}
                En desarrollo no salen correos; el enlace es <a href={keys.devInviteLink}>este</a> (ábrelo en otra ventana privada).
              </>
            )}
          </div>
        ) : (
          <div className="notice moonlit" style={{ marginTop: 18 }}>
            Nadie de {name} tiene acceso todavía. Invita a su administrador desde la pestaña Equipo.
          </div>
        )}
        <div className="form-actions" style={{ marginTop: 24 }}>
          <button className="button primary" onClick={() => onOpen(keys.tenantId)}>
            Configurar {name}
          </button>
        </div>
      </div>
    )
  }

  return (
    <form className="content" onSubmit={submit} style={{ maxWidth: 560 }}>
      <h1 className="page-title">Nueva empresa</h1>
      <p className="lede">Cada empresa tiene su propio asistente, con sus documentos, reglas y acciones. Lo demás se configura después.</p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Field label="Nombre de la empresa">
          {(id) => <input id={id} type="text" autoFocus value={name} placeholder="Ferretería López" onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Field label="Identificador" hint="Minúsculas, números y guiones. No se puede cambiar después.">
          {(id) => (
            <input
              id={id}
              type="text"
              value={effectiveSlug}
              placeholder="ferreteria-lopez"
              onChange={(e) => {
                setSlugTouched(true)
                setSlug(e.target.value)
              }}
            />
          )}
        </Field>
        <Field label="Nombre del asistente" hint="Cómo se presenta en el chat. Puedes cambiarlo cuando quieras.">
          {(id) => <input id={id} type="text" value={assistant} placeholder="Luna" onChange={(e) => setAssistant(e.target.value)} />}
        </Field>
        <Field
          label="Correo del administrador de la empresa"
          hint="Recibe un enlace para entrar, configura su asistente e invita a su equipo. Puedes dejarlo vacío e invitarlo después desde Equipo."
        >
          {(id) => (
            <input id={id} type="email" value={adminEmail} placeholder="soporte@empresa.com" onChange={(e) => setAdminEmail(e.target.value)} />
          )}
        </Field>
        {adminEmail.trim() && (
          <Field label="Nombre del administrador (opcional)">
            {(id) => <input id={id} type="text" value={adminName} placeholder="Laura" onChange={(e) => setAdminName(e.target.value)} />}
          </Field>
        )}
        <ErrorNotice error={error} />
        <div className="form-actions">
          <button className="button primary" disabled={busy || !name.trim() || effectiveSlug.length < 3}>
            Crear empresa
          </button>
        </div>
      </div>
    </form>
  )
}
