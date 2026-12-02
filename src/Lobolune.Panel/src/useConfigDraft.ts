import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, type Tenant, type TenantConfig } from './api'

/**
 * Borrador de la configuración de una empresa, compartido por las pestañas que la editan.
 * Los cambios se guardan juntos con la barra "Guardar cambios".
 */
export function useConfigDraft(tenant: Tenant, onSaved: (tenant: Tenant) => void) {
  const [draft, setDraft] = useState<TenantConfig>(tenant.config)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<unknown>(null)

  // Se compara por contenido: refrescar la lista de empresas crea objetos nuevos con la misma
  // configuración, y eso no debe borrar cambios sin guardar.
  const savedKey = useMemo(() => JSON.stringify(tenant.config), [tenant.config])

  useEffect(() => {
    setDraft(JSON.parse(savedKey) as TenantConfig)
    setError(null)
  }, [tenant.id, savedKey])

  const dirty = useMemo(() => JSON.stringify(draft) !== savedKey, [draft, savedKey])

  const update = useCallback((change: (config: TenantConfig) => TenantConfig) => setDraft((d) => change(d)), [])

  const save = useCallback(async () => {
    setSaving(true)
    setError(null)
    try {
      // Quita entradas vacías de las listas antes de guardar.
      const clean: TenantConfig = {
        ...draft,
        rules: draft.rules.map((r) => r.trim()).filter(Boolean),
        allowedOrigins: draft.allowedOrigins.map((o) => o.trim().replace(/\/$/, '')).filter(Boolean),
        escalation: {
          ...draft.escalation,
          webhookUrl: draft.escalation.webhookUrl?.trim() || null,
          alwaysEscalateTopics: draft.escalation.alwaysEscalateTopics.map((t) => t.trim()).filter(Boolean),
        },
      }
      const saved = await api.saveConfig(tenant.id, clean)
      onSaved({
        ...tenant,
        ...saved,
        documentCount: tenant.documentCount,
        escalatedCount: tenant.escalatedCount,
        memberCount: tenant.memberCount,
        channels: tenant.channels,
      })
      return true
    } catch (e) {
      setError(e)
      return false
    } finally {
      setSaving(false)
    }
  }, [draft, tenant, onSaved])

  const discard = useCallback(() => {
    setDraft(tenant.config)
    setError(null)
  }, [tenant.config])

  return { draft, update, dirty, save, discard, saving, error }
}

export type ConfigDraft = ReturnType<typeof useConfigDraft>
