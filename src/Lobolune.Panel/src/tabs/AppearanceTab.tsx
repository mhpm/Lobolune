import type { ConfigDraft } from '../useConfigDraft'
import { Field, Section } from '../components/ui'

export function AppearanceTab({ draft: { draft, update } }: { draft: ConfigDraft }) {
  const widget = draft.widget
  const set = (change: Partial<typeof widget>) => update((c) => ({ ...c, widget: { ...c.widget, ...change } }))

  return (
    <div>
      <Section title="Chat en el sitio" description="Así se ve el botón de chat en el sitio o la app de la empresa.">
        <Field label="Título de la ventana">
          {(id) => <input id={id} type="text" value={widget.title} onChange={(e) => set({ title: e.target.value })} />}
        </Field>
        <Field label="Mensaje de bienvenida">
          {(id) => <textarea id={id} rows={2} value={widget.welcomeMessage} onChange={(e) => set({ welcomeMessage: e.target.value })} />}
        </Field>
        <Field label="Color principal">
          {(id) => (
            <div className="color-field">
              <input id={id} type="color" value={widget.primaryColor} onChange={(e) => set({ primaryColor: e.target.value })} />
              <input
                type="text"
                aria-label="Color en hexadecimal"
                value={widget.primaryColor}
                style={{ maxWidth: 130 }}
                onChange={(e) => set({ primaryColor: e.target.value })}
              />
            </div>
          )}
        </Field>
      </Section>

      <Section title="Vista previa" description="Se actualiza mientras editas. Guarda los cambios para publicarlos.">
        <div className="preview-stage">
          <div className="preview-panel">
            <div className="preview-header" style={{ background: widget.primaryColor }}>
              {widget.title || 'Soporte'}
            </div>
            <div className="preview-messages">
              <div className="preview-bubble bot">{widget.welcomeMessage || '¡Hola! ¿En qué te ayudo?'}</div>
              <div className="preview-bubble me" style={{ background: widget.primaryColor }}>
                ¿Cómo cambio mi contraseña?
              </div>
              <div className="preview-bubble bot">Claro, {draft.persona.assistantName || 'el asistente'} te explica los pasos…</div>
            </div>
          </div>
        </div>
      </Section>
    </div>
  )
}
