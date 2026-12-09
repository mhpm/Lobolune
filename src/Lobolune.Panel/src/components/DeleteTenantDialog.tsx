import { useState } from 'react'
import { toast } from 'sonner'
import { api, type Tenant } from '@/api'
import { ErrorNotice } from '@/components/common'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

/** Pide escribir el nombre de la empresa antes de borrarla: no se puede deshacer. */
export function DeleteTenantDialog({
  tenant,
  open,
  onOpenChange,
  onDeleted,
}: {
  tenant: Tenant
  open: boolean
  onOpenChange: (open: boolean) => void
  onDeleted: () => void
}) {
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const matches = typed.trim() === tenant.name.trim()

  function change(next: boolean) {
    if (busy) return
    if (!next) {
      setTyped('')
      setError(null)
    }
    onOpenChange(next)
  }

  async function remove() {
    setBusy(true)
    setError(null)
    try {
      await api.deleteTenant(tenant.id)
      toast.success(`${tenant.name} eliminada`)
      setTyped('')
      onOpenChange(false)
      onDeleted()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={change}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Eliminar {tenant.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            Se borran para siempre sus conversaciones, documentos, canales conectados y el acceso de su equipo. El
            widget instalado en su sitio dejará de funcionar. No se puede deshacer.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (matches && !busy) void remove()
          }}
        >
          <Label htmlFor="confirm-tenant-name" className="font-normal text-muted-foreground">
            Escribe <span className="font-medium text-foreground">{tenant.name}</span> para confirmar
          </Label>
          <Input
            id="confirm-tenant-name"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            autoFocus
          />
          <ErrorNotice error={error} />
        </form>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
          <Button variant="destructive" disabled={!matches || busy} onClick={remove}>
            {busy ? 'Eliminando…' : 'Eliminar empresa'}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
