import { useCallback, useEffect, useState } from 'react'
import { api, setAdminKey, type Me, type Tenant } from './api'
import { Moon } from './components/Moon'
import { TestChat } from './components/TestChat'
import { ErrorNotice, PlusIcon } from './components/ui'
import { Access, Login } from './pages/Login'
import { NewTenant } from './pages/NewTenant'
import { readiness, readinessFraction } from './readiness'
import { AppearanceTab } from './tabs/AppearanceTab'
import { BehaviorTab } from './tabs/BehaviorTab'
import { ConversationsTab } from './tabs/ConversationsTab'
import { IntegrationTab } from './tabs/IntegrationTab'
import { KnowledgeTab } from './tabs/KnowledgeTab'
import { TeamTab } from './tabs/TeamTab'
import { ToolsTab } from './tabs/ToolsTab'
import { useConfigDraft } from './useConfigDraft'

const TABS = [
  { id: 'conversaciones', label: 'Conversaciones', adminOnly: false },
  { id: 'conocimiento', label: 'Conocimiento', adminOnly: true },
  { id: 'comportamiento', label: 'Comportamiento', adminOnly: true },
  { id: 'acciones', label: 'Acciones', adminOnly: true },
  { id: 'apariencia', label: 'Apariencia', adminOnly: true },
  { id: 'integracion', label: 'Canales e integración', adminOnly: true },
  { id: 'equipo', label: 'Equipo', adminOnly: true },
] as const

type TabId = (typeof TABS)[number]['id']

type Route =
  | { page: 'home' }
  | { page: 'new' }
  | { page: 'access'; token: string }
  | { page: 'tenant'; id: string; tab: TabId | null; conversationId: string | null }

function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/')
  if (parts[0] === 'acceder' && parts[1]) return { page: 'access', token: parts[1] }
  if (parts[0] === 'nueva') return { page: 'new' }
  if (parts[0] === 't' && parts[1]) {
    const tab = TABS.some((t) => t.id === parts[2]) ? (parts[2] as TabId) : null
    return { page: 'tenant', id: parts[1], tab, conversationId: tab === 'conversaciones' ? (parts[3] ?? null) : null }
  }
  return { page: 'home' }
}

const go = (path: string) => {
  window.location.hash = path
}

export default function App() {
  const [me, setMe] = useState<Me | null | undefined>(undefined)
  const [route, setRoute] = useState(() => parseRoute(window.location.hash))
  const [tenants, setTenants] = useState<Tenant[] | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [toast, setToast] = useState<string | null>(null)

  const loadMe = useCallback(async () => {
    try {
      setMe(await api.me())
    } catch {
      setMe(null)
    }
  }, [])

  useEffect(() => {
    const onHash = () => setRoute(parseRoute(window.location.hash))
    const onUnauthorized = () => setMe(null)
    window.addEventListener('hashchange', onHash)
    window.addEventListener('lobolune:unauthorized', onUnauthorized)
    return () => {
      window.removeEventListener('hashchange', onHash)
      window.removeEventListener('lobolune:unauthorized', onUnauthorized)
    }
  }, [])

  useEffect(() => {
    if (route.page !== 'access') loadMe()
  }, [route.page, loadMe])

  const refresh = useCallback(async () => {
    try {
      setTenants(await api.tenants())
      setError(null)
    } catch (e) {
      setError(e)
    }
  }, [])

  useEffect(() => {
    if (me) refresh()
  }, [me, refresh])

  // Las conversaciones que esperan a una persona aparecen sin recargar.
  useEffect(() => {
    if (!me) return
    const timer = setInterval(refresh, 30000)
    return () => clearInterval(timer)
  }, [me, refresh])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 2400)
    return () => clearTimeout(timer)
  }, [toast])

  // Sin empresa elegida: abre la primera.
  useEffect(() => {
    if (route.page === 'home' && tenants && tenants.length > 0) go(`/t/${tenants[0].id}`)
  }, [route, tenants])

  const onAccess = useCallback(() => {
    go('/')
    loadMe()
  }, [loadMe])

  if (route.page === 'access') return <Access token={route.token} onSuccess={onAccess} />
  if (me === undefined) return null
  if (me === null) return <Login onSuccess={loadMe} />

  const current = route.page === 'tenant' ? tenants?.find((t) => t.id === route.id) : undefined

  async function logout() {
    setAdminKey(null)
    try {
      await api.logout()
    } finally {
      setMe(null)
      setTenants(null)
      go('/')
    }
  }

  return (
    <div className="shell">
      <nav className="sidebar" aria-label="Empresas">
        <div className="brand">
          <Moon fraction={0.62} size={30} onNight title="Lobolune" />
          Lobolune
        </div>
        <div className="sidebar-section">
          <span className="sidebar-heading">{me.isPlatformAdmin ? 'Empresas' : tenants?.length === 1 ? 'Tu empresa' : 'Tus empresas'}</span>
          {tenants?.map((t) => (
            <button
              key={t.id}
              className="tenant-link"
              aria-current={current?.id === t.id ? 'page' : undefined}
              onClick={() => go(`/t/${t.id}`)}
            >
              <Moon
                fraction={readinessFraction(t)}
                size={22}
                onNight
                title={`${t.name}: configuración al ${Math.round(readinessFraction(t) * 100)}%`}
              />
              <span className="name">{t.name}</span>
              {!t.isActive && <span className="paused">en pausa</span>}
              {t.escalatedCount > 0 && (
                <span className="badge" title="Conversaciones que esperan a una persona">
                  {t.escalatedCount}
                </span>
              )}
            </button>
          ))}
          {me.isPlatformAdmin && (
            <button className="tenant-link sidebar-new" aria-current={route.page === 'new' ? 'page' : undefined} onClick={() => go('/nueva')}>
              <PlusIcon /> Nueva empresa
            </button>
          )}
        </div>
        <div className="sidebar-footer">
          <span className="who" title={me.user?.email}>
            {me.user ? me.user.name || me.user.email : 'Clave de administración'}
          </span>
          <button className="link-button" onClick={logout}>
            Salir
          </button>
        </div>
      </nav>

      <main className="main">
        <ErrorNotice error={error} />
        {route.page === 'new' && me.isPlatformAdmin && <NewTenant onCreated={refresh} onOpen={(id) => go(`/t/${id}`)} />}
        {route.page === 'home' && tenants?.length === 0 && (
          <div className="content">
            {me.isPlatformAdmin ? (
              <>
                <h1 className="page-title">Todavía no hay empresas</h1>
                <p className="lede">Crea la primera para cargar sus documentos y reglas, y obtener el código del chat.</p>
                <button className="button primary" onClick={() => go('/nueva')}>
                  Crear empresa
                </button>
              </>
            ) : (
              <>
                <h1 className="page-title">Sin empresas asignadas</h1>
                <p className="lede">Tu acceso ya no incluye ninguna empresa. Pídele a un administrador de tu empresa que te invite de nuevo.</p>
              </>
            )}
          </div>
        )}
        {route.page === 'tenant' && tenants && !current && (
          <div className="content">
            <h1 className="page-title">No encontramos esa empresa</h1>
            <p className="lede">Puede que se haya borrado o que no tengas acceso. Elige otra en la lista.</p>
          </div>
        )}
        {route.page === 'tenant' && current && (
          <TenantView
            key={current.id}
            tenant={current}
            me={me}
            tab={route.tab}
            conversationId={route.conversationId}
            onChanged={refresh}
            onSaved={(saved) => {
              setTenants((list) => list?.map((t) => (t.id === saved.id ? { ...saved, channels: t.channels } : t)) ?? null)
              setToast('Cambios guardados')
            }}
            onToast={setToast}
          />
        )}
      </main>

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  )
}

function TenantView({
  tenant,
  me,
  tab: requestedTab,
  conversationId,
  onChanged,
  onSaved,
  onToast,
}: {
  tenant: Tenant
  me: Me
  tab: TabId | null
  conversationId: string | null
  onChanged: () => void
  onSaved: (tenant: Tenant) => void
  onToast: (message: string) => void
}) {
  const isAdmin = tenant.role === 'Admin'
  const tabs = TABS.filter((t) => isAdmin || !t.adminOnly)
  // Por defecto: si hay gente esperando o es agente, la bandeja; si no, el conocimiento.
  const fallback: TabId = !isAdmin || tenant.escalatedCount > 0 ? 'conversaciones' : 'conocimiento'
  const tab = requestedTab && tabs.some((t) => t.id === requestedTab) ? requestedTab : fallback

  const draft = useConfigDraft(tenant, onSaved)
  const [testing, setTesting] = useState(false)
  const [statusError, setStatusError] = useState<unknown>(null)
  const steps = readiness(tenant)
  const done = steps.filter((s) => s.done).length

  // Avisa antes de cerrar la pestaña con cambios sin guardar.
  useEffect(() => {
    if (!draft.dirty) return
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', onUnload)
    return () => window.removeEventListener('beforeunload', onUnload)
  }, [draft.dirty])

  async function toggleActive() {
    if (tenant.isActive && !window.confirm(`Al pausar, el asistente de ${tenant.name} deja de responder en todos sus canales. ¿Pausar?`)) return
    try {
      await api.updateTenant(tenant.id, tenant.name, !tenant.isActive)
      onChanged()
      onToast(tenant.isActive ? 'Asistente en pausa' : 'Asistente activado')
    } catch (e) {
      setStatusError(e)
    }
  }

  return (
    <div className="content">
      <header className="tenant-header">
        <Moon fraction={done / steps.length} size={72} className="moon-rise" key={done} />
        <div>
          <h1>{tenant.name}</h1>
          {isAdmin ? (
            <>
              <p className="readiness">
                {done === steps.length ? (
                  <strong>Listo para atender a sus clientes.</strong>
                ) : (
                  <>
                    <strong>
                      {done} de {steps.length}
                    </strong>{' '}
                    pasos para dejar listo a {tenant.config.persona.assistantName}.
                  </>
                )}
                {!tenant.isActive && ' Ahora está en pausa.'}
              </p>
              <ul className="readiness-list">
                {steps.map((s) => (
                  <li key={s.label} data-done={s.done}>
                    <span className="dot" aria-hidden="true" />
                    {s.done ? s.label : <a href={`#/t/${tenant.id}/${s.tab}`}>{s.label}</a>}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="readiness">
              {tenant.escalatedCount > 0 ? (
                <strong>
                  {tenant.escalatedCount === 1 ? 'Una persona espera' : `${tenant.escalatedCount} personas esperan`} respuesta del equipo.
                </strong>
              ) : (
                <>{tenant.config.persona.assistantName} está atendiendo. Aquí aparecen las conversaciones que necesiten a una persona.</>
              )}
            </p>
          )}
        </div>
        <div className="header-actions">
          {isAdmin && (
            <button className="button primary" onClick={() => setTesting(true)}>
              Probar el asistente
            </button>
          )}
          {me.isPlatformAdmin && (
            <button className="button ghost" onClick={toggleActive}>
              {tenant.isActive ? 'Pausar' : 'Activar'}
            </button>
          )}
        </div>
      </header>
      <ErrorNotice error={statusError} />

      {tabs.length > 1 && (
        <div className="tabs" role="tablist">
          {tabs.map((t) => (
            <button key={t.id} role="tab" className="tab" aria-selected={tab === t.id} onClick={() => go(`/t/${tenant.id}/${t.id}`)}>
              {t.label}
              {t.id === 'conocimiento' && tenant.documentCount > 0 && <span className="count"> {tenant.documentCount}</span>}
              {t.id === 'conversaciones' && tenant.escalatedCount > 0 && <span className="badge">{tenant.escalatedCount}</span>}
            </button>
          ))}
        </div>
      )}

      <div role="tabpanel">
        {tab === 'conversaciones' && (
          <ConversationsTab tenant={tenant} me={me} conversationId={conversationId} onChanged={onChanged} />
        )}
        {tab === 'conocimiento' && <KnowledgeTab tenant={tenant} onChanged={onChanged} />}
        {tab === 'comportamiento' && <BehaviorTab draft={draft} />}
        {tab === 'acciones' && <ToolsTab tenant={tenant} draft={draft} onChanged={onChanged} />}
        {tab === 'apariencia' && <AppearanceTab draft={draft} />}
        {tab === 'integracion' && <IntegrationTab tenant={tenant} draft={draft} onChanged={onChanged} />}
        {tab === 'equipo' && <TeamTab tenant={tenant} />}
      </div>

      {isAdmin && (draft.dirty || draft.error != null) && (
        <div className="save-bar" role="region" aria-label="Cambios sin guardar">
          <span>{draft.error ? (draft.error as Error).message : 'Tienes cambios sin guardar.'}</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="button" onClick={draft.discard} disabled={draft.saving}>
              Descartar
            </button>
            <button className="button primary" onClick={draft.save} disabled={draft.saving}>
              {draft.saving ? 'Guardando…' : 'Guardar cambios'}
            </button>
          </div>
        </div>
      )}

      {testing && <TestChat tenant={tenant} dirty={draft.dirty} onClose={() => setTesting(false)} />}
    </div>
  )
}
