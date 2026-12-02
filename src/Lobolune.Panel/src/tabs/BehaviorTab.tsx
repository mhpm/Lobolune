import type { ConfigDraft } from '../useConfigDraft'
import { Field, ListEditor, Section } from '../components/ui'

export function BehaviorTab({ draft: { draft, update } }: { draft: ConfigDraft }) {
  const persona = draft.persona
  const escalation = draft.escalation

  return (
    <div>
      <Section title="Personalidad" description="Cómo se presenta el asistente ante los clientes de esta empresa.">
        <div className="row">
          <Field label="Nombre del asistente">
            {(id) => (
              <input
                id={id}
                type="text"
                value={persona.assistantName}
                onChange={(e) => update((c) => ({ ...c, persona: { ...c.persona, assistantName: e.target.value } }))}
              />
            )}
          </Field>
          <Field label="Nombre de la empresa" hint="Si lo dejas vacío, se usa el nombre de la empresa en Lobolune.">
            {(id) => (
              <input
                id={id}
                type="text"
                value={persona.companyName}
                onChange={(e) => update((c) => ({ ...c, persona: { ...c.persona, companyName: e.target.value } }))}
              />
            )}
          </Field>
        </div>
        <div className="row">
          <Field label="Tono" hint="Por ejemplo: cercano y claro, formal, con humor ligero.">
            {(id) => (
              <input
                id={id}
                type="text"
                value={persona.tone}
                onChange={(e) => update((c) => ({ ...c, persona: { ...c.persona, tone: e.target.value } }))}
              />
            )}
          </Field>
          <Field label="Idioma principal" hint="Si el cliente escribe en otro idioma, responde en el suyo.">
            {(id) => (
              <select
                id={id}
                value={persona.language}
                onChange={(e) => update((c) => ({ ...c, persona: { ...c.persona, language: e.target.value } }))}
              >
                <option value="es">Español</option>
                <option value="en">Inglés</option>
                <option value="pt">Portugués</option>
              </select>
            )}
          </Field>
        </div>
      </Section>

      <Section
        title="Reglas"
        description="Lo que el asistente siempre debe cumplir. Escríbelas como se las explicarías a una persona nueva en el equipo."
      >
        <ListEditor
          multiline
          items={draft.rules}
          onChange={(rules) => update((c) => ({ ...c, rules }))}
          placeholder="Ej: No compartas información de facturación si el usuario no ha iniciado sesión."
          addLabel="Agregar regla"
        />
      </Section>

      <Section
        title="Instrucciones adicionales"
        description="Contexto libre sobre la empresa, sus productos o su forma de atender. Opcional."
      >
        <Field label="Instrucciones">
          {(id) => (
            <textarea
              id={id}
              rows={5}
              value={persona.extraInstructions ?? ''}
              placeholder="Ej: Somos una plataforma de… Nuestros clientes suelen preguntar por…"
              onChange={(e) =>
                update((c) => ({ ...c, persona: { ...c.persona, extraInstructions: e.target.value || null } }))
              }
            />
          )}
        </Field>
      </Section>

      <Section
        title="Pasar a una persona"
        description="Cuándo el asistente deja la conversación en manos de tu equipo, y cómo se entera el equipo."
      >
        <div className="field">
          <span className="label">Temas que siempre atiende una persona</span>
          <ListEditor
            items={escalation.alwaysEscalateTopics}
            onChange={(alwaysEscalateTopics) => update((c) => ({ ...c, escalation: { ...c.escalation, alwaysEscalateTopics } }))}
            placeholder="Ej: reclamos legales"
            addLabel="Agregar tema"
          />
        </div>
        <Field
          label="Avisar al equipo en esta URL"
          hint="Lobolune envía un POST con los datos de la conversación cada vez que pasa a una persona. Puede ser un endpoint de tu sistema, Slack o Zapier."
        >
          {(id) => (
            <input
              id={id}
              type="url"
              value={escalation.webhookUrl ?? ''}
              placeholder="https://"
              onChange={(e) => update((c) => ({ ...c, escalation: { ...c.escalation, webhookUrl: e.target.value } }))}
            />
          )}
        </Field>
        <Field label="Mensaje al pasar con una persona">
          {(id) => (
            <textarea
              id={id}
              rows={2}
              value={escalation.handoffMessage}
              onChange={(e) => update((c) => ({ ...c, escalation: { ...c.escalation, handoffMessage: e.target.value } }))}
            />
          )}
        </Field>
        <Field label="Mensaje mientras espera a la persona">
          {(id) => (
            <textarea
              id={id}
              rows={2}
              value={escalation.pendingHumanMessage}
              onChange={(e) =>
                update((c) => ({ ...c, escalation: { ...c.escalation, pendingHumanMessage: e.target.value } }))
              }
            />
          )}
        </Field>
      </Section>

      <Section
        title="Modelo de IA"
        description="Déjalo vacío para usar el modelo predeterminado de la plataforma."
      >
        <div className="row">
          <Field label="Proveedor" hint="Nombre configurado en AI:Providers (gemini, openai…).">
            {(id) => (
              <input
                id={id}
                type="text"
                value={draft.llm.provider}
                placeholder="Predeterminado"
                onChange={(e) => update((c) => ({ ...c, llm: { ...c.llm, provider: e.target.value } }))}
              />
            )}
          </Field>
          <Field label="Modelo">
            {(id) => (
              <input
                id={id}
                type="text"
                value={draft.llm.model}
                placeholder="Predeterminado"
                onChange={(e) => update((c) => ({ ...c, llm: { ...c.llm, model: e.target.value } }))}
              />
            )}
          </Field>
          <Field label="Fragmentos de conocimiento por respuesta" hint="Más fragmentos dan más contexto y cuestan más.">
            {(id) => (
              <input
                id={id}
                type="text"
                inputMode="numeric"
                value={draft.knowledgeResults}
                onChange={(e) => update((c) => ({ ...c, knowledgeResults: Number(e.target.value.replace(/\D/g, '')) || 0 }))}
              />
            )}
          </Field>
        </div>
      </Section>
    </div>
  )
}
