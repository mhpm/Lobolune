import { useEffect, useState } from 'react'
import { Loader2Icon } from 'lucide-react'
import { api, type Tenant, type WhatsAppConnection } from '@/api'
import { ErrorNotice, Field, FieldRow, KeyBox, Loading, Notice, Section } from '@/components/common'
import { useConfirm } from '@/components/confirm'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'

/** Conexión del número de WhatsApp Business de la empresa (WhatsApp Cloud API de Meta). */
export function WhatsAppSection({ tenant, onChanged }: { tenant: Tenant; onChanged: () => void }) {
  const confirm = useConfirm()
  const [connection, setConnection] = useState<WhatsAppConnection | null>(null)
  const [phoneNumberId, setPhoneNumberId] = useState('')
  const [displayPhone, setDisplayPhone] = useState('')
  const [accessToken, setAccessToken] = useState('')
  const [appSecret, setAppSecret] = useState('')
  const [isActive, setIsActive] = useState(true)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<unknown>(null)

  function apply(c: WhatsAppConnection) {
    setConnection(c)
    setPhoneNumberId(c.phoneNumberId ?? '')
    setDisplayPhone(c.displayPhone ?? '')
    setIsActive(c.connected ? c.isActive : true)
    setAccessToken('')
    setAppSecret('')
  }

  useEffect(() => {
    api.whatsapp(tenant.id).then(apply).catch(setError)
  }, [tenant.id])

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setSaved(false)
    try {
      apply(await api.saveWhatsapp(tenant.id, { phoneNumberId: phoneNumberId.trim(), displayPhone, accessToken, appSecret, isActive }))
      setSaved(true)
      onChanged()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function disconnect() {
    const ok = await confirm({
      title: '¿Desconectar WhatsApp?',
      description: 'El asistente dejará de responder por WhatsApp. Las conversaciones anteriores se conservan.',
      confirmLabel: 'Desconectar',
      destructive: true,
    })
    if (!ok) return
    try {
      await api.deleteWhatsapp(tenant.id)
      apply(await api.whatsapp(tenant.id))
      onChanged()
    } catch (err) {
      setError(err)
    }
  }

  if (!connection) {
    return (
      <Section title="WhatsApp" description="El mismo asistente, respondiendo en el WhatsApp de la empresa.">
        <ErrorNotice error={error} />
        {!error && <Loading />}
      </Section>
    )
  }

  const ready = connection.connected && connection.hasAccessToken && connection.hasAppSecret
  const needsSecrets = !connection.hasAccessToken || !connection.hasAppSecret
  const status = !connection.connected
    ? { label: 'Sin conectar', className: 'text-muted-foreground', dot: 'bg-muted-foreground/40' }
    : !ready
      ? { label: 'Incompleto', className: 'text-amber-800', dot: 'bg-amber-500' }
      : connection.isActive
        ? { label: 'Conectado', className: 'text-emerald-700', dot: 'bg-emerald-500' }
        : { label: 'En pausa', className: 'text-muted-foreground', dot: 'bg-muted-foreground/60' }

  return (
    <Section
      title="WhatsApp"
      description="El mismo asistente, con los mismos documentos y reglas, respondiendo en el WhatsApp Business de la empresa. Lo que escala llega a la misma bandeja."
      action={
        <Badge variant="outline" className={`gap-1.5 ${status.className}`}>
          <span className={`size-1.5 rounded-full ${status.dot}`} /> {status.label}
        </Badge>
      }
    >
      {!connection.connected ? (
        <Notice>Necesitas una cuenta de WhatsApp Business en Meta (developers.facebook.com).</Notice>
      ) : !ready ? (
        <Notice tone="warning">Faltan datos para que funcione: el token de acceso y el secreto de la app.</Notice>
      ) : (
        connection.isActive && (
          <p className="text-sm text-muted-foreground">
            El asistente responde los mensajes que lleguen{connection.displayPhone ? ` a ${connection.displayPhone}` : ' a ese número'}.
          </p>
        )
      )}

      <form onSubmit={save} className="flex flex-col gap-5">
        <FieldRow>
          <Field label="Phone number ID" hint="En Meta: WhatsApp, Configuración de la API.">
            {(id) => (
              <Input id={id} inputMode="numeric" className="font-mono" value={phoneNumberId} placeholder="106540352242922" onChange={(e) => setPhoneNumberId(e.target.value)} />
            )}
          </Field>
          <Field label="Número (para mostrar)">
            {(id) => <Input id={id} value={displayPhone} placeholder="+52 55 1234 5678" onChange={(e) => setDisplayPhone(e.target.value)} />}
          </Field>
        </FieldRow>
        <FieldRow>
          <Field
            label="Token de acceso"
            hint={
              connection.hasAccessToken
                ? 'Guardado. Escribe uno solo si quieres reemplazarlo.'
                : 'Usa un token permanente de un usuario del sistema, no el temporal de 24 horas.'
            }
          >
            {(id) => (
              <Input
                id={id}
                type="password"
                autoComplete="off"
                placeholder={connection.hasAccessToken ? '••••••••••••' : ''}
                value={accessToken}
                onChange={(e) => setAccessToken(e.target.value)}
              />
            )}
          </Field>
          <Field
            label="Secreto de la app"
            hint={
              connection.hasAppSecret
                ? 'Guardado. Escribe uno solo si quieres reemplazarlo.'
                : 'En Meta: Configuración de la app, Básica. Comprueba que los mensajes vienen de Meta.'
            }
          >
            {(id) => (
              <Input
                id={id}
                type="password"
                autoComplete="off"
                placeholder={connection.hasAppSecret ? '••••••••••••' : ''}
                value={appSecret}
                onChange={(e) => setAppSecret(e.target.value)}
              />
            )}
          </Field>
        </FieldRow>
        {connection.connected && (
          <div className="flex items-center gap-2">
            <Switch id="wa-active" checked={isActive} onCheckedChange={setIsActive} />
            <Label htmlFor="wa-active" className="font-normal">
              Responder por WhatsApp
            </Label>
          </div>
        )}
        <ErrorNotice error={error} />
        {saved && <Notice tone="success">Guardado.</Notice>}
        <div className="flex flex-wrap justify-end gap-2">
          {connection.connected && (
            <Button type="button" variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={disconnect}>
              Desconectar
            </Button>
          )}
          <Button disabled={busy || !phoneNumberId.trim()}>
            {busy && <Loader2Icon className="animate-spin" />}
            {connection.connected ? 'Guardar' : 'Conectar WhatsApp'}
          </Button>
        </div>
      </form>

      {connection.connected && (
        <div className="flex flex-col gap-4 rounded-lg border bg-muted/30 p-4">
          <p className="text-sm font-medium">En Meta, configura el webhook de la app</p>
          <ol className="flex flex-col gap-4 text-sm">
            <Step n={1}>
              En WhatsApp, Configuración, edita el webhook y pega la URL de devolución de llamada:
              <KeyBox value={connection.webhookUrl} />
            </Step>
            <Step n={2}>
              En Token de verificación, pega:
              <KeyBox value={connection.verifyToken ?? ''} />
            </Step>
            <Step n={3}>
              <span>
                Verifica y guarda. Luego, en los campos del webhook, suscríbete a <code>messages</code>.
              </span>
            </Step>
            <Step n={4}>Escribe al número desde tu WhatsApp para probar.</Step>
          </ol>
          {needsSecrets && <Notice tone="warning">Completa el token y el secreto arriba antes de probar.</Notice>}
          <p className="text-xs text-pretty text-muted-foreground">
            WhatsApp solo permite respuestas libres dentro de las 24 horas siguientes al último mensaje del cliente. Si el equipo responde
            después, el panel avisa que no se pudo entregar.
          </p>
        </div>
      )}
    </Section>
  )
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex size-6 shrink-0 items-center justify-center rounded-full border bg-card text-xs font-semibold text-muted-foreground">{n}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-2 pt-0.5">{children}</div>
    </li>
  )
}
