import { useCallback, useEffect, useState } from 'react'
import { ArchiveIcon, ArrowLeftIcon, ChevronLeftIcon, ChevronRightIcon, HistoryIcon, RotateCcwIcon, SearchIcon, Trash2Icon, XIcon } from 'lucide-react'
import { toast } from 'sonner'
import { api, type ConversationSummary, type HistoryPage, type Message, type Tenant } from '@/api'
import { ErrorNotice, formatDate } from '@/components/common'
import { useConfirm } from '@/components/confirm'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { CHANNEL_LABEL, MessageList, contactOf } from '@/tabs/ConversationsTab'

const ALL_CHANNELS = 'all'

/** "2026-12-01" (fecha local del navegador) → instante ISO. `endOfDay` apunta al inicio del día siguiente. */
function toInstant(date: string, endOfDay = false) {
  const d = new Date(`${date}T00:00`)
  if (endOfDay) d.setDate(d.getDate() + 1)
  return d.toISOString()
}

export function HistoryTab({ tenant, isAdmin }: { tenant: Tenant; isAdmin: boolean }) {
  const confirm = useConfirm()
  const [search, setSearch] = useState('')
  const [q, setQ] = useState('')
  const [channel, setChannel] = useState(ALL_CHANNELS)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<HistoryPage | null>(null)
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const [selected, setSelected] = useState<ConversationSummary | null>(null)
  const [messages, setMessages] = useState<Message[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)

  // Busca al dejar de escribir.
  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(search.trim())
      setPage(1)
    }, 300)
    return () => clearTimeout(timer)
  }, [search])

  const load = useCallback(async () => {
    try {
      setError(null)
      const result = await api.history(tenant.id, {
        q,
        channel: channel === ALL_CHANNELS ? undefined : channel,
        from: from ? toInstant(from) : undefined,
        to: to ? toInstant(to, true) : undefined,
        page,
      })
      // Si se borró la última de una página, vuelve a la anterior.
      if (result.items.length === 0 && page > 1) {
        setPage(page - 1)
        return
      }
      setData(result)
    } catch (e) {
      setError(e)
    }
  }, [tenant.id, q, channel, from, to, page])

  useEffect(() => {
    setData(null)
    setChecked(new Set())
    load()
  }, [load])

  useEffect(() => {
    if (!selected) return
    setMessages(null)
    api.messages(tenant.id, selected.id).then(setMessages).catch(setError)
  }, [tenant.id, selected])

  const filtered = q !== '' || channel !== ALL_CHANNELS || from !== '' || to !== ''

  function clearFilters() {
    setSearch('')
    setQ('')
    setChannel(ALL_CHANNELS)
    setFrom('')
    setTo('')
    setPage(1)
  }

  function toggle(id: string, on: boolean) {
    setChecked((prev) => {
      const next = new Set(prev)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
  }

  const pageIds = data?.items.map((c) => c.id) ?? []
  const allChecked = pageIds.length > 0 && pageIds.every((id) => checked.has(id))

  async function remove(ids: string[]) {
    const one = ids.length === 1
    const ok = await confirm({
      title: one ? '¿Eliminar esta conversación?' : `¿Eliminar ${ids.length} conversaciones?`,
      description: 'Se borran para siempre con todos sus mensajes. No se puede deshacer.',
      confirmLabel: 'Eliminar definitivamente',
      destructive: true,
    })
    if (!ok) return

    setBusy(true)
    try {
      if (one) await api.deleteConversation(tenant.id, ids[0])
      else await api.deleteConversations(tenant.id, ids)
      toast.success(one ? 'Conversación eliminada' : `${ids.length} conversaciones eliminadas`)
      if (selected && ids.includes(selected.id)) setSelected(null)
      setChecked(new Set())
      await load()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  async function reopen() {
    if (!selected) return
    setBusy(true)
    try {
      await api.setStatus(tenant.id, selected.id, 'Open')
      toast.success('Conversación reabierta', { description: 'Volvió a Conversaciones, con el asistente.' })
      setSelected(null)
      await load()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por contacto, número o texto de los mensajes"
            aria-label="Buscar en el historial"
            className="pl-8"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={channel}
            onValueChange={(v) => {
              setChannel(v)
              setPage(1)
            }}
          >
            <SelectTrigger className="w-40" aria-label="Canal">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_CHANNELS}>Todos los canales</SelectItem>
              {Object.entries(CHANNEL_LABEL).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            type="date"
            value={from}
            max={to || undefined}
            onChange={(e) => {
              setFrom(e.target.value)
              setPage(1)
            }}
            aria-label="Desde"
            className="w-36"
          />
          <span className="text-sm text-muted-foreground">a</span>
          <Input
            type="date"
            value={to}
            min={from || undefined}
            onChange={(e) => {
              setTo(e.target.value)
              setPage(1)
            }}
            aria-label="Hasta"
            className="w-36"
          />
          {filtered && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              <XIcon /> Limpiar
            </Button>
          )}
        </div>
      </div>
      <ErrorNotice error={error} />

      <div className="grid h-[calc(100svh-17rem)] min-h-[460px] overflow-hidden rounded-xl border bg-card shadow-xs lg:grid-cols-[360px_1fr]">
        <div className={cn('flex min-h-0 flex-col border-r', selected && 'max-lg:hidden')}>
          <div className="flex h-11 shrink-0 items-center gap-2 border-b px-4 text-xs text-muted-foreground">
            {isAdmin && pageIds.length > 0 && (
              <Checkbox
                checked={allChecked}
                onCheckedChange={(on) => setChecked(on ? new Set(pageIds) : new Set())}
                aria-label="Seleccionar las de esta página"
              />
            )}
            {checked.size > 0 ? (
              <>
                <span className="font-medium text-foreground">{checked.size} seleccionadas</span>
                <Button variant="destructive" size="xs" className="ml-auto" disabled={busy} onClick={() => remove([...checked])}>
                  <Trash2Icon /> Eliminar
                </Button>
              </>
            ) : (
              <span>
                {data === null ? 'Cargando…' : `${data.total} ${data.total === 1 ? 'conversación cerrada' : 'conversaciones cerradas'}`}
              </span>
            )}
          </div>

          <div className="flex-1 overflow-y-auto">
            {data === null ? (
              <div className="flex flex-col gap-px">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="flex flex-col gap-2 border-b p-4">
                    <div className="h-3 w-1/3 animate-pulse rounded bg-muted" />
                    <div className="h-3 w-4/5 animate-pulse rounded bg-muted" />
                  </div>
                ))}
              </div>
            ) : data.items.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center">
                <div className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  {filtered ? <SearchIcon className="size-5" /> : <ArchiveIcon className="size-5" />}
                </div>
                <p className="text-sm font-medium">{filtered ? 'Nada coincide' : 'El historial está vacío'}</p>
                <p className="text-xs text-muted-foreground">
                  {filtered ? 'Prueba con otras palabras o fechas.' : 'Cuando cierres una conversación, quedará guardada aquí.'}
                </p>
              </div>
            ) : (
              data.items.map((c) => (
                <div
                  key={c.id}
                  className={cn(
                    'flex items-start gap-3 border-b px-4 py-3 transition-colors hover:bg-muted/50',
                    selected?.id === c.id && 'bg-accent/60 hover:bg-accent/60',
                  )}
                >
                  {isAdmin && (
                    <Checkbox
                      className="mt-0.5"
                      checked={checked.has(c.id)}
                      onCheckedChange={(on) => toggle(c.id, on === true)}
                      aria-label={`Seleccionar ${contactOf(c)}`}
                    />
                  )}
                  <button
                    aria-current={selected?.id === c.id}
                    onClick={() => setSelected(c)}
                    className="flex min-w-0 flex-1 flex-col gap-1 text-left outline-none focus-visible:underline"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm font-medium">{contactOf(c)}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">{formatDate(c.updatedAt)}</span>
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
                </div>
              ))
            )}
          </div>

          {data && totalPages > 1 && (
            <div className="flex h-11 shrink-0 items-center justify-between border-t px-3 text-xs text-muted-foreground">
              <Button variant="ghost" size="icon-sm" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Página anterior">
                <ChevronLeftIcon />
              </Button>
              <span>
                Página {page} de {totalPages}
              </span>
              <Button variant="ghost" size="icon-sm" disabled={page >= totalPages} onClick={() => setPage(page + 1)} aria-label="Página siguiente">
                <ChevronRightIcon />
              </Button>
            </div>
          )}
        </div>

        <div className={cn('flex min-h-0 min-w-0 flex-col', !selected && 'max-lg:hidden')}>
          {!selected ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center text-muted-foreground">
              <HistoryIcon className="size-6" />
              <p className="text-sm">Elige una conversación para leerla.</p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-3">
                <Button variant="ghost" size="icon-sm" className="-ml-1 lg:hidden" onClick={() => setSelected(null)} aria-label="Volver a la lista">
                  <ArrowLeftIcon />
                </Button>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{contactOf(selected)}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {CHANNEL_LABEL[selected.channel] ?? selected.channel}, del {formatDate(selected.createdAt)} al {formatDate(selected.updatedAt)}
                  </p>
                </div>
                <div className="flex gap-1.5">
                  <Button variant="outline" size="sm" disabled={busy} onClick={reopen}>
                    <RotateCcwIcon /> Reabrir
                  </Button>
                  {isAdmin && (
                    <Button variant="ghost" size="sm" disabled={busy} className="text-destructive hover:text-destructive" onClick={() => remove([selected.id])}>
                      <Trash2Icon /> Eliminar
                    </Button>
                  )}
                </div>
              </div>
              <div className="flex flex-1 flex-col gap-3 overflow-y-auto bg-muted/25 p-4">
                {messages === null ? (
                  <p className="text-sm text-muted-foreground">Cargando mensajes…</p>
                ) : (
                  <MessageList messages={messages} assistantName={tenant.config.persona.assistantName} />
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
