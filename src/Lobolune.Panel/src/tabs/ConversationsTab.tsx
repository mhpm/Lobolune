import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeftIcon, BotIcon, CheckIcon, InboxIcon, MessageCircleIcon, SendIcon, UserRoundCheckIcon } from 'lucide-react'
import { toast } from 'sonner'
import { api, type ConversationStatus, type ConversationSummary, type Me, type Message, type Tenant } from '@/api'
import { ErrorNotice, Notice, Segmented, formatDate, timeAgo } from '@/components/common'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

type Filter = Exclude<ConversationStatus, 'Closed'> | 'all'

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'Escalated', label: 'Esperan a una persona' },
  { value: 'Open', label: 'Con el asistente' },
  { value: 'all', label: 'Todas las activas' },
]

const STATUS: Record<ConversationStatus, { label: string; className: string }> = {
  Open: { label: 'Con el asistente', className: 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300' },
  Escalated: { label: 'Espera a una persona', className: 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300' },
  Closed: { label: 'Cerrada', className: 'bg-muted text-muted-foreground' },
}

export const CHANNEL_LABEL: Record<string, string> = {
  whatsapp: 'WhatsApp',
  web: 'Chat del sitio',
  api: 'API',
  prueba: 'Prueba del panel',
}

const REFRESH_MS = 10000

export function contactOf(c: ConversationSummary) {
  if (c.channel === 'prueba') return 'Prueba desde el panel'
  if (c.channel === 'whatsapp') return c.contactName ? `${c.contactName}, +${c.externalUserId}` : `+${c.externalUserId}`
  return c.contactName ?? (c.externalUserId ? `Usuario ${c.externalUserId}` : 'Visitante')
}

export function StatusBadge({ status }: { status: ConversationStatus }) {
  return (
    <Badge variant="secondary" className={cn('rounded-md font-medium', STATUS[status].className)}>
      {STATUS[status].label}
    </Badge>
  )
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
  const [filter, setFilter] = useState<Filter>(conversationId ? 'all' : tenant.escalatedCount > 0 ? 'Escalated' : 'all')
  const [items, setItems] = useState<ConversationSummary[] | null>(null)
  const [selected, setSelected] = useState<ConversationSummary | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [deliveryWarning, setDeliveryWarning] = useState<string | null>(null)
  const thread = useRef<HTMLDivElement>(null)
  const lastCount = useRef(0)

  const membership = me.memberships.find((m) => m.tenantId === tenant.id)
  const [notify, setNotify] = useState(membership?.notifyOnEscalation ?? false)

  const loadList = useCallback(async () => {
    try {
      setItems(await api.conversations(tenant.id, filter === 'all' ? undefined : filter))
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

  // Baja al final solo cuando llegan mensajes nuevos, no en cada actualización. Mueve solo la caja de
  // mensajes: scrollIntoView también desplazaría la página entera.
  useEffect(() => {
    const box = thread.current
    if (box && messages.length !== lastCount.current) box.scrollTop = box.scrollHeight
    lastCount.current = messages.length
  }, [messages])

  function open(conversation: ConversationSummary) {
    setDeliveryWarning(null)
    setMessages([])
    lastCount.current = 0
    setSelected(conversation)
    window.history.replaceState(null, '', `#/t/${tenant.id}/conversaciones/${conversation.id}`)
  }

  function back() {
    setSelected(null)
    window.history.replaceState(null, '', `#/t/${tenant.id}/conversaciones`)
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
      if (status === 'Closed') {
        toast.success('Conversación cerrada', { description: 'La encuentras en Historial.' })
        back()
      } else {
        setSelected({ ...selected, status })
      }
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
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Segmented label="Filtrar conversaciones" value={filter} options={FILTERS} onChange={setFilter} />
        {membership && (
          <div className="flex items-center gap-2">
            <Switch id="notify-me" checked={notify} onCheckedChange={toggleNotify} />
            <Label htmlFor="notify-me" className="font-normal text-muted-foreground">
              Avisarme por correo
            </Label>
          </div>
        )}
      </div>
      <ErrorNotice error={error} />

      <div className="grid h-[calc(100svh-17rem)] min-h-[460px] overflow-hidden rounded-xl border bg-card shadow-xs lg:grid-cols-[320px_1fr]">
        <div className={cn('flex min-h-0 flex-col border-r', selected && 'max-lg:hidden')}>
          <div className="flex-1 overflow-y-auto">
            {items === null ? (
              <div className="flex flex-col gap-px">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="flex flex-col gap-2 border-b p-4">
                    <div className="h-3 w-1/3 animate-pulse rounded bg-muted" />
                    <div className="h-3 w-4/5 animate-pulse rounded bg-muted" />
                  </div>
                ))}
              </div>
            ) : items.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center">
                <div className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  {filter === 'Escalated' ? <CheckIcon className="size-5" /> : <InboxIcon className="size-5" />}
                </div>
                <p className="text-sm font-medium">{filter === 'Escalated' ? 'Nadie espera a una persona' : 'Sin conversaciones'}</p>
                <p className="text-xs text-muted-foreground">
                  {filter === 'Escalated' ? 'El asistente está resolviendo todo.' : 'Aparecerán aquí cuando lleguen.'}
                </p>
              </div>
            ) : (
              items.map((c) => (
                <button
                  key={c.id}
                  aria-current={selected?.id === c.id}
                  onClick={() => open(c)}
                  className="relative flex w-full flex-col gap-1 border-b px-4 py-3 text-left transition-colors outline-none hover:bg-muted/50 focus-visible:bg-muted aria-current:bg-accent/60"
                >
                  {c.status === 'Escalated' && <span className="absolute top-4 left-1.5 size-1.5 rounded-full bg-amber-500" aria-hidden="true" />}
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-sm font-medium">{contactOf(c)}</span>
                    <span className="shrink-0 text-xs text-muted-foreground" title={formatDate(c.updatedAt)}>
                      {timeAgo(c.updatedAt)}
                    </span>
                  </div>
                  <p className="line-clamp-2 text-[0.8rem] leading-snug text-muted-foreground">{c.lastMessage ?? 'Sin mensajes'}</p>
                  <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                    <span>{CHANNEL_LABEL[c.channel] ?? c.channel}</span>
                    <span aria-hidden="true">/</span>
                    <span>
                      {c.messageCount} {c.messageCount === 1 ? 'mensaje' : 'mensajes'}
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        <div className={cn('flex min-h-0 min-w-0 flex-col', !selected && 'max-lg:hidden')}>
          {!selected ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center text-muted-foreground">
              <MessageCircleIcon className="size-6" />
              <p className="text-sm">Elige una conversación para leerla o responder.</p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-3">
                <Button variant="ghost" size="icon-sm" className="-ml-1 lg:hidden" onClick={back} aria-label="Volver a la lista">
                  <ArrowLeftIcon />
                </Button>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{contactOf(selected)}</p>
                  <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                    <StatusBadge status={selected.status} />
                    <span>por {CHANNEL_LABEL[selected.channel] ?? selected.channel}</span>
                  </div>
                </div>
                <div className="flex gap-1.5">
                  {selected.status !== 'Open' && (
                    <Button variant="outline" size="sm" disabled={busy} onClick={() => changeStatus('Open')}>
                      <BotIcon /> Devolver al asistente
                    </Button>
                  )}
                  {selected.status !== 'Closed' && (
                    <Button variant="ghost" size="sm" disabled={busy} onClick={() => changeStatus('Closed')}>
                      <CheckIcon /> Cerrar
                    </Button>
                  )}
                </div>
              </div>

              <div ref={thread} className="flex flex-1 flex-col gap-3 overflow-y-auto bg-muted/25 p-4">
                <MessageList messages={messages} assistantName={tenant.config.persona.assistantName} />
              </div>

              {deliveryWarning && (
                <Notice tone="error" className="mx-4 mt-3 w-auto">
                  {deliveryWarning}
                </Notice>
              )}
              <form onSubmit={sendReply} className="p-3">
                <div className="flex items-end gap-2 rounded-xl border bg-card p-1.5 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30">
                  <Textarea
                    value={reply}
                    rows={2}
                    placeholder={
                      selected.status === 'Escalated'
                        ? `Escribe tu respuesta. El cliente la recibe ${isPush ? 'en su WhatsApp' : 'en el chat'}.`
                        : 'Responder aquí toma la conversación: el asistente deja de contestar hasta que la devuelvas.'
                    }
                    aria-label="Respuesta"
                    className="max-h-48 min-h-12 resize-none border-0 bg-transparent shadow-none focus-visible:ring-0 dark:bg-transparent"
                    onChange={(e) => setReply(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                        e.preventDefault()
                        e.currentTarget.form?.requestSubmit()
                      }
                    }}
                  />
                  <Button disabled={busy || !reply.trim()}>
                    <SendIcon /> Responder
                  </Button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

export function MessageList({ messages, assistantName }: { messages: Message[]; assistantName: string }) {
  return (
    <>
      {messages.map((m, i) => {
        const mine = m.role !== 'user'
        const who = m.role === 'user' ? 'Cliente' : m.role === 'assistant' ? assistantName : (m.authorName ?? 'Equipo')
        return (
          <div key={i} className={cn('flex max-w-[80%] flex-col gap-1', mine ? 'items-end self-end' : 'items-start self-start')}>
            <span className="flex items-center gap-1 px-1 text-[0.7rem] text-muted-foreground">
              {m.role === 'human' && <UserRoundCheckIcon className="size-3" />}
              {who}, {formatDate(m.createdAt)}
            </span>
            <div
              className={cn(
                'rounded-2xl px-3.5 py-2 text-sm leading-relaxed whitespace-pre-wrap',
                m.role === 'user' && 'rounded-bl-md border bg-card',
                m.role === 'assistant' && 'rounded-br-md bg-secondary',
                m.role === 'human' && 'rounded-br-md bg-primary text-primary-foreground',
              )}
            >
              {m.content}
            </div>
            {m.deliveryError && <span className="px-1 text-xs text-destructive">No se entregó: {m.deliveryError}</span>}
          </div>
        )
      })}
    </>
  )
}
