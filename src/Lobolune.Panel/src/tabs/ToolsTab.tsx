import { useState } from 'react'
import { ChevronDownIcon, LockKeyholeIcon, PlusIcon, Trash2Icon, XIcon, ZapIcon } from 'lucide-react'
import { api, type Tenant, type ToolDefinition, type ToolParameter } from '@/api'
import type { ConfigDraft } from '@/useConfigDraft'
import { EmptyState, ErrorNotice, Field, FieldRow, Notice, Section } from '@/components/common'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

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

const METHOD_COLORS: Record<string, string> = {
  GET: 'bg-sky-50 text-sky-700',
  POST: 'bg-emerald-50 text-emerald-700',
  PUT: 'bg-amber-50 text-amber-800',
  PATCH: 'bg-amber-50 text-amber-800',
  DELETE: 'bg-red-50 text-red-700',
}

export function ToolsTab({ tenant, draft, onChanged }: { tenant: Tenant; draft: ConfigDraft; onChanged: () => void }) {
  const tools = draft.draft.tools
  const setTools = (next: ToolDefinition[]) => draft.update((c) => ({ ...c, tools: next }))
  const updateTool = (index: number, change: Partial<ToolDefinition>) => setTools(tools.map((t, i) => (i === index ? { ...t, ...change } : t)))

  return (
    <>
      <Section
        title="Acciones"
        description="Consultas que el asistente puede hacer al sistema de la empresa, como ver el estado de un pedido o el saldo de una cuenta. Cada acción es un endpoint HTTP."
        action={
          tools.length > 0 && (
            <Button variant="outline" size="sm" onClick={() => setTools([...tools, emptyTool()])}>
              <PlusIcon /> Agregar acción
            </Button>
          )
        }
      >
        {tools.length === 0 ? (
          <EmptyState
            icon={ZapIcon}
            title="Sin acciones todavía"
            action={
              <Button onClick={() => setTools([emptyTool()])}>
                <PlusIcon /> Agregar acción
              </Button>
            }
          >
            El asistente puede responder con los documentos, pero no consultar datos de cada cliente.
          </EmptyState>
        ) : (
          <div className="flex flex-col gap-3">
            {tools.map((tool, index) => (
              <Collapsible key={index} defaultOpen={!tool.name} className="group/tool rounded-lg border">
                <div className="flex items-center gap-2 pr-2">
                  <CollapsibleTrigger className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-3 py-2.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                    <span className={cn('w-14 shrink-0 rounded-md py-0.5 text-center font-mono text-[0.7rem] font-semibold', METHOD_COLORS[tool.method] ?? 'bg-muted')}>
                      {tool.method}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{tool.name || 'Acción nueva'}</span>
                      <span className="block truncate font-mono text-xs text-muted-foreground">{tool.url}</span>
                    </span>
                    {tool.requiresConfirmation && (
                      <Badge variant="outline" className="max-sm:hidden">
                        Pide confirmación
                      </Badge>
                    )}
                    <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]/tool:rotate-180" />
                  </CollapsibleTrigger>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="text-muted-foreground hover:text-destructive"
                    aria-label={`Quitar ${tool.name || 'acción'}`}
                    onClick={() => setTools(tools.filter((_, i) => i !== index))}
                  >
                    <Trash2Icon />
                  </Button>
                </div>
                <CollapsibleContent>
                  <div className="flex flex-col gap-5 border-t p-4">
                    <FieldRow className="sm:grid-cols-[1fr_140px]">
                      <Field label="Nombre" hint="Sin espacios, ej: consultar_pedido">
                        {(id) => <Input id={id} className="font-mono" value={tool.name} onChange={(e) => updateTool(index, { name: e.target.value })} />}
                      </Field>
                      <Field label="Método">
                        {(id) => (
                          <Select value={tool.method} onValueChange={(method) => updateTool(index, { method })}>
                            <SelectTrigger id={id} className="w-full font-mono">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => (
                                <SelectItem key={m} value={m} className="font-mono">
                                  {m}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      </Field>
                    </FieldRow>
                    <Field label="Cuándo usarla" hint="El asistente decide en base a este texto, así que sé específico.">
                      {(id) => (
                        <Textarea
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
                      {(id) => <Input id={id} type="url" className="font-mono" value={tool.url} onChange={(e) => updateTool(index, { url: e.target.value })} />}
                    </Field>
                    <Field label="Cómo se identifica ante tu sistema">
                      {(id) => (
                        <Select value={tool.auth} onValueChange={(auth) => updateTool(index, { auth: auth as ToolDefinition['auth'] })}>
                          <SelectTrigger id={id} className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {Object.entries(AUTH_LABELS).map(([value, label]) => (
                              <SelectItem key={value} value={value}>
                                {label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    </Field>
                    <ParametersEditor parameters={tool.parameters} onChange={(parameters) => updateTool(index, { parameters })} />
                    <div className="flex items-start gap-3 rounded-lg bg-muted/50 p-3">
                      <Switch
                        id={`confirm-${index}`}
                        checked={tool.requiresConfirmation}
                        onCheckedChange={(requiresConfirmation) => updateTool(index, { requiresConfirmation })}
                      />
                      <Label htmlFor={`confirm-${index}`} className="flex-col items-start gap-0.5 font-normal">
                        <span className="font-medium">Pedir confirmación antes de ejecutarla</span>
                        <span className="text-xs text-muted-foreground">Actívalo si la acción modifica datos.</span>
                      </Label>
                    </div>
                  </div>
                </CollapsibleContent>
              </Collapsible>
            ))}
          </div>
        )}
      </Section>

      <ToolsSecret tenant={tenant} onChanged={onChanged} />
    </>
  )
}

function ParametersEditor({ parameters, onChange }: { parameters: ToolParameter[]; onChange: (p: ToolParameter[]) => void }) {
  const update = (index: number, change: Partial<ToolParameter>) => onChange(parameters.map((p, i) => (i === index ? { ...p, ...change } : p)))

  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium">Datos que necesita</span>
      {parameters.length === 0 && <p className="text-xs text-muted-foreground">Ninguno. Agrega los datos que el asistente debe pedir al cliente.</p>}
      {parameters.map((p, index) => (
        <div key={index} className="grid grid-cols-[1fr_auto] items-center gap-2 rounded-lg border p-2 sm:grid-cols-[150px_110px_1fr_auto_auto] sm:border-0 sm:p-0">
          <Input className="font-mono" aria-label="Nombre del dato" placeholder="order_id" value={p.name} onChange={(e) => update(index, { name: e.target.value })} />
          <Select value={p.type} onValueChange={(type) => update(index, { type: type as ToolParameter['type'] })}>
            <SelectTrigger aria-label="Tipo" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="string">Texto</SelectItem>
              <SelectItem value="integer">Entero</SelectItem>
              <SelectItem value="number">Número</SelectItem>
              <SelectItem value="boolean">Sí / no</SelectItem>
            </SelectContent>
          </Select>
          <Input
            className="max-sm:col-span-2"
            aria-label="Descripción del dato"
            placeholder="Número de pedido, ej. 4512"
            value={p.description}
            onChange={(e) => update(index, { description: e.target.value })}
          />
          <label className="flex items-center gap-2 text-sm whitespace-nowrap">
            <Checkbox checked={p.required} onCheckedChange={(v) => update(index, { required: v === true })} />
            Obligatorio
          </label>
          <Button variant="ghost" size="icon" className="justify-self-end text-muted-foreground" aria-label="Quitar dato" onClick={() => onChange(parameters.filter((_, i) => i !== index))}>
            <XIcon />
          </Button>
        </div>
      ))}
      <div>
        <Button variant="outline" size="sm" onClick={() => onChange([...parameters, { name: '', type: 'string', description: '', required: true }])}>
          <PlusIcon /> Agregar dato
        </Button>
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
      description={
        <>
          Para las acciones que se identifican con la clave secreta de la empresa. Lobolune la envía como <code>Authorization: Bearer</code>.
        </>
      }
    >
      <div className="flex items-center gap-2 text-sm">
        <LockKeyholeIcon className={cn('size-4', tenant.hasToolsSecret ? 'text-emerald-600' : 'text-muted-foreground')} />
        {tenant.hasToolsSecret ? 'Hay una clave guardada. Por seguridad no se muestra.' : 'No hay ninguna clave guardada.'}
      </div>
      <Field label={tenant.hasToolsSecret ? 'Reemplazar clave' : 'Clave'}>
        {(id) => (
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              id={id}
              type="password"
              autoComplete="off"
              value={value}
              onChange={(e) => {
                setValue(e.target.value)
                setSaved(false)
              }}
            />
            <div className="flex shrink-0 gap-2">
              <Button disabled={!value || saving} onClick={() => save(value)}>
                Guardar clave
              </Button>
              {tenant.hasToolsSecret && (
                <Button variant="destructive" disabled={saving} onClick={() => save(null)}>
                  Quitar
                </Button>
              )}
            </div>
          </div>
        )}
      </Field>
      <ErrorNotice error={error} />
      {saved && <Notice tone="success">Clave guardada.</Notice>}
    </Section>
  )
}
