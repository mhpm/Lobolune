import type { Tenant } from './api'

export interface ReadinessStep {
  label: string
  done: boolean
  tab: string
}

/** Qué le falta a una empresa para que su asistente esté listo. Alimenta la luna. */
export function readiness(tenant: Tenant): ReadinessStep[] {
  const c = tenant.config
  return [
    { label: 'Documentos cargados', done: tenant.documentCount > 0, tab: 'conocimiento' },
    { label: 'Reglas escritas', done: c.rules.length > 0, tab: 'comportamiento' },
    { label: 'Dominios permitidos', done: c.allowedOrigins.length > 0, tab: 'integracion' },
    { label: 'Acciones conectadas', done: c.tools.length > 0, tab: 'acciones' },
    { label: 'Equipo para atender', done: tenant.memberCount > 0, tab: 'equipo' },
  ]
}

export function readinessFraction(tenant: Tenant) {
  const steps = readiness(tenant)
  return steps.filter((s) => s.done).length / steps.length
}
