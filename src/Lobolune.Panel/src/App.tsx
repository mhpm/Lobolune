import { useCallback, useEffect, useState } from 'react'
import { ThemeProvider } from 'next-themes'
import {
  BookOpenIcon,
  LifeBuoyIcon,
  ChevronsUpDownIcon,
  LogOutIcon,
  MessageCircleIcon,
  MessagesSquareIcon,
  Settings2Icon,
  ArchiveIcon,
  MoreHorizontalIcon,
  PaletteIcon,
  PauseIcon,
  PlayIcon,
  PlugIcon,
  PlusIcon,
  UserRoundIcon,
  SlidersHorizontalIcon,
  Trash2Icon,
  UsersIcon,
  ZapIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import { api, setAdminKey, type Me, type Tenant } from '@/api'
import { ErrorNotice } from '@/components/common'
import { ConfirmProvider, useConfirm } from '@/components/confirm'
import { DeleteTenantDialog } from '@/components/DeleteTenantDialog'
import { Logo, Moon } from '@/components/Moon'
import { TestChat } from '@/components/TestChat'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Progress } from '@/components/ui/progress'
import { Separator } from '@/components/ui/separator'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { Account } from '@/pages/Account'
import { Access, Login } from '@/pages/Login'
import { ResetPassword } from '@/pages/ResetPassword'
import { NewTenant } from '@/pages/NewTenant'
import { Guide } from '@/pages/Guide'
import { isGuideSection, type GuideSectionId } from '@/pages/guideSections'
import { readiness, readinessFraction } from '@/readiness'
import { AppearanceTab } from '@/tabs/AppearanceTab'
import { BehaviorTab } from '@/tabs/BehaviorTab'
import { ConversationsTab } from '@/tabs/ConversationsTab'
import { HistoryTab } from '@/tabs/HistoryTab'
import { IntegrationTab } from '@/tabs/IntegrationTab'
import { KnowledgeTab } from '@/tabs/KnowledgeTab'
import { TeamTab } from '@/tabs/TeamTab'
import { ToolsTab } from '@/tabs/ToolsTab'
import { useConfigDraft } from '@/useConfigDraft'

// Dos grupos: el día a día con los clientes (atención) y cómo funciona el asistente (configuración).
// Las rutas no cambian (#/t/<empresa>/<id>), así que los enlaces de los correos siguen sirviendo.
const TABS = [
  { id: 'conversaciones', label: 'Conversaciones', icon: MessagesSquareIcon, adminOnly: false, group: 'atencion' },
  { id: 'historial', label: 'Historial', icon: ArchiveIcon, adminOnly: false, group: 'atencion' },
  { id: 'conocimiento', label: 'Conocimiento', icon: BookOpenIcon, adminOnly: true, group: 'config' },
  { id: 'comportamiento', label: 'Comportamiento', icon: SlidersHorizontalIcon, adminOnly: true, group: 'config' },
  { id: 'acciones', label: 'Acciones', icon: ZapIcon, adminOnly: true, group: 'config' },
  { id: 'apariencia', label: 'Apariencia', icon: PaletteIcon, adminOnly: true, group: 'config' },
  { id: 'integracion', label: 'Canales', icon: PlugIcon, adminOnly: true, group: 'config' },
  { id: 'equipo', label: 'Equipo', icon: UsersIcon, adminOnly: true, group: 'config' },
] as const

type Tab = (typeof TABS)[number]

type TabId = (typeof TABS)[number]['id']

type Route =
  | { page: 'home' }
  | { page: 'new' }
  | { page: 'guide'; section: GuideSectionId | null }
  | { page: 'access'; token: string }
  | { page: 'reset'; token: string }
  | { page: 'account' }
  | { page: 'tenant'; id: string; tab: TabId | null; conversationId: string | null }

function parseRoute(hash: string): Route {
  // La query (?error=...) viaja en el hash: se separa antes de partir la ruta.
  const parts = hash.replace(/^#\/?/, '').split('?')[0].split('/')
  if (parts[0] === 'acceder' && parts[1]) return { page: 'access', token: parts[1] }
  if (parts[0] === 'restablecer' && parts[1]) return { page: 'reset', token: parts[1] }
  if (parts[0] === 'cuenta') return { page: 'account' }
  if (parts[0] === 'nueva') return { page: 'new' }
  if (parts[0] === 'guia') return { page: 'guide', section: isGuideSection(parts[1]) ? parts[1] : null }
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
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange storageKey="lobolune-theme">
      <TooltipProvider delayDuration={300}>
        <ConfirmProvider>
          <Panel />
          <Toaster position="bottom-center" />
        </ConfirmProvider>
      </TooltipProvider>
    </ThemeProvider>
  )
}

function Panel() {
  const [me, setMe] = useState<Me | null | undefined>(undefined)
  const [route, setRoute] = useState(() => parseRoute(window.location.hash))
  const [tenants, setTenants] = useState<Tenant[] | null>(null)
  const [error, setError] = useState<unknown>(null)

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
    if (route.page !== 'access' && route.page !== 'reset') loadMe()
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

  // Sin empresa elegida: abre la primera.
  useEffect(() => {
    if (route.page === 'home' && tenants && tenants.length > 0) go(`/t/${tenants[0].id}`)
  }, [route, tenants])

  const onAccess = useCallback(() => {
    go('/')
    loadMe()
  }, [loadMe])

  if (route.page === 'access') return <Access token={route.token} onSuccess={onAccess} />
  if (route.page === 'reset') return <ResetPassword token={route.token} onSuccess={onAccess} />
  if (me === undefined) return null
  if (me === null) return <Login onSuccess={loadMe} />

  const current = route.page === 'tenant' ? tenants?.find((t) => t.id === route.id) : undefined
  const currentTab = route.page === 'tenant' ? TABS.find((t) => t.id === route.tab) : undefined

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
    <SidebarProvider>
      <AppSidebar
        me={me}
        tenants={tenants}
        currentId={current?.id}
        creating={route.page === 'new'}
        inGuide={route.page === 'guide'}
        onLogout={logout}
      />
      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-20 flex h-12 shrink-0 items-center gap-2 border-b bg-background/85 px-3 backdrop-blur sm:px-4">
          <SidebarTrigger className="-ml-1 text-muted-foreground" />
          <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-4" />
          <nav aria-label="Ubicación" className="flex min-w-0 items-center gap-1.5 text-sm">
            {route.page === 'new' ? (
              <span className="font-medium">Nueva empresa</span>
            ) : route.page === 'account' ? (
              <span className="font-medium">Mi cuenta</span>
            ) : route.page === 'guide' ? (
              <span className="font-medium">Guía de uso</span>
            ) : current ? (
              <>
                <span className={cn('truncate', currentTab ? 'text-muted-foreground' : 'font-medium')}>{current.name}</span>
                {currentTab && (
                  <>
                    <span className="text-muted-foreground/60">/</span>
                    {currentTab.group === 'config' && (
                      <>
                        <span className="truncate text-muted-foreground max-sm:hidden">Configuración</span>
                        <span className="text-muted-foreground/60 max-sm:hidden">/</span>
                      </>
                    )}
                    <span className="truncate font-medium">{currentTab.label}</span>
                  </>
                )}
              </>
            ) : (
              <span className="font-medium">Lobolune</span>
            )}
          </nav>
          <ThemeToggle className="ml-auto" />
        </header>

        <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 pt-6 pb-28 sm:px-6 lg:px-8">
          <ErrorNotice error={error} />
          {route.page === 'account' && <Account me={me} onChanged={loadMe} />}
          {route.page === 'guide' && <Guide section={route.section} />}
          {route.page === 'new' && me.isPlatformAdmin && <NewTenant onCreated={refresh} onOpen={(id) => go(`/t/${id}`)} />}
          {route.page === 'home' && tenants?.length === 0 && (
            <EmptyPage
              title={me.isPlatformAdmin ? 'Todavía no hay empresas' : 'Sin empresas asignadas'}
              description={
                me.isPlatformAdmin
                  ? 'Crea la primera para cargar sus documentos y reglas, y obtener el código del chat.'
                  : 'Tu acceso ya no incluye ninguna empresa. Pídele a un administrador de tu empresa que te invite de nuevo.'
              }
            >
              {me.isPlatformAdmin && (
                <Button size="lg" onClick={() => go('/nueva')}>
                  <PlusIcon /> Crear empresa
                </Button>
              )}
            </EmptyPage>
          )}
          {route.page === 'tenant' && tenants && !current && (
            <EmptyPage title="No encontramos esa empresa" description="Puede que se haya borrado o que no tengas acceso. Elige otra en la lista." />
          )}
          {route.page === 'tenant' && current && (
            <TenantView
              key={current.id}
              tenant={current}
              me={me}
              tab={route.tab}
              conversationId={route.conversationId}
              onChanged={refresh}
              onDeleted={() => {
                go('/')
                refresh()
              }}
              onSaved={(saved) => {
                setTenants((list) => list?.map((t) => (t.id === saved.id ? { ...saved, channels: t.channels } : t)) ?? null)
                toast.success('Cambios guardados')
              }}
            />
          )}
        </main>
      </SidebarInset>
    </SidebarProvider>
  )
}

function EmptyPage({ title, description, children }: { title: string; description: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 py-24 text-center">
      <Moon fraction={0.15} size={56} />
      <h1 className="mt-2 text-xl font-semibold tracking-tight">{title}</h1>
      <p className="max-w-sm text-sm text-pretty text-muted-foreground">{description}</p>
      {children && <div className="mt-3">{children}</div>}
    </div>
  )
}

function AppSidebar({
  me,
  tenants,
  currentId,
  creating,
  inGuide,
  onLogout,
}: {
  me: Me
  tenants: Tenant[] | null
  currentId: string | undefined
  creating: boolean
  inGuide: boolean
  onLogout: () => void
}) {
  const { isMobile, setOpenMobile } = useSidebar()
  const navigate = (path: string) => {
    go(path)
    if (isMobile) setOpenMobile(false)
  }
  const who = me.user ? me.user.name || me.user.email : 'Clave de administración'
  const initials = who
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('')

  return (
    <Sidebar>
      <SidebarHeader className="px-3 pt-3">
        <div className="flex items-center gap-2.5 px-1 py-1">
          <Logo size={28} />
          <span className="text-[0.95rem] font-semibold tracking-tight">Lobolune</span>
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>{me.isPlatformAdmin ? 'Empresas' : tenants?.length === 1 ? 'Tu empresa' : 'Tus empresas'}</SidebarGroupLabel>
          <SidebarMenu>
            {tenants?.map((t) => {
              const fraction = readinessFraction(t)
              return (
                <SidebarMenuItem key={t.id}>
                  <SidebarMenuButton
                    isActive={currentId === t.id}
                    onClick={() => navigate(`/t/${t.id}`)}
                    tooltip={t.name}
                    className="h-9"
                  >
                    <Moon fraction={fraction} size={18} title={`${t.name}: configuración al ${Math.round(fraction * 100)}%`} />
                    <span className={cn('truncate', !t.isActive && 'text-muted-foreground')}>{t.name}</span>
                    {!t.isActive && <PauseIcon className="ml-auto size-3.5! text-muted-foreground" aria-label="En pausa" />}
                  </SidebarMenuButton>
                  {t.escalatedCount > 0 && (
                    <SidebarMenuBadge className="rounded-full bg-amber-100 px-1.5 text-amber-800 peer-hover/menu-button:text-amber-800 peer-data-[active=true]/menu-button:text-amber-800">
                      <span className="sr-only">Esperan a una persona: </span>
                      {t.escalatedCount}
                    </SidebarMenuBadge>
                  )}
                </SidebarMenuItem>
              )
            })}
            {me.isPlatformAdmin && (
              <SidebarMenuItem>
                <SidebarMenuButton isActive={creating} onClick={() => navigate('/nueva')} className="h-9 text-muted-foreground">
                  <PlusIcon />
                  <span>Nueva empresa</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            )}
          </SidebarMenu>
        </SidebarGroup>
        <SidebarGroup className="mt-auto">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton isActive={inGuide} onClick={() => navigate('/guia')} tooltip="Guía de uso" className="h-9 text-muted-foreground">
                <LifeBuoyIcon />
                <span>Guía de uso</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="p-3">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton size="lg" className="data-[state=open]:bg-sidebar-accent">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sidebar-accent text-xs font-semibold">
                {initials || 'L'}
              </span>
              <span className="grid min-w-0 flex-1 text-left leading-tight">
                <span className="truncate text-sm font-medium">{who}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {me.isPlatformAdmin ? 'Administra Lobolune' : me.user?.email}
                </span>
              </span>
              <ChevronsUpDownIcon className="ml-auto text-muted-foreground" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent side={isMobile ? 'top' : 'right'} align="end" className="w-56">
            <DropdownMenuLabel className="truncate font-normal text-muted-foreground">{me.user?.email ?? who}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => navigate('/cuenta')}>
              <UserRoundIcon /> Mi cuenta
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onLogout}>
              <LogOutIcon /> Cerrar sesión
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarFooter>
    </Sidebar>
  )
}

function TenantView({
  tenant,
  me,
  tab: requestedTab,
  conversationId,
  onChanged,
  onDeleted,
  onSaved,
}: {
  tenant: Tenant
  me: Me
  tab: TabId | null
  conversationId: string | null
  onChanged: () => void
  onDeleted: () => void
  onSaved: (tenant: Tenant) => void
}) {
  const confirm = useConfirm()
  const isAdmin = tenant.role === 'Admin'
  const tabs = TABS.filter((t) => isAdmin || !t.adminOnly)
  // Por defecto: si hay gente esperando o es agente, la bandeja; si no, el conocimiento.
  const fallback: TabId = !isAdmin || tenant.escalatedCount > 0 ? 'conversaciones' : 'conocimiento'
  const tab = requestedTab && tabs.some((t) => t.id === requestedTab) ? requestedTab : fallback
  const configTabs = tabs.filter((t) => t.group === 'config')
  const inConfig = configTabs.some((t) => t.id === tab)
  // Arriba: las de atención y una sola entrada "Configuración" que abre su primera sección.
  const primary: { key: string; target: TabId; label: string; icon: Tab['icon']; active: boolean }[] = [
    ...tabs.filter((t) => t.group === 'atencion').map((t) => ({ key: t.id, target: t.id, label: t.label, icon: t.icon, active: tab === t.id })),
    ...(configTabs.length > 0
      ? [{ key: 'config', target: configTabs[0].id, label: 'Configuración', icon: Settings2Icon, active: inConfig }]
      : []),
  ]

  const draft = useConfigDraft(tenant, onSaved)
  const [testing, setTesting] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [statusError, setStatusError] = useState<unknown>(null)
  const steps = readiness(tenant)
  const done = steps.filter((s) => s.done).length
  const assistant = tenant.config.persona.assistantName

  // Avisa antes de cerrar la pestaña con cambios sin guardar.
  useEffect(() => {
    if (!draft.dirty) return
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', onUnload)
    return () => window.removeEventListener('beforeunload', onUnload)
  }, [draft.dirty])

  async function toggleActive() {
    if (
      tenant.isActive &&
      !(await confirm({
        title: `¿Pausar a ${assistant}?`,
        description: `El asistente de ${tenant.name} deja de responder en todos sus canales hasta que lo actives de nuevo.`,
        confirmLabel: 'Pausar',
        destructive: true,
      }))
    )
      return
    try {
      await api.updateTenant(tenant.id, tenant.name, !tenant.isActive)
      onChanged()
      toast.success(tenant.isActive ? 'Asistente en pausa' : 'Asistente activado')
    } catch (e) {
      setStatusError(e)
    }
  }

  return (
    <>
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-2xl font-semibold tracking-tight">{tenant.name}</h1>
            {tenant.isActive ? (
              <Badge variant="outline" className="gap-1.5 text-muted-foreground">
                <span className="size-1.5 rounded-full bg-emerald-500" /> Activo
              </Badge>
            ) : (
              <Badge variant="secondary" className="gap-1.5">
                <PauseIcon /> En pausa
              </Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {tenant.escalatedCount > 0 ? (
              <span className="font-medium text-amber-700">
                {tenant.escalatedCount === 1 ? 'Una persona espera' : `${tenant.escalatedCount} personas esperan`} respuesta del equipo.
              </span>
            ) : (
              <>
                {assistant} {tenant.isActive ? 'está atendiendo.' : 'no está respondiendo.'}
                {!isAdmin && ' Aquí aparecen las conversaciones que necesiten a una persona.'}
              </>
            )}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          {me.isPlatformAdmin && (
            <Button variant="outline" onClick={toggleActive}>
              {tenant.isActive ? <PauseIcon /> : <PlayIcon />}
              {tenant.isActive ? 'Pausar' : 'Activar'}
            </Button>
          )}
          {me.isPlatformAdmin && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="Más opciones">
                  <MoreHorizontalIcon />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(true)}>
                  <Trash2Icon /> Eliminar empresa
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {isAdmin && (
            <Button onClick={() => setTesting(true)}>
              <MessageCircleIcon /> Probar el asistente
            </Button>
          )}
        </div>
      </header>
      <ErrorNotice error={statusError} />
      {me.isPlatformAdmin && (
        <DeleteTenantDialog tenant={tenant} open={deleting} onOpenChange={setDeleting} onDeleted={onDeleted} />
      )}

      {isAdmin && done < steps.length && (
        <section aria-label="Configuración pendiente" className="flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-xs sm:flex-row sm:items-center sm:gap-5">
          <div className="flex items-center gap-3 sm:w-64 sm:shrink-0">
            <Moon fraction={done / steps.length} size={36} />
            <div className="flex-1">
              <p className="text-sm font-medium">
                {done} de {steps.length} pasos listos
              </p>
              <Progress value={(done / steps.length) * 100} className="mt-1.5 h-1.5" />
            </div>
          </div>
          <ul className="flex flex-wrap gap-1.5">
            {steps
              .filter((s) => !s.done)
              .map((s) => (
                <li key={s.label}>
                  <a
                    href={`#/t/${tenant.id}/${s.tab}`}
                    className="inline-flex h-7 items-center gap-1.5 rounded-full border border-dashed px-3 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-accent hover:text-accent-foreground"
                  >
                    <PlusIcon className="size-3" />
                    {s.label}
                  </a>
                </li>
              ))}
          </ul>
        </section>
      )}

      {tabs.length > 1 && (
        <nav aria-label="Secciones" className="flex flex-col gap-3">
          <div className="scrollbar-none -mx-4 overflow-x-auto border-b px-4 sm:mx-0 sm:px-0">
            <div className="flex gap-1">
              {primary.map((t) => {
                const Icon = t.icon
                return (
                  <a
                    key={t.key}
                    href={`#/t/${tenant.id}/${t.target}`}
                    aria-current={t.active ? 'page' : undefined}
                    className={cn(
                      'relative inline-flex h-10 shrink-0 items-center gap-2 px-2.5 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground',
                      'after:absolute after:inset-x-1.5 after:-bottom-px after:h-0.5 after:rounded-full',
                      t.active && 'text-foreground after:bg-primary',
                      t.key === 'config' && 'ml-auto',
                    )}
                  >
                    <Icon className="size-4" />
                    {t.label}
                    {t.key === 'conversaciones' && tenant.escalatedCount > 0 && (
                      <span className="rounded-full bg-amber-100 px-1.5 text-xs font-semibold text-amber-800 tabular-nums dark:bg-amber-950/60 dark:text-amber-300">
                        {tenant.escalatedCount}
                      </span>
                    )}
                  </a>
                )
              })}
            </div>
          </div>
          {inConfig && (
            <div className="flex items-center gap-3">
              <div role="group" aria-label="Configuración" className="scrollbar-none -mx-4 min-w-0 overflow-x-auto px-4 sm:mx-0 sm:px-0">
                <div className="inline-flex shrink-0 gap-0.5 rounded-lg bg-muted p-0.5">
                  {configTabs.map((t) => {
                    const Icon = t.icon
                    return (
                      <a
                        key={t.id}
                        href={`#/t/${tenant.id}/${t.id}`}
                        aria-current={tab === t.id ? 'page' : undefined}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-[0.8rem] font-medium whitespace-nowrap text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=page]:bg-card aria-[current=page]:text-foreground aria-[current=page]:shadow-xs"
                      >
                        <Icon className="size-3.5" />
                        {t.label}
                        {t.id === 'conocimiento' && tenant.documentCount > 0 && (
                          <span className="text-xs text-muted-foreground tabular-nums">{tenant.documentCount}</span>
                        )}
                      </a>
                    )
                  })}
                </div>
              </div>
              <a
                href={`#/guia/${tab}`}
                className="ml-auto inline-flex shrink-0 items-center gap-1.5 text-[0.8rem] text-muted-foreground transition-colors hover:text-foreground max-sm:hidden"
              >
                <LifeBuoyIcon className="size-3.5" />
                ¿Cómo se llena?
              </a>
            </div>
          )}
        </nav>
      )}

      <div className="flex flex-col gap-5">
        {tab === 'conversaciones' && <ConversationsTab tenant={tenant} me={me} conversationId={conversationId} onChanged={onChanged} />}
        {tab === 'historial' && <HistoryTab tenant={tenant} isAdmin={isAdmin} />}
        {tab === 'conocimiento' && <KnowledgeTab tenant={tenant} onChanged={onChanged} />}
        {tab === 'comportamiento' && <BehaviorTab draft={draft} />}
        {tab === 'acciones' && <ToolsTab tenant={tenant} draft={draft} onChanged={onChanged} />}
        {tab === 'apariencia' && <AppearanceTab draft={draft} />}
        {tab === 'integracion' && <IntegrationTab tenant={tenant} draft={draft} onChanged={onChanged} />}
        {tab === 'equipo' && <TeamTab tenant={tenant} />}
      </div>

      {isAdmin && (draft.dirty || draft.error != null) && (
        <div
          role="region"
          aria-label="Cambios sin guardar"
          className="fixed inset-x-4 bottom-4 z-30 mx-auto flex max-w-xl animate-in items-center justify-between gap-3 rounded-xl border bg-card py-2 pr-2 pl-4 shadow-lg duration-200 fade-in-0 slide-in-from-bottom-4 md:left-[calc(var(--sidebar-width)+1rem)]"
        >
          <span className={cn('text-sm', draft.error ? 'text-destructive' : 'text-muted-foreground')}>
            {draft.error ? (draft.error as Error).message : 'Tienes cambios sin guardar'}
          </span>
          <div className="flex shrink-0 gap-2">
            <Button variant="ghost" onClick={draft.discard} disabled={draft.saving}>
              Descartar
            </Button>
            <Button onClick={draft.save} disabled={draft.saving}>
              {draft.saving ? 'Guardando…' : 'Guardar'}
            </Button>
          </div>
        </div>
      )}

      <TestChat tenant={tenant} dirty={draft.dirty} open={testing} onOpenChange={setTesting} />
    </>
  )
}
