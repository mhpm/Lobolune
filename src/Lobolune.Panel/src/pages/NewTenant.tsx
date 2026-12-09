import { useState } from 'react'
import { ArrowRightIcon, Loader2Icon, TriangleAlertIcon } from 'lucide-react'
import { api, type TenantKeys } from '@/api'
import { ErrorNotice, Field, KeyBox, Notice, Section } from '@/components/common'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

const toSlug = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)

export function NewTenant({ onCreated, onOpen }: { onCreated: () => void; onOpen: (tenantId: string) => void }) {
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [slugTouched, setSlugTouched] = useState(false)
  const [assistant, setAssistant] = useState('')
  const [adminEmail, setAdminEmail] = useState('')
  const [adminName, setAdminName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [keys, setKeys] = useState<TenantKeys | null>(null)

  const effectiveSlug = slugTouched ? slug : toSlug(name)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const created = await api.createTenant(effectiveSlug, name.trim(), {
        persona: {
          assistantName: assistant.trim() || 'Luna',
          companyName: name.trim(),
          tone: 'cercano y profesional',
          language: 'español',
          extraInstructions: null,
        },
      }, { email: adminEmail.trim(), name: adminName.trim() })
      setKeys(created)
      onCreated()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  if (keys) {
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{name} ya tiene asistente</h1>
          <p className="mt-1 text-sm text-muted-foreground">Guarda las claves antes de salir de esta pantalla.</p>
        </div>
        <Section title="Claves de la empresa">
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Clave pública</span>
            <KeyBox value={keys.publicKey} />
            <p className="text-xs text-muted-foreground">Va en el sitio o la app de la empresa, en el código del chat.</p>
          </div>
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Clave secreta</span>
            <KeyBox value={keys.secretKey} />
            <p className="flex items-center gap-1.5 text-xs font-medium text-amber-700">
              <TriangleAlertIcon className="size-3.5" />
              Solo se muestra esta vez. Si se pierde, genera claves nuevas en Canales.
            </p>
          </div>
        </Section>
        {keys.invitedEmail ? (
          <Notice tone="success">
            Le enviamos a {keys.invitedEmail} un correo para entrar como administrador de {name}. Desde ahí invita a su propio equipo.
            {keys.devInviteLink && (
              <>
                {' '}
                En desarrollo no salen correos; abre{' '}
                <a className="font-medium" href={keys.devInviteLink}>
                  el enlace
                </a>{' '}
                en otra ventana privada.
              </>
            )}
          </Notice>
        ) : (
          <Notice>Nadie de {name} tiene acceso todavía. Invita a su administrador desde la pestaña Equipo.</Notice>
        )}
        <div className="flex justify-end">
          <Button size="lg" onClick={() => onOpen(keys.tenantId)}>
            Configurar {name} <ArrowRightIcon />
          </Button>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={submit} className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Nueva empresa</h1>
        <p className="mt-1 text-sm text-pretty text-muted-foreground">
          Cada empresa tiene su propio asistente, con sus documentos, reglas y acciones. Lo demás se configura después.
        </p>
      </div>

      <Section title="Empresa">
        <Field label="Nombre">
          {(id) => <Input id={id} autoFocus value={name} placeholder="Ferretería López" onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Field label="Identificador" hint="Minúsculas, números y guiones. No se puede cambiar después.">
          {(id) => (
            <Input
              id={id}
              className="font-mono"
              value={effectiveSlug}
              placeholder="ferreteria-lopez"
              onChange={(e) => {
                setSlugTouched(true)
                setSlug(e.target.value)
              }}
            />
          )}
        </Field>
        <Field label="Nombre del asistente" hint="Cómo se presenta en el chat. Puedes cambiarlo cuando quieras.">
          {(id) => <Input id={id} value={assistant} placeholder="Luna" onChange={(e) => setAssistant(e.target.value)} />}
        </Field>
      </Section>

      <Section
        title="Administrador de la empresa"
        description="Recibe un enlace para entrar, configura su asistente e invita a su equipo. Puedes dejarlo vacío e invitarlo después desde Equipo."
      >
        <Field label="Correo">
          {(id) => <Input id={id} type="email" value={adminEmail} placeholder="soporte@empresa.com" onChange={(e) => setAdminEmail(e.target.value)} />}
        </Field>
        {adminEmail.trim() && (
          <Field label="Nombre (opcional)">
            {(id) => <Input id={id} value={adminName} placeholder="Laura" onChange={(e) => setAdminName(e.target.value)} />}
          </Field>
        )}
      </Section>

      <ErrorNotice error={error} />
      <div className="flex justify-end">
        <Button size="lg" disabled={busy || !name.trim() || effectiveSlug.length < 3}>
          {busy && <Loader2Icon className="animate-spin" />}
          Crear empresa
        </Button>
      </div>
    </form>
  )
}
