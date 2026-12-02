import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type ConversationStatus, type ConversationSummary, type Me, type Message, type Tenant } from '../api'
import { ErrorNotice, formatDate } from '../components/ui'

const FILTERS: { value: ConversationStatus | undefined; label: string }[] = [
  { value: 'Escalated', label: 'Esperan a una persona' },
  { value: 'Open', label: 'Con el asistente' },
  { value: 'Closed', label: 'Cerradas' },
  { value: undefined, label: 'Todas' },
]

const STATUS_LABEL: Record<ConversationStatus, string> = {
  Open: 'Con el asistente',
  Escalated: 'Espera a una persona',
  Closed: 'Cerrada',
}

const CHANNEL_LABEL: Record<string, string> = {
  whatsapp: 'WhatsApp',
  web: 'Chat del sitio',
  api: 'API',
  prueba: 'Prueba del panel',
}

const REFRESH_MS = 10000

function contactOf(c: ConversationSummary) {
  if (c.channel === 'prueba') return 'Prueba desde el panel'
  if (c.channel === 'whatsapp') return c.contactName ? `${c.contactName}, +${c.externalUserId}` : `+${c.externalUserId}`
  return c.contactName ?? (c.externalUserId ? `Usuario ${c.externalUserId}` : 'Visitante')
}

export function ConversationsTab({
  tenant,
  me,
  conversationId,
  onChanged,
}: {
  tenant: Tenant
  me: Me
  conversationId: string | null
  onChanged: () => void
}) {
  const [filter, setFilter] = useState<ConversationStatus | undefined>(
    conversationId ? undefined : tenant.escalatedCount > 0 ? 'Escalated' : undefined,
  )
  const [items, setItems] = useState<ConversationSummary[] | null>(null)
  const [selected, setSelected] = useState<ConversationSummary | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [deliveryWarning, setDeliveryWarning] = useState<string | null>(null)
  const bottom = useRef<HTMLDivElement>(null)
  const lastCount = useRef(0)

  const membership = me.memberships.find((m) => m.tenantId === tenant.id)
  const [notify, setNotify] = useState(membership?.notifyOnEscalation ?? false)

  const loadList = useCallback(async () => {
    try {
      setItems(await api.conversations(tenant.id, filter))
    } catch (e) {
      setError(e)
    }
  }, [tenant.id, filter])

  useEffect(() => {
    setItems(null)
    loadList()
    const timer = setInterval(loadList, REFRESH_MS)
    return () => clearInterval(timer)
  }, [loadList])

  // Enlace directo desde el correo de aviso: #/t/<empresa>/conversaciones/<conversación>.
  useEffect(() => {
    if (!conversationId) return
    api
      .conversation(tenant.id, conversationId)
      .then(setSelected)
      .catch(setError)
  }, [tenant.id, conversationId])

  const loadThread = useCallback(async () => {
    if (!selected) return
    try {
      const [summary, list] = await Promise.all([api.conversation(tenant.id, selected.id), api.messages(tenant.id, selected.id)])
      setMessages(list)
      if (summary.status !== selected.status) setSelected(summary)
    } catch (e) {
      setError(e)
    }
  }, [tenant.id, selected])

  useEffect(() => {
    if (!selected) return
    loadThread()
    const timer = setInterval(loadThread, REFRESH_MS)
    return () => clearInterval(timer)
  }, [selected, loadThread])

  // Baja al final solo cuando llegan mensajes nuevos, no en cada actualización.
  useEffect(() => {
    if (messages.length !== lastCount.current) bottom.current?.scrollIntoView({ block: 'end' })
    lastCount.current = messages.length
  }, [messages])

  function open(conversation: ConversationSummary) {
    setDeliveryWarning(null)
    setMessages([])
    lastCount.current = 0
    setSelected(conversation)
    window.history.replaceState(null, '', `#/t/${tenant.id}/conversaciones/${conversation.id}`)
  }

  async function sendReply(e: React.FormEvent) {
    e.preventDefault()
    if (!selected || !reply.trim()) return
    setBusy(true)
    setDeliveryWarning(null)
    try {
      const result = await api.reply(tenant.id, selected.id, reply.trim())
      if (!result.delivered) setDeliveryWarning(result.deliveryError ?? 'El canal no aceptó el mensaje.')
      setReply('')
      await loadThread()
      if (selected.status !== 'Escalated') {
        await loadList()
        onChanged()
      }
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function changeStatus(status: ConversationStatus) {
    if (!selected) return
    setBusy(true)
    try {
      await api.setStatus(tenant.id, selected.id, status)
      setSelected({ ...selected, status })
      await loadList()
      onChanged()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function toggleNotify(value: boolean) {
    if (!me.user) return
    setNotify(value)
    try {
      await api.updateMember(tenant.id, me.user.id, { notifyOnEscalation: value })
    } catch (err) {
      setNotify(!value)
      setError(err)
    }
  }

  const isPush = selected?.channel === 'whatsapp'

  return (
    <div>
      <div className="filter-bar">
        <div className="segmented" role="group" aria-label="Filtrar conversaciones">
          {FILTERS.map((f) => (
            <button key={f.label} type="button" aria-pressed={filter === f.value} onClick={() => setFilter(f.value)}>
              {f.label}
            </button>
          ))}
        </div>
        {membership && (
          <label className="checkbox">
            <input type="checkbox" checked={notify} onChange={(e) => toggleNotify(e.target.checked)} />
            <span>Avisarme por correo</span>
          </label>
        )}
      </div>
      <ErrorNotice error={error} />

      <div className="inbox">
        <div className="inbox-list">
          {items === null ? (
            <p className="hint" style={{ padding: 16 }}>
              Cargando…
            </p>
          ) : items.length === 0 ? (
            <div style={{ padding: 20, color: 'var(--fur)' }}>
              {filter === 'Escalated' ? 'Nadie espera a una persona. El asistente está resolviendo todo.' : 'No hay conversaciones aquí.'}
            </div>
          ) : (
            items.map((c) => (
              <button key={c.id} className="inbox-item" aria-current={selected?.id === c.id} onClick={() => open(c)}>
                <div className="top">
                  <span className={`status ${c.status}`}>{STATUS_LABEL[c.status]}</span>
                  <span>{formatDate(c.updatedAt)}</span>
                </div>
                <div className="preview">{c.lastMessage ?? 'Sin mensajes'}</div>
                <div className="top">
                  <span className={`channel ${c.channel}`}>
                    {CHANNEL_LABEL[c.channel] ?? c.channel}: {contactOf(c)}
                  </span>
                  <span>{c.messageCount}</span>
                </div>
              </button>
            ))
          )}
        </div>

        <div className="thread">
          {!selected ? (
            <div style={{ padding: 28, color: 'var(--fur)' }}>Elige una conversación para leerla o responder.</div>
          ) : (
            <>
              <div className="thread-head">
                <div>
                  <strong className="thread-contact">{contactOf(selected)}</strong>
                  <span className={`status ${selected.status}`}>
                    {STATUS_LABEL[selected.status]}, por {CHANNEL_LABEL[selected.channel] ?? selected.channel}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  {selected.status !== 'Open' && (
                    <button className="button" disabled={busy} onClick={() => changeStatus('Open')}>
                      Devolver al asistente
                    </button>
                  )}
                  {selected.status !== 'Closed' && (
                    <button className="button ghost" disabled={busy} onClick={() => changeStatus('Closed')}>
                      Cerrar
                    </button>
                  )}
                </div>
              </div>
              <div className="thread-messages">
                {messages.map((m, i) => (
                  <div key={i} className={`bubble ${m.role}`}>
                    <span className="who">
                      {m.role === 'user' ? 'Cliente' : m.role === 'assistant' ? tenant.config.persona.assistantName : (m.authorName ?? 'Equipo')},{' '}
                      {formatDate(m.createdAt)}
                    </span>
                    {m.content}
                    {m.deliveryError && <span className="delivery-error">No se entregó: {m.deliveryError}</span>}
                  </div>
                ))}
                <div ref={bottom} />
              </div>
              {deliveryWarning && (
                <div className="notice error" role="alert" style={{ margin: '0 12px 8px' }}>
                  {deliveryWarning}
                </div>
              )}
              <form className="composer" onSubmit={sendReply}>
                <textarea
                  value={reply}
                  placeholder={
                    selected.status === 'Escalated'
                      ? `Escribe tu respuesta. El cliente la recibe ${isPush ? 'en su WhatsApp' : 'en el chat'}.`
                      : 'Responder aquí toma la conversación: el asistente deja de contestar hasta que la devuelvas.'
                  }
                  aria-label="Respuesta"
                  onChange={(e) => setReply(e.target.value)}
                />
                <button className="button primary" disabled={busy || !reply.trim()}>
                  Responder
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
