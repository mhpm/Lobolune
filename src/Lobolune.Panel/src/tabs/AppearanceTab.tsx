import { MessageCircleIcon, XIcon } from 'lucide-react'
import type { ConfigDraft } from '@/useConfigDraft'
import { Field, Section } from '@/components/common'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

const PRESETS = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#18181b']

export function AppearanceTab({ draft: { draft, update } }: { draft: ConfigDraft }) {
  const widget = draft.widget
  const set = (change: Partial<typeof widget>) => update((c) => ({ ...c, widget: { ...c.widget, ...change } }))

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[1fr_340px]">
      <Section title="Chat en el sitio" description="Así se ve el botón de chat en el sitio o la app de la empresa.">
        <Field label="Título de la ventana">{(id) => <Input id={id} value={widget.title} onChange={(e) => set({ title: e.target.value })} />}</Field>
        <Field label="Mensaje de bienvenida">
          {(id) => <Textarea id={id} rows={2} value={widget.welcomeMessage} onChange={(e) => set({ welcomeMessage: e.target.value })} />}
        </Field>
        <Field label="Color principal">
          {(id) => (
            <div className="flex flex-wrap items-center gap-3">
              <label className="relative size-8 shrink-0 cursor-pointer overflow-hidden rounded-lg border shadow-xs" style={{ background: widget.primaryColor }}>
                <input id={id} type="color" className="absolute inset-0 cursor-pointer opacity-0" value={widget.primaryColor} onChange={(e) => set({ primaryColor: e.target.value })} />
              </label>
              <Input aria-label="Color en hexadecimal" value={widget.primaryColor} className="w-28 font-mono" onChange={(e) => set({ primaryColor: e.target.value })} />
              <div className="flex gap-1.5">
                {PRESETS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={`Usar ${color}`}
                    aria-pressed={widget.primaryColor.toLowerCase() === color}
                    onClick={() => set({ primaryColor: color })}
                    className="size-6 rounded-full ring-offset-2 ring-offset-card transition-transform outline-none hover:scale-110 focus-visible:ring-2 focus-visible:ring-ring aria-pressed:ring-2 aria-pressed:ring-foreground/40"
                    style={{ background: color }}
                  />
                ))}
              </div>
            </div>
          )}
        </Field>
      </Section>

      <div className="flex flex-col gap-3 lg:sticky lg:top-16">
        <span className="text-sm font-medium text-muted-foreground">Vista previa</span>
        <div className="flex flex-col items-end gap-3 rounded-xl border bg-muted/40 p-4">
          <div className="w-full overflow-hidden rounded-2xl border bg-card shadow-lg">
            <div className="flex items-center justify-between px-4 py-3 text-sm font-semibold text-white" style={{ background: widget.primaryColor }}>
              {widget.title || 'Soporte'}
              <XIcon className="size-4 opacity-80" />
            </div>
            <div className="flex flex-col gap-2 p-3 text-[0.8rem] leading-relaxed">
              <div className="max-w-[85%] self-start rounded-2xl rounded-bl-md bg-muted px-3 py-2">{widget.welcomeMessage || '¡Hola! ¿En qué te ayudo?'}</div>
              <div className="max-w-[85%] self-end rounded-2xl rounded-br-md px-3 py-2 text-white" style={{ background: widget.primaryColor }}>
                ¿Cómo cambio mi contraseña?
              </div>
              <div className="max-w-[85%] self-start rounded-2xl rounded-bl-md bg-muted px-3 py-2">
                Claro, {draft.persona.assistantName || 'el asistente'} te explica los pasos…
              </div>
            </div>
            <div className="border-t px-3 py-2.5 text-[0.8rem] text-muted-foreground">Escribe tu mensaje…</div>
          </div>
          <div className="flex size-12 items-center justify-center rounded-full text-white shadow-lg" style={{ background: widget.primaryColor }}>
            <MessageCircleIcon className="size-5" />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">Se actualiza mientras editas. Guarda los cambios para publicarlos.</p>
      </div>
    </div>
  )
}
