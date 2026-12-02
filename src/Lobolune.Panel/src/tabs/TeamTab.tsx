import { useCallback, useEffect, useState } from 'react'
import { api, type Member, type Tenant, type TenantRole } from '../api'
import { ErrorNotice, Field, Section, formatDate } from '../components/ui'

const ROLE_LABELS: Record<TenantRole, string> = {
  Admin: 'Administrador',
  Agent: 'Agente',
}

export function TeamTab({ tenant }: { tenant: Tenant }) {
  const [members, setMembers] = useState<Member[] | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [role, setRole] = useState<TenantRole>('Agent')
  const [busy, setBusy] = useState(false)
  const [invited, setInvited] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setMembers(await api.members(tenant.id))
    } catch (e) {
      setError(e)
    }
  }, [tenant.id])

  useEffect(() => {
    load()
  }, [load])

  async function invite(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setInvited(null)
    try {
      await api.invite(tenant.id, email.trim(), name.trim(), role)
      setInvited(email.trim())
      setEmail('')
      setName('')
      await load()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function update(member: Member, change: { role?: TenantRole; notifyOnEscalation?: boolean }) {
    setError(null)
    try {
      await api.updateMember(tenant.id, member.userId, change)
      await load()
    } catch (err) {
      setError(err)
    }
  }

  async function remove(member: Member) {
    if (!window.confirm(`${member.email} dejará de tener acceso a ${tenant.name}. ¿Quitar?`)) return
    setError(null)
    try {
      await api.removeMember(tenant.id, member.userId)
      await load()
    } catch (err) {
      setError(err)
    }
  }

  return (
    <div>
      <Section
        title="Quién atiende"
        description={`Las personas de ${tenant.name} que entran a este panel. Cuando el asistente pasa una conversación a una persona, les llega un correo con el enlace para responder.`}
      >
        <ErrorNotice error={error} />
        {members === null ? (
          <p className="hint">Cargando…</p>
        ) : members.length === 0 ? (
          <div className="empty">
            <strong>Nadie del equipo todavía</strong>
            Si un cliente pide hablar con una persona, nadie recibirá el aviso. Invita al menos a una persona abajo.
          </div>
        ) : (
          <div className="rows">
            {members.map((m) => (
              <div className="data-row member-row" key={m.userId}>
                <div>
                  <strong>
                    {m.name || m.email}
                    {m.isYou && <span className="hint"> (tú)</span>}
                  </strong>
                  <span className="meta">
                    {m.name ? `${m.email}, ` : ''}
                    {m.lastLoginAt ? `entró por última vez el ${formatDate(m.lastLoginAt)}` : 'aún no entra'}
                  </span>
                </div>
                <select aria-label={`Rol de ${m.email}`} value={m.role} onChange={(e) => update(m, { role: e.target.value as TenantRole })}>
                  {Object.entries(ROLE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
                <label className="checkbox">
                  <input type="checkbox" checked={m.notifyOnEscalation} onChange={(e) => update(m, { notifyOnEscalation: e.target.checked })} />
                  <span>Avisar por correo</span>
                </label>
                <button className="button ghost" onClick={() => remove(m)}>
                  Quitar
                </button>
              </div>
            ))}
          </div>
        )}
        <span className="hint">Agente: solo ve y responde conversaciones. Administrador: además configura el asistente, los canales y el equipo.</span>
      </Section>

      <Section title="Invitar" description="Recibe un correo con un enlace para entrar. No necesita contraseña.">
        <form onSubmit={invite} className="invite-form">
          <div className="row">
            <Field label="Correo">
              {(id) => <input id={id} type="email" value={email} placeholder="soporte@empresa.com" onChange={(e) => setEmail(e.target.value)} />}
            </Field>
            <Field label="Nombre (opcional)">
              {(id) => <input id={id} type="text" value={name} placeholder="Marta" onChange={(e) => setName(e.target.value)} />}
            </Field>
          </div>
          <Field label="Rol">
            {(id) => (
              <select id={id} value={role} onChange={(e) => setRole(e.target.value as TenantRole)}>
                <option value="Agent">Agente: atiende conversaciones</option>
                <option value="Admin">Administrador: también configura</option>
              </select>
            )}
          </Field>
          {invited && <div className="notice success">Invitación enviada a {invited}.</div>}
          <div className="form-actions">
            <button className="button primary" disabled={busy || !email.includes('@')}>
              Enviar invitación
            </button>
          </div>
        </form>
      </Section>
    </div>
  )
}
