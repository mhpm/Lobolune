import { useEffect, useRef, useState } from 'react'
import { ArrowUpIcon, FileTextIcon, RotateCcwIcon, UserRoundIcon } from 'lucide-react'
import { api, type Tenant } from '@/api'
import { Notice } from '@/components/common'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

interface Line {
  role: 'user' | 'assistant' | 'system'
  content: string
  sources?: string[]
}

/** Chat de prueba con el mismo asistente que verán los clientes, usando la configuración guardada. */
export function TestChat({
  tenant,
  dirty,
  open,
  onOpenChange,
}: {
  tenant: Tenant
  dirty: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const welcome = (): Line[] => [{ role: 'assistant', content: tenant.config.widget.welcomeMessage }]
  const [lines, setLines] = useState<Line[]>(welcome)
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const bottom = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' })
  }, [lines, busy])

  async function send(e: React.FormEvent) {
    e.preventDefault()
    const message = text.trim()
    if (!message || busy) return
    setText('')
    setLines((l) => [...l, { role: 'user', content: message }])
    setBusy(true)
    try {
      const r = await api.playground(tenant.id, message, conversationId, token)
      setConversationId(r.conversationId)
      setLines((l) => [
        ...l,
        { role: 'assistant', content: r.reply, sources: r.sources },
        ...(r.escalated ? [{ role: 'system' as const, content: 'El asistente pasó esta conversación a una persona.' }] : []),
      ])
    } catch (err) {
      setLines((l) => [...l, { role: 'system', content: err instanceof Error ? err.message : 'Error' }])
    } finally {
      setBusy(false)
    }
  }

  function restart() {
    setConversationId(null)
    setLines(welcome())
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 sm:max-w-md">
        <SheetHeader className="border-b pr-12">
          <SheetTitle>Probar a {tenant.config.persona.assistantName}</SheetTitle>
          <SheetDescription>Responde igual que en el sitio, con la configuración guardada.</SheetDescription>
        </SheetHeader>

        <div className="flex flex-1 flex-col gap-3 overflow-y-auto bg-muted/30 p-4">
          {dirty && <Notice tone="warning">Tienes cambios sin guardar. El asistente usa la última configuración guardada.</Notice>}
          <Collapsible>
            <CollapsibleTrigger className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground">
              <UserRoundIcon className="size-3.5" /> Probar como un usuario con sesión
            </CollapsibleTrigger>
            <CollapsibleContent className="pt-2">
              <Input
                placeholder="Token de sesión para las acciones"
                aria-label="Token de sesión del usuario"
                value={token}
                onChange={(e) => setToken(e.target.value)}
              />
            </CollapsibleContent>
          </Collapsible>

          {lines.map((line, i) =>
            line.role === 'system' ? (
              <p key={i} className="py-1 text-center text-xs text-muted-foreground">
                {line.content}
              </p>
            ) : (
              <div
                key={i}
                className={cn(
                  'max-w-[85%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed whitespace-pre-wrap',
                  line.role === 'user'
                    ? 'self-end rounded-br-md bg-primary text-primary-foreground'
                    : 'self-start rounded-bl-md border bg-card',
                )}
              >
                {line.content}
                {line.sources && line.sources.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1 border-t pt-2">
                    {line.sources.map((s) => (
                      <span key={s} className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[0.7rem] text-muted-foreground">
                        <FileTextIcon className="size-3" /> {s}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ),
          )}
          {busy && (
            <div className="flex gap-1 self-start rounded-2xl rounded-bl-md border bg-card px-3.5 py-3" aria-label="Pensando">
              {[0, 1, 2].map((d) => (
                <span key={d} className="size-1.5 animate-bounce rounded-full bg-muted-foreground/60" style={{ animationDelay: `${d * 120}ms` }} />
              ))}
            </div>
          )}
          <div ref={bottom} />
        </div>

        <form onSubmit={send} className="border-t p-3">
          <div className="flex items-end gap-2 rounded-xl border bg-card p-1.5 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30">
            <Textarea
              value={text}
              rows={1}
              placeholder="Pregunta lo que preguntaría un cliente"
              aria-label="Mensaje de prueba"
              className="max-h-40 min-h-9 resize-none border-0 bg-transparent shadow-none focus-visible:ring-0 dark:bg-transparent"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  e.currentTarget.form?.requestSubmit()
                }
              }}
            />
            <Button size="icon" disabled={busy || !text.trim()} aria-label="Enviar">
              <ArrowUpIcon />
            </Button>
          </div>
          <div className="mt-2 flex items-center justify-between">
            <span className="text-xs text-muted-foreground">Shift+Enter para una nueva línea</span>
            <Button type="button" variant="ghost" size="xs" className="text-muted-foreground" onClick={restart}>
              <RotateCcwIcon /> Reiniciar
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  )
}
