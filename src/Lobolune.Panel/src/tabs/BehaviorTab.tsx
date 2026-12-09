import type { ConfigDraft } from '@/useConfigDraft'
import { Field, FieldRow, ListEditor, Section } from '@/components/common'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'

export function BehaviorTab({ draft: { draft, update } }: { draft: ConfigDraft }) {
  const persona = draft.persona
  const escalation = draft.escalation
  const setPersona = (change: Partial<typeof persona>) => update((c) => ({ ...c, persona: { ...c.persona, ...change } }))
  const setEscalation = (change: Partial<typeof escalation>) => update((c) => ({ ...c, escalation: { ...c.escalation, ...change } }))

  return (
    <>
      <Section title="Personalidad" description="Cómo se presenta el asistente ante los clientes de esta empresa.">
        <FieldRow>
          <Field label="Nombre del asistente">
            {(id) => <Input id={id} value={persona.assistantName} onChange={(e) => setPersona({ assistantName: e.target.value })} />}
          </Field>
          <Field label="Nombre de la empresa" hint="Vacío: se usa el nombre de la empresa en Lobolune.">
            {(id) => <Input id={id} value={persona.companyName} onChange={(e) => setPersona({ companyName: e.target.value })} />}
          </Field>
        </FieldRow>
        <FieldRow>
          <Field label="Tono" hint="Por ejemplo: cercano y claro, formal, con humor ligero.">
            {(id) => <Input id={id} value={persona.tone} onChange={(e) => setPersona({ tone: e.target.value })} />}
          </Field>
          <Field label="Idioma principal" hint="Si el cliente escribe en otro idioma, responde en el suyo.">
            {(id) => (
              <Select value={persona.language} onValueChange={(language) => setPersona({ language })}>
                <SelectTrigger id={id} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="es">Español</SelectItem>
                  <SelectItem value="en">Inglés</SelectItem>
                  <SelectItem value="pt">Portugués</SelectItem>
                  {persona.language && !['es', 'en', 'pt'].includes(persona.language) &&<SelectItem value={persona.language}>{persona.language}</SelectItem>}
                </SelectContent>
              </Select>
            )}
          </Field>
        </FieldRow>
      </Section>

      <Section title="Reglas" description="Lo que el asistente siempre debe cumplir. Escríbelas como se las explicarías a una persona nueva en el equipo.">
        <ListEditor
          multiline
          items={draft.rules}
          onChange={(rules) => update((c) => ({ ...c, rules }))}
          placeholder="Ej: No compartas información de facturación si el usuario no ha iniciado sesión."
          addLabel="Agregar regla"
        />
      </Section>

      <Section title="Instrucciones adicionales" description="Contexto libre sobre la empresa, sus productos o su forma de atender. Opcional.">
        <Textarea
          aria-label="Instrucciones adicionales"
          rows={5}
          className="min-h-28"
          value={persona.extraInstructions ?? ''}
          placeholder="Ej: Somos una plataforma de… Nuestros clientes suelen preguntar por…"
          onChange={(e) => setPersona({ extraInstructions: e.target.value || null })}
        />
      </Section>

      <Section title="Pasar a una persona" description="Cuándo el asistente deja la conversación en manos de tu equipo, y cómo se entera el equipo.">
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">Temas que siempre atiende una persona</span>
          <ListEditor
            items={escalation.alwaysEscalateTopics}
            onChange={(alwaysEscalateTopics) => setEscalation({ alwaysEscalateTopics })}
            placeholder="Ej: reclamos legales"
            addLabel="Agregar tema"
          />
        </div>
        <FieldRow>
          <Field label="Mensaje al pasar con una persona">
            {(id) => <Textarea id={id} rows={2} value={escalation.handoffMessage} onChange={(e) => setEscalation({ handoffMessage: e.target.value })} />}
          </Field>
          <Field label="Mensaje mientras espera">
            {(id) => <Textarea id={id} rows={2} value={escalation.pendingHumanMessage} onChange={(e) => setEscalation({ pendingHumanMessage: e.target.value })} />}
          </Field>
        </FieldRow>
        <Field
          label="Avisar al equipo en esta URL (opcional)"
          hint="Lobolune envía un POST con los datos de la conversación cada vez que pasa a una persona. Puede ser un endpoint de tu sistema, Slack o Zapier."
        >
          {(id) => (
            <Input id={id} type="url" value={escalation.webhookUrl ?? ''} placeholder="https://" onChange={(e) => setEscalation({ webhookUrl: e.target.value })} />
          )}
        </Field>
      </Section>

      <Section title="Modelo de IA" description="Déjalo vacío para usar el modelo predeterminado de la plataforma.">
        <div className="grid gap-5 sm:grid-cols-3">
          <Field label="Proveedor" hint="Nombre en AI:Providers (gemini, openai…).">
            {(id) => (
              <Input id={id} value={draft.llm.provider} placeholder="Predeterminado" onChange={(e) => update((c) => ({ ...c, llm: { ...c.llm, provider: e.target.value } }))} />
            )}
          </Field>
          <Field label="Modelo">
            {(id) => (
              <Input id={id} value={draft.llm.model} placeholder="Predeterminado" onChange={(e) => update((c) => ({ ...c, llm: { ...c.llm, model: e.target.value } }))} />
            )}
          </Field>
          <Field label="Fragmentos por respuesta" hint="Más fragmentos dan más contexto y cuestan más.">
            {(id) => (
              <Input
                id={id}
                inputMode="numeric"
                value={draft.knowledgeResults}
                onChange={(e) => update((c) => ({ ...c, knowledgeResults: Number(e.target.value.replace(/\D/g, '')) || 0 }))}
              />
            )}
          </Field>
        </div>
      </Section>
    </>
  )
}
