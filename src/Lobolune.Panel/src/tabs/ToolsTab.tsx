import { useState } from 'react'
import { api, type Tenant, type ToolDefinition, type ToolParameter } from '../api'
import type { ConfigDraft } from '../useConfigDraft'
import { CloseIcon, ErrorNotice, Field, PlusIcon, Section } from '../components/ui'

const emptyTool = (): ToolDefinition => ({
  name: '',
  description: '',
  method: 'GET',
  url: 'https://',
  auth: 'EndUserToken',
  parameters: [],
  requiresConfirmation: false,
  headers: {},
})

const AUTH_LABELS: Record<ToolDefinition['auth'], string> = {
  EndUserToken: 'Con la sesión del usuario',
  TenantSecret: 'Con la clave secreta de la empresa',
  None: 'Sin autenticación',
}

export function ToolsTab({ tenant, draft, onChanged }: { tenant: Tenant; draft: ConfigDraft; onChanged: () => void }) {
  const tools = draft.draft.tools
  const setTools = (next: ToolDefinition[]) => draft.update((c) => ({ ...c, tools: next }))
  const updateTool = (index: number, change: Partial<ToolDefinition>) =>
    setTools(tools.map((t, i) => (i === index ? { ...t, ...change } : t)))

  return (
    <div>
      <Section
        title="Acciones"
        description="Consultas que el asistente puede hacer al sistema de la empresa, como ver el estado de un pedido o el saldo de una cuenta. Cada acción es un endpoint HTTP."
      >
        {tools.length === 0 && (
          <div className="empty">
            <strong>Sin acciones todavía</strong>
            El asistente puede responder con los documentos, pero no consultar datos de cada cliente.
          </div>
        )}
        {tools.map((tool, index) => (
          <details className="tool-card" key={index} open={!tool.name}>
            <summary>
              <span className="method">{tool.method}</span>
              <span>
                <strong>{tool.name || 'Acción nueva'}</strong>
                <span className="code-inline" style={{ display: 'block' }}>
                  {tool.url}
                </span>
              </span>
              <button
                type="button"
                className="icon-button"
                aria-label={`Quitar ${tool.name || 'acción'}`}
                onClick={(e) => {
                  e.preventDefault()
                  setTools(tools.filter((_, i) => i !== index))
                }}
              >
                <CloseIcon />
              </button>
            </summary>
            <div className="tool-body">
              <div className="row">
                <Field label="Nombre" hint="Sin espacios, ej: consultar_pedido">
                  {(id) => (
                    <input id={id} type="text" value={tool.name} onChange={(e) => updateTool(index, { name: e.target.value })} />
                  )}
                </Field>
                <Field label="Método">
                  {(id) => (
                    <select id={id} value={tool.method} onChange={(e) => updateTool(index, { method: e.target.value })}>
                      {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => (
                        <option key={m}>{m}</option>
                      ))}
                    </select>
                  )}
                </Field>
              </div>
              <Field label="Cuándo usarla" hint="El asistente decide en base a este texto, así que sé específico.">
                {(id) => (
                  <textarea
                    id={id}
                    rows={2}
                    value={tool.description}
                    placeholder="Consulta el estado y la fecha de entrega de un pedido por su número."
                    onChange={(e) => updateTool(index, { description: e.target.value })}
                  />
                )}
              </Field>
              <Field
                label="URL"
                hint={
                  <>
                    Usa <code>{'{nombre}'}</code> para poner un dato en la ruta, ej: <code>https://api.empresa.com/orders/{'{order_id}'}</code>
                  </>
                }
              >
                {(id) => <input id={id} type="url" value={tool.url} onChange={(e) => updateTool(index, { url: e.target.value })} />}
              </Field>
              <Field label="Cómo se identifica ante tu sistema">
                {(id) => (
                  <select id={id} value={tool.auth} onChange={(e) => updateTool(index, { auth: e.target.value as ToolDefinition['auth'] })}>
                    {Object.entries(AUTH_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <ParametersEditor
                parameters={tool.parameters}
                onChange={(parameters) => updateTool(index, { parameters })}
              />
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={tool.requiresConfirmation}
                  onChange={(e) => updateTool(index, { requiresConfirmation: e.target.checked })}
                />
                <span>
                  Modifica datos: pedir confirmación al cliente antes de ejecutarla
                </span>
              </label>
            </div>
          </details>
        ))}
        <div>
          <button type="button" className="button" onClick={() => setTools([...tools, emptyTool()])}>
            <PlusIcon /> Agregar acción
          </button>
        </div>
      </Section>

      <ToolsSecret tenant={tenant} onChanged={onChanged} />
    </div>
  )
}

function ParametersEditor({ parameters, onChange }: { parameters: ToolParameter[]; onChange: (p: ToolParameter[]) => void }) {
  const update = (index: number, change: Partial<ToolParameter>) =>
    onChange(parameters.map((p, i) => (i === index ? { ...p, ...change } : p)))

  return (
    <div className="field">
      <span className="label">Datos que necesita</span>
      {parameters.length === 0 && <span className="hint">Ninguno. Agrega los datos que el asistente debe pedir al cliente.</span>}
      {parameters.map((p, index) => (
        <div className="param-row" key={index}>
          <input type="text" aria-label="Nombre del dato" placeholder="order_id" value={p.name} onChange={(e) => update(index, { name: e.target.value })} />
          <select aria-label="Tipo" value={p.type} onChange={(e) => update(index, { type: e.target.value as ToolParameter['type'] })}>
            <option value="string">Texto</option>
            <option value="integer">Entero</option>
            <option value="number">Número</option>
            <option value="boolean">Sí / no</option>
          </select>
          <input
            type="text"
            aria-label="Descripción del dato"
            placeholder="Número de pedido, ej. 4512"
            value={p.description}
            onChange={(e) => update(index, { description: e.target.value })}
          />
          <label className="checkbox">
            <input type="checkbox" checked={p.required} onChange={(e) => update(index, { required: e.target.checked })} />
            <span>Obligatorio</span>
          </label>
          <button type="button" className="icon-button" aria-label="Quitar dato" onClick={() => onChange(parameters.filter((_, i) => i !== index))}>
            <CloseIcon />
          </button>
        </div>
      ))}
      <div>
        <button
          type="button"
          className="button ghost"
          onClick={() => onChange([...parameters, { name: '', type: 'string', description: '', required: true }])}
        >
          <PlusIcon /> Agregar dato
        </button>
      </div>
    </div>
  )
}

function ToolsSecret({ tenant, onChanged }: { tenant: Tenant; onChanged: () => void }) {
  const [value, setValue] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [saved, setSaved] = useState(false)

  async function save(secret: string | null) {
    setSaving(true)
    setError(null)
    try {
      await api.setToolsSecret(tenant.id, secret)
      setValue('')
      setSaved(true)
      onChanged()
    } catch (e) {
      setError(e)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Section
      title="Clave secreta para tus APIs"
      description="Para las acciones que se identifican con la clave secreta de la empresa. Lobolune la envía como Authorization: Bearer."
    >
      <div className={`notice ${tenant.hasToolsSecret ? 'success' : ''}`}>
        {tenant.hasToolsSecret ? 'Hay una clave guardada. Por seguridad no se muestra.' : 'No hay ninguna clave guardada.'}
      </div>
      <Field label={tenant.hasToolsSecret ? 'Reemplazar clave' : 'Clave'}>
        {(id) => (
          <input
            id={id}
            type="password"
            autoComplete="off"
            value={value}
            onChange={(e) => {
              setValue(e.target.value)
              setSaved(false)
            }}
          />
        )}
      </Field>
      <ErrorNotice error={error} />
      {saved && <div className="notice success">Clave guardada.</div>}
      <div className="form-actions">
        <button className="button primary" disabled={!value || saving} onClick={() => save(value)}>
          Guardar clave
        </button>
        {tenant.hasToolsSecret && (
          <button className="button danger" disabled={saving} onClick={() => save(null)}>
            Quitar clave
          </button>
        )}
      </div>
    </Section>
  )
}
