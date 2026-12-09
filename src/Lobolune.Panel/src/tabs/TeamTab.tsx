import { useCallback, useEffect, useState } from 'react'
import { Loader2Icon, SendIcon, UserMinusIcon, UsersIcon } from 'lucide-react'
import { api, type Member, type Tenant, type TenantRole } from '@/api'
import { EmptyState, ErrorNotice, Field, FieldRow, Loading, Notice, Section, timeAgo } from '@/components/common'
import { useConfirm } from '@/components/confirm'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

const ROLE_LABELS: Record<TenantRole, string> = {
  Admin: 'Administrador',
  Agent: 'Agente',
}

const initials = (m: Member) =>
  (m.name || m.email)
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('')

export function TeamTab({ tenant }: { tenant: Tenant }) {
  const confirm = useConfirm()
  const [members, setMembers] = useState<Member[] | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [role, setRole] = useState<TenantRole>('Agent')
  const [busy, setBusy] = useState(false)
  const [invited, setInvited] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setMembers(await api.members(tenant.id))
    } catch (e) {
      setError(e)
    }
  }, [tenant.id])

  useEffect(() => {
    load()
  }, [load])

  async function invite(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setInvited(null)
    try {
      await api.invite(tenant.id, email.trim(), name.trim(), role)
      setInvited(email.trim())
      setEmail('')
      setName('')
      await load()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function update(member: Member, change: { role?: TenantRole; notifyOnEscalation?: boolean }) {
    setError(null)
    try {
      await api.updateMember(tenant.id, member.userId, change)
      await load()
    } catch (err) {
      setError(err)
    }
  }

  async function remove(member: Member) {
    const ok = await confirm({
      title: `¿Quitar a ${member.name || member.email}?`,
      description: `Dejará de tener acceso a ${tenant.name}. Puedes invitarlo de nuevo cuando quieras.`,
      confirmLabel: 'Quitar acceso',
      destructive: true,
    })
    if (!ok) return
    setError(null)
    try {
      await api.removeMember(tenant.id, member.userId)
      await load()
    } catch (err) {
      setError(err)
    }
  }

  return (
    <>
      <Section
        title="Quién atiende"
        description={`Las personas de ${tenant.name} que entran a este panel. Cuando el asistente pasa una conversación a una persona, les llega un correo con el enlace para responder.`}
      >
        <ErrorNotice error={error} />
        {members === null ? (
          <Loading />
        ) : members.length === 0 ? (
          <EmptyState icon={UsersIcon} title="Nadie del equipo todavía">
            Si un cliente pide hablar con una persona, nadie recibirá el aviso. Invita al menos a una persona abajo.
          </EmptyState>
        ) : (
          <ul className="-mx-5 divide-y border-y">
            {members.map((m) => (
              <li key={m.userId} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-3">
                <div className="flex min-w-0 flex-1 basis-56 items-center gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">
                    {initials(m)}
                  </span>
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 truncate text-sm font-medium">
                      {m.name || m.email}
                      {m.isYou && <Badge variant="secondary">Tú</Badge>}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {m.name ? `${m.email}, ` : ''}
                      {m.lastLoginAt ? `entró ${timeAgo(m.lastLoginAt)}` : 'aún no entra'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Select value={m.role} onValueChange={(value) => update(m, { role: value as TenantRole })}>
                    <SelectTrigger size="sm" aria-label={`Rol de ${m.email}`} className="w-36">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(ROLE_LABELS).map(([value, label]) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Switch
                          size="sm"
                          aria-label={`Avisar por correo a ${m.email}`}
                          checked={m.notifyOnEscalation}
                          onCheckedChange={(notifyOnEscalation) => update(m, { notifyOnEscalation })}
                        />
                        Avisos
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>Recibe un correo cuando una conversación pasa a una persona</TooltipContent>
                  </Tooltip>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button variant="ghost" size="icon-sm" className="text-muted-foreground hover:text-destructive" onClick={() => remove(m)} aria-label={`Quitar a ${m.email}`}>
                        <UserMinusIcon />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Quitar acceso</TooltipContent>
                  </Tooltip>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground">Agente:</span> ve y responde conversaciones.{' '}
          <span className="font-medium text-foreground">Administrador:</span> además configura el asistente, los canales y el equipo.
        </p>
      </Section>

      <Section title="Invitar" description="Recibe un correo con un enlace para entrar. No necesita contraseña.">
        <form onSubmit={invite} className="flex flex-col gap-5">
          <FieldRow className="sm:grid-cols-[1fr_1fr_180px]">
            <Field label="Correo">
              {(id) => <Input id={id} type="email" value={email} placeholder="soporte@empresa.com" onChange={(e) => setEmail(e.target.value)} />}
            </Field>
            <Field label="Nombre (opcional)">{(id) => <Input id={id} value={name} placeholder="Marta" onChange={(e) => setName(e.target.value)} />}</Field>
            <Field label="Rol">
              {(id) => (
                <Select value={role} onValueChange={(value) => setRole(value as TenantRole)}>
                  <SelectTrigger id={id} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Agent">Agente</SelectItem>
                    <SelectItem value="Admin">Administrador</SelectItem>
                  </SelectContent>
                </Select>
              )}
            </Field>
          </FieldRow>
          {invited && <Notice tone="success">Invitación enviada a {invited}.</Notice>}
          <div className="flex justify-end">
            <Button disabled={busy || !email.includes('@')}>
              {busy ? <Loader2Icon className="animate-spin" /> : <SendIcon />}
              Enviar invitación
            </Button>
          </div>
        </form>
      </Section>
    </>
  )
}
