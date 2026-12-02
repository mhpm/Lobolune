import { useEffect, useRef, useState } from 'react'
import { api, type Tenant } from '../api'
import { Drawer } from './ui'

interface Line {
  role: 'user' | 'assistant' | 'system'
  content: string
  sources?: string[]
}

/** Chat de prueba con el mismo asistente que verán los clientes, usando la configuración guardada. */
export function TestChat({ tenant, dirty, onClose }: { tenant: Tenant; dirty: boolean; onClose: () => void }) {
  const [lines, setLines] = useState<Line[]>([{ role: 'assistant', content: tenant.config.widget.welcomeMessage }])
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
    setLines([{ role: 'assistant', content: tenant.config.widget.welcomeMessage }])
  }

  return (
    <Drawer title={`Probar a ${tenant.config.persona.assistantName}`} onClose={onClose}>
      <div className="drawer-body" style={{ background: '#fafbfd' }}>
        {dirty && <div className="notice moonlit">Tienes cambios sin guardar. El asistente usa la última configuración guardada.</div>}
        <details>
          <summary className="hint" style={{ cursor: 'pointer' }}>
            Probar como un usuario con sesión
          </summary>
          <input
            type="text"
            style={{ marginTop: 8 }}
            placeholder="Token de sesión para las acciones"
            aria-label="Token de sesión del usuario"
            value={token}
            onChange={(e) => setToken(e.target.value)}
          />
        </details>
        {lines.map((line, i) =>
          line.role === 'system' ? (
            <div key={i} className="hint" style={{ textAlign: 'center' }}>
              {line.content}
            </div>
          ) : (
            <div key={i} className={`bubble ${line.role}`}>
              {line.content}
              {line.sources && line.sources.length > 0 && <div className="sources">Basado en: {line.sources.join(', ')}</div>}
            </div>
          ),
        )}
        {busy && <div className="hint">Pensando…</div>}
        <div ref={bottom} />
      </div>
      <form className="composer" onSubmit={send}>
        <textarea
          value={text}
          placeholder="Pregunta lo que preguntaría un cliente"
          aria-label="Mensaje de prueba"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              e.currentTarget.form?.requestSubmit()
            }
          }}
        />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <button className="button primary" disabled={busy || !text.trim()}>
            Enviar
          </button>
          <button type="button" className="button ghost" onClick={restart}>
            Reiniciar
          </button>
        </div>
      </form>
    </Drawer>
  )
}
