import { useEffect, type ReactNode } from 'react'
import {
  ArrowRightIcon,
  BookOpenIcon,
  BotIcon,
  CheckIcon,
  KeyRoundIcon,
  LightbulbIcon,
  MessagesSquareIcon,
  SendIcon,
  SparklesIcon,
  UserRoundCheckIcon,
  XIcon,
  ZapIcon,
  type LucideIcon,
} from 'lucide-react'
import { Moon } from '@/components/Moon'
import { GUIDE_SECTIONS, type GuideSectionId } from '@/pages/guideSections'
import { cn } from '@/lib/utils'

/*
 * Guía para los clientes: qué es cada pestaña del panel y cómo llenar cada campo.
 * Todos los ejemplos usan la misma empresa ficticia (Café Lunar y su asistente Luna)
 * para que se lean como un caso real de principio a fin.
 */

const COFFEE = '#7c4a2d'

export function Guide({ section }: { section: GuideSectionId | null }) {
  // Las rutas son #/guia/<sección>; el hash no sirve de ancla, así que se desplaza a mano.
  useEffect(() => {
    if (!section) {
      window.scrollTo({ top: 0 })
      return
    }
    document.getElementById(`guia-${section}`)?.scrollIntoView({ block: 'start' })
  }, [section])

  const groups = [...new Set(GUIDE_SECTIONS.map((s) => s.group))]

  return (
    <div className="grid gap-10 lg:grid-cols-[190px_1fr]">
      <aside className="max-lg:hidden">
        <nav aria-label="Contenido de la guía" className="sticky top-20 flex flex-col gap-5 text-sm">
          {groups.map((group) => (
            <div key={group} className="flex flex-col gap-1">
              <span className="px-2 text-xs font-medium text-muted-foreground">{group}</span>
              {GUIDE_SECTIONS.filter((s) => s.group === group).map((s) => (
                <a
                  key={s.id}
                  href={`#/guia/${s.id}`}
                  aria-current={section === s.id ? 'true' : undefined}
                  className="flex items-center gap-2 rounded-md px-2 py-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground aria-current:bg-accent aria-current:text-accent-foreground"
                >
                  <s.icon className="size-3.5" />
                  {s.label}
                </a>
              ))}
            </div>
          ))}
        </nav>
      </aside>

      <article className="flex min-w-0 flex-col gap-16">
        <Intro />
        <Access />
        <Conversations />
        <History />
        <Knowledge />
        <Behavior />
        <Actions />
        <Appearance />
        <Channels />
        <Team />
        <Faq />
      </article>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Piezas didácticas                                                   */
/* ------------------------------------------------------------------ */

function Access() {
  const ways: [string, ReactNode][] = [
    ['Con tu cuenta de Google o Microsoft', 'Si tu empresa lo tiene activado, verás los botones “Continuar con…” arriba de todo. Un clic y listo.'],
    ['Con correo y contraseña', 'Escribe tu correo y tu contraseña. Si fallas cinco veces seguidas, espera 15 minutos o usa “¿Olvidaste tu contraseña?”.'],
    ['Con un enlace por correo', 'Toca “Enviarme un enlace por correo” y abre el mensaje que te llega. El enlace sirve una vez y vence en 20 minutos.'],
    ['Con la clave de administración', 'Solo para quien administra Lobolune: es la clave definida en la configuración de la API.'],
  ]
  return (
    <GuideSection
      id="acceso"
      kicker="Empieza aquí"
      title="Cómo entrar"
      lead="Hay cuatro maneras de entrar al panel. Todas exigen que un administrador de tu empresa te haya invitado antes."
    >
      <div className="flex flex-col divide-y rounded-xl border bg-card shadow-xs">
        {ways.map(([title, text]) => (
          <div key={title} className="px-5 py-4">
            <p className="text-sm font-medium">{title}</p>
            <p className="mt-1 max-w-prose text-sm leading-relaxed text-muted-foreground">{text}</p>
          </div>
        ))}
      </div>
      <Block
        title="Mi cuenta"
        description="Abre el menú con tu nombre (abajo a la izquierda) y elige “Mi cuenta”."
      >
        <FieldDoc name="Contraseña">
          Crea una si entras solo con enlaces, o cámbiala (te pedimos la actual). Necesita al menos 10 caracteres; una frase larga funciona muy bien.
        </FieldDoc>
        <FieldDoc name="Cuentas vinculadas">
          Vincula Google o Microsoft para entrar con un clic, o desvincúlalas. Si olvidaste la contraseña, “¿Olvidaste tu contraseña?” en la pantalla
          de entrada te envía un enlace para elegir otra.
        </FieldDoc>
      </Block>
    </GuideSection>
  )
}

function GuideSection({ id, kicker, title, lead, children }: { id: GuideSectionId; kicker: string; title: string; lead: ReactNode; children: ReactNode }) {
  const icon = GUIDE_SECTIONS.find((s) => s.id === id)!.icon
  const Icon = icon
  return (
    <section id={`guia-${id}`} className="flex scroll-mt-20 flex-col gap-6" aria-labelledby={`guia-${id}-titulo`}>
      <header className="flex flex-col gap-3">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium tracking-wide text-primary uppercase">
          <Icon className="size-3.5" />
          {kicker}
        </span>
        <h2 id={`guia-${id}-titulo`} className="text-2xl font-semibold tracking-tight text-balance">
          {title}
        </h2>
        <p className="max-w-prose text-[0.95rem] leading-relaxed text-pretty text-muted-foreground">{lead}</p>
      </header>
      {children}
    </section>
  )
}

/** Un bloque de la pantalla real (ej. "Reglas"), con los campos que contiene. */
function Block({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 rounded-xl border bg-card p-5 shadow-xs">
      <div className="flex flex-col gap-1">
        <h3 className="font-semibold">{title}</h3>
        {description && <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">{description}</p>}
      </div>
      <div className="@container flex flex-col divide-y">{children}</div>
    </div>
  )
}

/** Un campo: qué es, un ejemplo ya llenado y, si hace falta, un consejo. */
function FieldDoc({ name, optional, children, example, multiline, tip }: { name: string; optional?: boolean; children: ReactNode; example?: ReactNode; multiline?: boolean; tip?: ReactNode }) {
  return (
    <div className="grid gap-3 py-4 first:pt-0 last:pb-0 @xl:grid-cols-[1fr_1.1fr] @xl:gap-6">
      <div className="flex flex-col gap-1.5">
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
          {name}
          {optional && <span className="rounded bg-muted px-1.5 py-px text-[0.7rem] font-normal text-muted-foreground">opcional</span>}
        </p>
        <div className="text-sm leading-relaxed text-muted-foreground [&_strong]:font-medium [&_strong]:text-foreground">{children}</div>
        {tip && <Tip>{tip}</Tip>}
      </div>
      {example !== undefined && <Example multiline={multiline}>{example}</Example>}
    </div>
  )
}

/** Simula el campo del panel ya llenado. */
function Example({ children, multiline, label = 'Ejemplo' }: { children: ReactNode; multiline?: boolean; label?: string }) {
  return (
    <div className="flex flex-col gap-1.5 self-start">
      <span className="text-[0.7rem] font-medium tracking-wide text-muted-foreground uppercase">{label}</span>
      <div
        className={cn(
          'rounded-lg border border-dashed border-primary/35 bg-primary/[0.04] px-3 text-sm text-foreground',
          multiline ? 'py-2.5 leading-relaxed whitespace-pre-line' : 'flex min-h-9 items-center py-1.5',
        )}
      >
        {children}
      </div>
    </div>
  )
}

function Tip({ children, tone = 'tip' }: { children: ReactNode; tone?: 'tip' | 'warning' }) {
  return (
    <div
      className={cn(
        'mt-1 flex gap-2 rounded-lg px-3 py-2 text-[0.8rem] leading-relaxed',
        tone === 'tip' ? 'bg-accent/70 text-accent-foreground' : 'bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200',
      )}
    >
      <LightbulbIcon className="mt-0.5 size-3.5 shrink-0" />
      <div>{children}</div>
    </div>
  )
}

function DoDont({ good, bad, goodTitle = 'Así sí', badTitle = 'Así no' }: { good: ReactNode[]; bad: ReactNode[]; goodTitle?: string; badTitle?: string }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="rounded-xl border border-emerald-600/20 bg-emerald-50/60 p-4 dark:bg-emerald-950/25">
        <p className="mb-2.5 flex items-center gap-1.5 text-sm font-semibold text-emerald-800 dark:text-emerald-300">
          <CheckIcon className="size-4" /> {goodTitle}
        </p>
        <ul className="flex flex-col gap-2 text-sm leading-relaxed">
          {good.map((g, i) => (
            <li key={i} className="flex gap-2">
              <span className="mt-2 size-1 shrink-0 rounded-full bg-emerald-600" />
              <span>{g}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="rounded-xl border border-rose-600/20 bg-rose-50/60 p-4 dark:bg-rose-950/25">
        <p className="mb-2.5 flex items-center gap-1.5 text-sm font-semibold text-rose-800 dark:text-rose-300">
          <XIcon className="size-4" /> {badTitle}
        </p>
        <ul className="flex flex-col gap-2 text-sm leading-relaxed">
          {bad.map((b, i) => (
            <li key={i} className="flex gap-2">
              <span className="mt-2 size-1 shrink-0 rounded-full bg-rose-600" />
              <span>{b}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

type Line = { from: 'cliente' | 'asistente' | 'equipo' | 'sistema'; text: ReactNode }

/** Una conversación de muestra, para ver el efecto de lo que se configura. */
function ChatPreview({ title, lines }: { title: string; lines: Line[] }) {
  return (
    <figure className="overflow-hidden rounded-xl border bg-card shadow-xs">
      <figcaption className="flex items-center gap-2 border-b bg-muted/40 px-4 py-2.5 text-xs font-medium text-muted-foreground">
        <MessagesSquareIcon className="size-3.5" /> {title}
      </figcaption>
      <div className="flex flex-col gap-2.5 p-4">
        {lines.map((l, i) =>
          l.from === 'sistema' ? (
            <p key={i} className="self-center rounded-full bg-muted px-3 py-1 text-center text-[0.7rem] text-muted-foreground">
              {l.text}
            </p>
          ) : (
            <div key={i} className={cn('flex max-w-[85%] flex-col gap-1', l.from === 'cliente' ? 'self-start' : 'items-end self-end')}>
              <span className="flex items-center gap-1 px-1 text-[0.7rem] text-muted-foreground">
                {l.from === 'cliente' && 'Cliente'}
                {l.from === 'asistente' && (
                  <>
                    <BotIcon className="size-3" /> Luna
                  </>
                )}
                {l.from === 'equipo' && (
                  <>
                    <UserRoundCheckIcon className="size-3" /> Marta, del equipo
                  </>
                )}
              </span>
              <div
                className={cn(
                  'rounded-2xl px-3.5 py-2 text-sm leading-relaxed',
                  l.from === 'cliente' && 'rounded-bl-md border bg-background',
                  l.from === 'asistente' && 'rounded-br-md bg-secondary',
                  l.from === 'equipo' && 'rounded-br-md bg-primary text-primary-foreground',
                )}
              >
                {l.text}
              </div>
            </div>
          ),
        )}
      </div>
    </figure>
  )
}

function Steps({ items }: { items: ReactNode[] }) {
  return (
    <ol className="flex flex-col gap-3">
      {items.map((item, i) => (
        <li key={i} className="flex gap-3 text-sm leading-relaxed">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground tabular-nums">
            {i + 1}
          </span>
          <div className="pt-0.5">{item}</div>
        </li>
      ))}
    </ol>
  )
}

function Pill({ className, children }: { className: string; children: ReactNode }) {
  return <span className={cn('inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium', className)}>{children}</span>
}

function Code({ children }: { children: ReactNode }) {
  return <code className="break-all">{children}</code>
}

/* ------------------------------------------------------------------ */
/* Secciones                                                           */
/* ------------------------------------------------------------------ */

function Intro() {
  const flow: { icon: LucideIcon; title: string; text: string }[] = [
    { icon: MessagesSquareIcon, title: 'Tu cliente pregunta', text: 'En el chat de tu sitio o por WhatsApp, a cualquier hora.' },
    { icon: BookOpenIcon, title: 'Luna busca la respuesta', text: 'En los documentos que cargaste y siguiendo tus reglas.' },
    { icon: ZapIcon, title: 'Consulta tu sistema', text: 'Si conectaste acciones: el estado de un pedido, un saldo…' },
    { icon: UserRoundCheckIcon, title: 'Tu equipo entra si hace falta', text: 'Cuando no sabe o el tema es delicado, te pasa la conversación.' },
  ]
  const checklist = [
    { label: 'Carga tus documentos', where: 'Conocimiento', id: 'conocimiento' },
    { label: 'Escribe tus reglas', where: 'Comportamiento', id: 'comportamiento' },
    { label: 'Autoriza tu sitio web', where: 'Canales', id: 'integracion' },
    { label: 'Conecta tus sistemas (opcional)', where: 'Acciones', id: 'acciones' },
    { label: 'Invita a tu equipo', where: 'Equipo', id: 'equipo' },
  ]

  return (
    <section id="guia-inicio" className="flex scroll-mt-20 flex-col gap-8">
      <header className="flex flex-col gap-3">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium tracking-wide text-primary uppercase">
          <SparklesIcon className="size-3.5" /> Guía de uso
        </span>
        <h1 className="text-3xl font-semibold tracking-tight text-balance">Todo lo que necesitas para que tu asistente atienda como tú</h1>
        <p className="max-w-prose text-base leading-relaxed text-pretty text-muted-foreground">
          Esta guía recorre cada pestaña del panel: para qué sirve, qué escribir en cada campo y cómo se ve el resultado. No necesitas saber de
          tecnología, salvo en las partes marcadas para tu equipo técnico.
        </p>
      </header>

      <div className="flex gap-4 rounded-xl border bg-card p-5 shadow-xs">
        <div className="flex size-11 shrink-0 items-center justify-center rounded-full text-xl" style={{ backgroundColor: `${COFFEE}22` }} aria-hidden="true">
          ☕
        </div>
        <div className="flex flex-col gap-1 text-sm leading-relaxed">
          <p className="font-semibold">Nuestro ejemplo: Café Lunar</p>
          <p className="text-muted-foreground">
            Una tienda en línea que vende café de especialidad y envía a todo México. Su asistente se llama <strong className="font-medium text-foreground">Luna</strong>.
            Todos los ejemplos de esta guía son suyos: cambia los datos por los de tu empresa.
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold tracking-tight">Cómo funciona, en un minuto</h2>
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {flow.map((step, i) => (
            <li key={step.title} className="relative flex flex-col gap-2 rounded-xl border bg-card p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="flex size-8 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                  <step.icon className="size-4" />
                </span>
                <span className="text-xs font-medium text-muted-foreground tabular-nums">{i + 1}</span>
              </div>
              <p className="text-sm font-semibold">{step.title}</p>
              <p className="text-[0.8rem] leading-relaxed text-muted-foreground">{step.text}</p>
              {i < flow.length - 1 && (
                <ArrowRightIcon className="absolute top-1/2 -right-3 z-10 size-4 -translate-y-1/2 rounded-full bg-background text-muted-foreground max-lg:hidden" />
              )}
            </li>
          ))}
        </ol>
      </div>

      <div className="flex flex-col gap-4 rounded-xl border bg-card p-5 shadow-xs">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold tracking-tight">Tu luna se llena con cada paso</h2>
          <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
            Junto al nombre de tu empresa, en la barra lateral, hay una luna. Crece con cada uno de estos cinco pasos; cuando está llena, tu
            asistente tiene todo para atender bien.
          </p>
        </div>
        <ol className="grid gap-2 sm:grid-cols-5">
          {checklist.map((c, i) => (
            <li key={c.id}>
              <a
                href={`#/guia/${c.id}`}
                className="flex h-full flex-col items-center gap-2 rounded-lg border bg-background p-3 text-center transition-colors hover:border-primary/40 hover:bg-accent/40"
              >
                <Moon fraction={(i + 1) / checklist.length} size={36} />
                <span className="text-[0.8rem] leading-snug font-medium">{c.label}</span>
                <span className="text-[0.7rem] text-muted-foreground">en {c.where}</span>
              </a>
            </li>
          ))}
        </ol>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border bg-card p-4 text-sm leading-relaxed shadow-xs">
          <p className="mb-1 font-semibold">Atención</p>
          <p className="text-muted-foreground">
            <strong className="font-medium text-foreground">Conversaciones</strong> e <strong className="font-medium text-foreground">Historial</strong>: el día a día
            con tus clientes. Las usa todo tu equipo.
          </p>
        </div>
        <div className="rounded-xl border bg-card p-4 text-sm leading-relaxed shadow-xs">
          <p className="mb-1 font-semibold">Configuración</p>
          <p className="text-muted-foreground">
            Lo que sabe tu asistente, cómo se comporta, cómo se ve y dónde atiende. Solo la ven los administradores.
          </p>
        </div>
      </div>

      <Tip>
        Antes de publicar cualquier cambio, usa el botón <strong>Probar el asistente</strong> (arriba a la derecha de tu empresa). Es un chat
        privado: puedes preguntarle lo que quieras sin que lo vea ningún cliente.
      </Tip>
    </section>
  )
}

function Conversations() {
  return (
    <GuideSection
      id="conversaciones"
      kicker="Atención"
      title="Conversaciones: la bandeja de tu equipo"
      lead="Aquí están todas las conversaciones activas, de todos los canales. Casi todas las resuelve Luna sola; tú solo entras cuando te necesita."
    >
      <Block title="Los tres estados de una conversación">
        <div className="grid gap-4 py-1 sm:grid-cols-3">
          <div className="flex flex-col gap-2">
            <Pill className="self-start bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300">Con el asistente</Pill>
            <p className="text-sm leading-relaxed text-muted-foreground">Luna está respondiendo. No tienes que hacer nada, pero puedes leerla cuando quieras.</p>
          </div>
          <div className="flex flex-col gap-2">
            <Pill className="self-start bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">Espera a una persona</Pill>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Luna le pasó la conversación a tu equipo. Tiene un punto ámbar y aparece primero: <strong className="font-medium text-foreground">es la que hay que atender</strong>.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <Pill className="self-start bg-muted text-muted-foreground">Cerrada</Pill>
            <p className="text-sm leading-relaxed text-muted-foreground">Ya se resolvió. Sale de la bandeja y se guarda en el Historial.</p>
          </div>
        </div>
      </Block>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-4">
          <h3 className="font-semibold">Cómo atender una conversación</h3>
          <Steps
            items={[
              <>
                Elige el filtro <strong>Esperan a una persona</strong> y abre la conversación.
              </>,
              <>Lee lo que el cliente ya habló con Luna: no le vuelvas a preguntar lo mismo.</>,
              <>
                Escribe tu respuesta y presiona <strong>Responder</strong> (o <kbd className="rounded border bg-muted px-1 text-xs">Ctrl</kbd> +{' '}
                <kbd className="rounded border bg-muted px-1 text-xs">Enter</kbd>). Le llega al cliente por el mismo canal en el que escribió.
              </>,
              <>
                Al terminar, elige <strong>Devolver al asistente</strong> si Luna puede seguir, o <strong>Cerrar</strong> si ya quedó resuelto.
              </>,
            ]}
          />
          <Tip>
            Si respondes en una conversación que está con el asistente, <strong>la tomas tú</strong>: Luna deja de contestar ahí hasta que la
            devuelvas.
          </Tip>
        </div>
        <ChatPreview
          title="Así se ve cuando Luna pasa una conversación"
          lines={[
            { from: 'cliente', text: 'Mi pedido llegó con la bolsa rota y quiero que me devuelvan el dinero.' },
            { from: 'asistente', text: 'Lamento mucho lo que pasó. Te comunico con una persona de nuestro equipo para resolverlo.' },
            { from: 'sistema', text: 'Pasó a “Espera a una persona” · se avisó al equipo por correo' },
            { from: 'equipo', text: 'Hola, soy Marta. Ya generé tu reembolso; lo verás en 3 a 5 días hábiles. ¡Perdón por la molestia!' },
          ]}
        />
      </div>

      <Block title="Avisarme por correo">
        <FieldDoc name="Interruptor “Avisarme por correo”">
          Arriba a la derecha de la bandeja. Si lo activas, te llega un correo con el enlace directo cada vez que una conversación pasa a una
          persona. Cada quien del equipo decide si quiere los avisos.
        </FieldDoc>
      </Block>

      <Tip tone="warning">
        En WhatsApp solo puedes responder dentro de las <strong>24 horas</strong> siguientes al último mensaje del cliente (es una regla de
        WhatsApp). Si respondes después, el panel te avisa que no se entregó.
      </Tip>
    </GuideSection>
  )
}

function History() {
  return (
    <GuideSection
      id="historial"
      kicker="Atención"
      title="Historial: todo lo que ya se resolvió"
      lead="Cada conversación que cierras se guarda aquí, con todos sus mensajes, por si un día necesitas consultarla: un reclamo que vuelve, una duda sobre lo que se le dijo a un cliente o simplemente para aprender qué preguntan más."
    >
      <Block title="Encontrar una conversación">
        <FieldDoc name="Buscar" example="bolsa rota">
          Busca a la vez en el <strong>nombre del contacto</strong>, su <strong>número</strong> y el <strong>texto de todos los mensajes</strong>.
          No importan mayúsculas ni minúsculas.
        </FieldDoc>
        <FieldDoc name="Canal" example="WhatsApp">
          Muestra solo las que llegaron por un canal: chat del sitio, WhatsApp, API o las pruebas del panel.
        </FieldDoc>
        <FieldDoc name="Fechas (desde / hasta)" example="01/11/2026  a  30/11/2026">
          Filtra por la fecha de la última actividad, que normalmente es cuando se cerró. Puedes llenar solo una de las dos.
        </FieldDoc>
      </Block>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5 rounded-xl border bg-card p-4 text-sm leading-relaxed shadow-xs">
          <p className="font-semibold">Reabrir</p>
          <p className="text-muted-foreground">
            La regresa a Conversaciones, con el asistente. Y si el cliente vuelve a escribir en una conversación cerrada, se reabre sola.
          </p>
        </div>
        <div className="flex flex-col gap-1.5 rounded-xl border border-destructive/25 bg-card p-4 text-sm leading-relaxed shadow-xs">
          <p className="font-semibold">Eliminar definitivamente</p>
          <p className="text-muted-foreground">
            Solo para administradores. Borra la conversación y todos sus mensajes <strong className="font-medium text-foreground">para siempre</strong>. Puedes marcar varias con
            las casillas y eliminarlas juntas.
          </p>
        </div>
      </div>
    </GuideSection>
  )
}

function Knowledge() {
  return (
    <GuideSection
      id="conocimiento"
      kicker="Configuración"
      title="Conocimiento: lo que sabe tu asistente"
      lead="Luna responde únicamente con lo que encuentre aquí. Piensa en esta pestaña como el manual que le darías a una persona nueva en su primer día: si no está en el manual, no lo sabe (y lo dice, en vez de inventar)."
    >
      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <Block title="Subir archivos" description="Arrastra los archivos al recuadro o haz clic para elegirlos.">
          <FieldDoc name="Qué subir">
            Preguntas frecuentes, políticas de envío y devoluciones, catálogo de productos, precios, horarios, manuales de uso. Formatos: PDF,
            Word, texto, Markdown, CSV o HTML, hasta 10 MB cada uno.
          </FieldDoc>
          <FieldDoc name="Qué pasa al subirlo">
            Cada documento se divide en <strong>fragmentos</strong>, como fichas. Cuando un cliente pregunta, Luna busca las fichas más
            parecidas a la pregunta y responde con ellas. Por eso conviene que cada tema esté explicado completo en un solo lugar.
          </FieldDoc>
        </Block>
        <ChatPreview
          title="Luna respondiendo con un documento"
          lines={[
            { from: 'cliente', text: '¿Cuánto tarda en llegar a Monterrey?' },
            {
              from: 'asistente',
              text: 'Enviamos a Monterrey en 2 a 4 días hábiles, y el envío es gratis en compras desde $600. ¿Te ayudo con algo más?',
            },
            { from: 'sistema', text: 'Respuesta tomada de “Política de envíos.pdf”' },
          ]}
        />
      </div>

      <DoDont
        goodTitle="Documentos que funcionan bien"
        badTitle="Documentos que confunden"
        good={[
          'Texto claro, con títulos por tema (“Envíos”, “Devoluciones”, “Formas de pago”).',
          'Preguntas frecuentes escritas como pregunta y respuesta.',
          'Información vigente, con precios y fechas actuales.',
          'Un tema completo en un solo lugar.',
        ]}
        bad={[
          'Fotos o escaneos de documentos: Luna no puede leer imágenes.',
          'Dos documentos que dicen cosas distintas (la lista de precios de 2024 y la de 2026).',
          'Información interna que no quieres que se le diga a un cliente.',
          'Tablas enormes sin explicación de qué significa cada columna.',
        ]}
      />

      <Block title="Pegar texto" description="Para respuestas cortas que no están en ningún documento. Se guarda igual que un archivo.">
        <FieldDoc name="Título" example="Horarios de atención">
          Un nombre corto para reconocerlo en la lista. Luna también lo usa para entender de qué trata.
        </FieldDoc>
        <FieldDoc
          name="Texto"
          multiline
          example={
            'Atendemos pedidos en línea las 24 horas.\nNuestra tienda física (Av. Lunar 123, Puebla) abre de lunes a viernes de 9:00 a 19:00 y sábados de 10:00 a 15:00. Domingos y días festivos está cerrada.'
          }
          tip="Escríbelo como se lo dirías a un cliente, con oraciones completas. Evita abreviaturas internas."
        >
          La información tal cual. Mientras más completa, mejor responde.
        </FieldDoc>
      </Block>

      <Tip>
        ¿Cambió una política? Borra el documento viejo de la lista <strong>Lo que sabe el asistente</strong> y sube el nuevo. Así Luna nunca
        mezcla información vieja con la actual. Para un detalle (una palabra mal leída de un PDF, un precio que cambió), abre el documento con el ojo y corrige el fragmento ahí mismo con el lápiz: el asistente usa el texto nuevo desde ese momento.
      </Tip>
    </GuideSection>
  )
}

function Behavior() {
  return (
    <GuideSection
      id="comportamiento"
      kicker="Configuración"
      title="Comportamiento: la personalidad y las reglas"
      lead="Si Conocimiento es lo que Luna sabe, Comportamiento es cómo lo dice y qué nunca debe hacer. Aquí defines su nombre, su tono, tus reglas de negocio y cuándo debe pasarle la conversación a tu equipo."
    >
      <Block title="Personalidad" description="Cómo se presenta el asistente ante tus clientes.">
        <FieldDoc name="Nombre del asistente" example="Luna">
          El nombre con el que se presenta. Elige uno corto y fácil de recordar; puede ser el de una persona o el de tu marca.
        </FieldDoc>
        <FieldDoc name="Nombre de la empresa" optional example="Café Lunar">
          Cómo debe referirse a tu negocio. Si lo dejas vacío, usa el nombre de la empresa en Lobolune.
        </FieldDoc>
        <FieldDoc name="Tono" example="cercano y alegre, frases cortas, tutea al cliente">
          Describe en pocas palabras cómo habla. Otros ejemplos: <em>formal y preciso, de usted</em> · <em>amable y paciente, sin tecnicismos</em>.
        </FieldDoc>
        <FieldDoc name="Idioma principal" example="Español">
          El idioma en que saluda y responde. Si un cliente le escribe en otro idioma, Luna le contesta en el suyo.
        </FieldDoc>
      </Block>

      <Block
        title="Reglas"
        description="Lo que el asistente siempre debe cumplir. Agrega una regla por renglón con “Agregar regla”."
      >
        <div className="flex flex-col gap-4 py-1">
          <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
            Escríbelas como se las explicarías a una persona nueva en tu equipo: <strong className="font-medium text-foreground">qué hacer, en qué caso y por qué</strong>. Una regla
            concreta se cumple; una regla vaga se interpreta.
          </p>
          <DoDont
            good={[
              '“Nunca prometas una fecha exacta de entrega; da el rango de 2 a 4 días hábiles.”',
              '“Antes de dar el estado de un pedido, pide el número de pedido y el correo con que se compró.”',
              '“Si preguntan por precios de mayoreo, pide nombre, empresa y cuántos kilos al mes, y pásalo a una persona.”',
              '“No recomiendes productos de otras marcas.”',
            ]}
            bad={[
              '“Sé bueno con los clientes.” (demasiado vago)',
              '“No digas cosas malas.” (¿cuáles?)',
              '“Responde todo bien.” (no se puede comprobar)',
              '“El envío cuesta $99.” (es información, va en Conocimiento)',
            ]}
          />
        </div>
      </Block>

      <Block title="Instrucciones adicionales" description="Contexto libre sobre tu empresa o tu forma de atender.">
        <FieldDoc
          name="Instrucciones adicionales"
          optional
          multiline
          example={
            'Somos una tostadora pequeña de Puebla; compramos el café directo a productores de Veracruz y Chiapas. Nuestros clientes suelen ser personas que preparan café en casa y preguntan qué molienda elegir según su cafetera. Cuando no estén seguros, recomienda el Lunar Clásico.'
          }
        >
          Úsalo para lo que no es una regla ni un documento: quiénes son tus clientes, qué te hace diferente, qué recomendar cuando dudan.
        </FieldDoc>
      </Block>

      <Block title="Pasar a una persona" description="Cuándo Luna deja la conversación en manos de tu equipo, y qué le dice al cliente.">
        <FieldDoc
          name="Temas que siempre atiende una persona"
          example={<span className="flex flex-wrap gap-1.5">{['reembolsos', 'reclamos legales', 'pedidos de mayoreo'].map((t) => <Pill key={t} className="bg-muted text-foreground">{t}</Pill>)}</span>}
          tip="Aunque no esté en la lista, Luna también pasa la conversación si el cliente pide hablar con una persona, si está muy molesto, si el tema es legal o delicado, o si no logra resolverlo después de dos intentos."
        >
          Temas delicados que prefieres atender tú. En cuanto el cliente los menciona, Luna no intenta resolverlos: pasa la conversación. Escribe
          uno por renglón, en pocas palabras.
        </FieldDoc>
        <FieldDoc
          name="Mensaje al pasar con una persona"
          multiline
          example="Te comunico con una persona de nuestro equipo. Te respondemos por aquí mismo en menos de una hora (lunes a sábado, de 9:00 a 19:00)."
        >
          Lo que el cliente lee justo cuando Luna pasa la conversación. Dile qué esperar y en cuánto tiempo.
        </FieldDoc>
        <FieldDoc
          name="Mensaje mientras espera"
          multiline
          example="Tu caso ya lo tiene una persona de nuestro equipo. Recibimos tu mensaje y te respondemos pronto."
        >
          Lo que responde si el cliente sigue escribiendo mientras espera a tu equipo. Así sabe que su mensaje llegó.
        </FieldDoc>
        <FieldDoc
          name="Avisar al equipo en esta URL"
          optional
          example={<Code>https://hooks.zapier.com/hooks/catch/123456/abcdef/</Code>}
          tip="Para tu equipo técnico. Si no la usas, los avisos por correo de la bandeja siguen funcionando."
        >
          Una dirección a la que Lobolune le envía los datos de la conversación cada vez que pasa a una persona. Sirve para recibir el aviso en
          Slack, en Zapier o en tu propio sistema.
        </FieldDoc>
      </Block>

      <Block title="Modelo de IA" description="Ajustes avanzados. En casi todos los casos se dejan como están.">
        <FieldDoc name="Proveedor y Modelo" optional example={<span className="text-muted-foreground">Predeterminado</span>}>
          Qué inteligencia artificial usa Luna. Déjalos vacíos para usar la recomendada por Lobolune; solo cámbialos si nuestro equipo te lo
          indica.
        </FieldDoc>
        <FieldDoc name="Fragmentos por respuesta" example="5">
          Cuántas fichas de tu Conocimiento lee Luna antes de contestar (de 0 a 20). Más fichas le dan más contexto en temas complicados, pero
          cada respuesta cuesta un poco más. 5 funciona bien para casi todos.
        </FieldDoc>
      </Block>
    </GuideSection>
  )
}

function Actions() {
  return (
    <GuideSection
      id="acciones"
      kicker="Configuración · para tu equipo técnico"
      title="Acciones: que Luna consulte tus sistemas"
      lead="Con Conocimiento, Luna responde preguntas generales (“¿cuánto cuesta el envío?”). Con Acciones responde las personales (“¿dónde está MI pedido?”), porque puede consultar tu sistema en el momento. Cada acción es una dirección de tu sistema (un endpoint) que Luna sabe cuándo usar."
    >
      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <Block title="Ejemplo completo: consultar un pedido" description="Así quedaría la acción de Café Lunar, campo por campo.">
          <FieldDoc name="Nombre" example={<Code>consultar_pedido</Code>}>
            Un identificador sin espacios ni acentos. Usa guiones bajos: <Code>consultar_pedido</Code>, <Code>ver_saldo</Code>.
          </FieldDoc>
          <FieldDoc name="Método" example="GET">
            <strong>GET</strong> para consultar. <strong>POST</strong>, <strong>PUT</strong>, <strong>PATCH</strong> o <strong>DELETE</strong> para crear, cambiar o borrar
            algo.
          </FieldDoc>
          <FieldDoc
            name="Cuándo usarla"
            multiline
            example="Consulta el estado, la paquetería y la fecha estimada de entrega de un pedido, a partir de su número de pedido."
            tip="Es el campo más importante: Luna decide si usar la acción leyendo solo este texto. Sé específico."
          >
            Explica qué hace y en qué situación usarla.
          </FieldDoc>
          <FieldDoc name="URL" example={<Code>{'https://api.cafelunar.com/pedidos/{numero_pedido}'}</Code>}>
            La dirección de tu sistema. Lo que va entre llaves, como <Code>{'{numero_pedido}'}</Code>, se reemplaza por el dato que dé el cliente.
          </FieldDoc>
          <FieldDoc name="Cómo se identifica ante tu sistema" example="Con la clave secreta de la empresa">
            Ver las tres opciones más abajo.
          </FieldDoc>
          <FieldDoc
            name="Datos que necesita"
            example={
              <span className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs">
                <span>numero_pedido</span>
                <span className="font-sans text-muted-foreground">Texto · obligatorio</span>
                <span className="font-sans">“Número de pedido, ej. CL-4512”</span>
              </span>
            }
          >
            Lo que Luna le pide al cliente antes de usar la acción. Si un dato no aparece entre llaves en la URL, se envía como parámetro (GET y
            DELETE) o en el cuerpo JSON (POST, PUT y PATCH).
          </FieldDoc>
          <FieldDoc name="Pedir confirmación antes de ejecutarla" example="Apagado (solo consulta)">
            Actívalo en las acciones que <strong>cambian algo</strong>, como <Code>cancelar_pedido</Code>: Luna le pregunta al cliente “¿Confirmas que
            quieres cancelar el pedido CL-4512?” y solo sigue si dice que sí.
          </FieldDoc>
        </Block>

        <div className="flex flex-col gap-4">
          <ChatPreview
            title="La acción en una conversación"
            lines={[
              { from: 'cliente', text: '¿Dónde está mi pedido?' },
              { from: 'asistente', text: 'Con gusto lo reviso. ¿Me compartes tu número de pedido? Empieza con CL.' },
              { from: 'cliente', text: 'CL-4512' },
              { from: 'sistema', text: 'Luna usó consultar_pedido' },
              { from: 'asistente', text: 'Tu pedido CL-4512 va en camino con Estafeta y llega el jueves 12. ¡Ya casi tienes tu café!' },
            ]}
          />
          <Tip>
            Pruébala con <strong>Probar el asistente</strong> usando un número de pedido real de prueba antes de anunciarla a tus clientes.
          </Tip>
        </div>
      </div>

      <Block title="Cómo se identifica ante tu sistema" description="Tu sistema necesita saber que la consulta viene de Lobolune. Hay tres opciones:">
        <div className="grid gap-4 py-1 md:grid-cols-3">
          {[
            {
              title: 'Sin autenticación',
              text: 'Para información pública, como el catálogo o la disponibilidad en tienda. Cualquiera podría consultarla.',
            },
            {
              title: 'Con la clave secreta de la empresa',
              text: (
                <>
                  Lobolune envía <Code>Authorization: Bearer &lt;clave&gt;</Code>. La clave la guardas abajo, en <strong className="font-medium text-foreground">Clave secreta para tus APIs</strong>; por seguridad no se vuelve a mostrar.
                </>
              ),
            },
            {
              title: 'Con la sesión del usuario',
              text: 'Usa el token de sesión del cliente que inició sesión en tu sitio. Así tu sistema solo le muestra SUS datos. Requiere el paso opcional de instalación en Canales.',
            },
          ].map((o) => (
            <div key={o.title} className="flex flex-col gap-1.5 rounded-lg border bg-background p-3.5">
              <p className="flex items-center gap-1.5 text-sm font-medium">
                <KeyRoundIcon className="size-3.5 text-muted-foreground" />
                {o.title}
              </p>
              <p className="text-[0.8rem] leading-relaxed text-muted-foreground">{o.text}</p>
            </div>
          ))}
        </div>
      </Block>
    </GuideSection>
  )
}

function Appearance() {
  return (
    <GuideSection
      id="apariencia"
      kicker="Configuración"
      title="Apariencia: cómo se ve el chat en tu sitio"
      lead="El botón de chat aparece en la esquina de tu sitio web. Aquí eliges su título, el primer mensaje que lee tu cliente y el color, para que se sienta parte de tu marca."
    >
      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <Block title="Chat en el sitio">
          <FieldDoc name="Título de la ventana" example="Café Lunar · Ayuda">
            Aparece en la parte de arriba del chat. Corto: el nombre de tu marca y, si quieres, “Ayuda” o “Soporte”.
          </FieldDoc>
          <FieldDoc
            name="Mensaje de bienvenida"
            multiline
            example="¡Hola! Soy Luna ☕ Te ayudo con tu pedido, envíos o a elegir tu café. ¿Qué necesitas?"
            tip="Decir qué puede hacer el asistente ayuda a que el cliente sepa qué preguntarle."
          >
            Lo primero que lee el cliente al abrir el chat.
          </FieldDoc>
          <FieldDoc
            name="Color principal"
            example={
              <span className="flex items-center gap-2 font-mono">
                <span className="size-5 rounded-md border" style={{ backgroundColor: COFFEE }} /> {COFFEE}
              </span>
            }
          >
            El color del botón y de la barra del chat. Elige uno de la lista o pega el código de tu marca (empieza con #). Que contraste bien con
            el blanco del texto.
          </FieldDoc>
        </Block>

        <figure className="flex flex-col items-center gap-3 self-start">
          <div className="w-full max-w-72 overflow-hidden rounded-2xl border bg-card shadow-lg">
            <div className="flex items-center gap-2 px-4 py-3 text-sm font-semibold text-white" style={{ backgroundColor: COFFEE }}>
              <span className="size-2 rounded-full bg-emerald-300" />
              Café Lunar · Ayuda
            </div>
            <div className="flex flex-col gap-2 bg-muted/30 p-3">
              <div className="max-w-[85%] rounded-2xl rounded-bl-md border bg-background px-3 py-2 text-[0.8rem] leading-relaxed">
                ¡Hola! Soy Luna ☕ Te ayudo con tu pedido, envíos o a elegir tu café. ¿Qué necesitas?
              </div>
            </div>
            <div className="flex items-center gap-2 border-t px-3 py-2.5">
              <span className="flex-1 text-xs text-muted-foreground">Escribe tu mensaje…</span>
              <span className="flex size-7 items-center justify-center rounded-full text-white" style={{ backgroundColor: COFFEE }}>
                <SendIcon className="size-3.5" />
              </span>
            </div>
          </div>
          <span className="flex size-12 items-center justify-center self-end rounded-full text-white shadow-lg" style={{ backgroundColor: COFFEE }} aria-hidden="true">
            <MessagesSquareIcon className="size-5" />
          </span>
          <figcaption className="text-xs text-muted-foreground">Vista aproximada con los datos de ejemplo</figcaption>
        </figure>
      </div>
    </GuideSection>
  )
}

function Channels() {
  return (
    <GuideSection
      id="integracion"
      kicker="Configuración · para tu equipo técnico"
      title="Canales: dónde atiende tu asistente"
      lead="Luna puede atender en el chat de tu sitio web y en tu WhatsApp Business al mismo tiempo, con los mismos documentos y reglas. Todo lo que escala llega a la misma bandeja."
    >
      <Block title="Instalar el chat en tu sitio" description="Elige tu plataforma (HTML, Next.js o servidor) y copia el código que te da el panel.">
        <div className="flex flex-col gap-4 py-1">
          <Steps
            items={[
              <>Elige la plataforma de tu sitio. Si no sabes cuál es, elige HTML: funciona en casi cualquier sitio.</>,
              <>
                Copia el código con el botón <strong>Copiar</strong> y pégalo antes de <Code>&lt;/body&gt;</Code> en todas las páginas donde quieras el chat.
              </>,
              <>
                Agrega la dirección de tu sitio en <strong>Dominios permitidos</strong> (abajo). Sin este paso, el chat no aparece.
              </>,
              <>
                <span className="text-muted-foreground">Opcional:</span> si tus clientes inician sesión en tu sitio, usa el segundo bloque de código
                para pasarle su sesión al chat. Así funcionan las acciones “con la sesión del usuario”.
              </>,
            ]}
          />
        </div>
      </Block>

      <Block title="Dominios permitidos" description="Los sitios desde los que tu chat puede funcionar. Es una protección: nadie puede poner tu chat en otro sitio.">
        <div className="flex flex-col gap-4 py-1">
          <DoDont
            good={[
              <Code key="a">https://www.cafelunar.com</Code>,
              <Code key="b">https://tienda.cafelunar.com</Code>,
              <span key="c">
                <Code>https://cafelunar.com</Code> <span className="text-muted-foreground">(si tu sitio abre con y sin www, agrega los dos)</span>
              </span>,
              <span key="d">
                <Code>http://localhost:3000</Code> <span className="text-muted-foreground">(solo para pruebas de tu equipo técnico)</span>
              </span>,
            ]}
            bad={[
              <span key="a">
                <Code>cafelunar.com</Code> <span className="text-muted-foreground">(falta https://)</span>
              </span>,
              <span key="b">
                <Code>https://www.cafelunar.com/contacto</Code> <span className="text-muted-foreground">(solo el dominio, sin páginas)</span>
              </span>,
              <span key="c">
                <Code>https://*.cafelunar.com</Code> <span className="text-muted-foreground">(escribe cada subdominio por separado)</span>
              </span>,
            ]}
          />
        </div>
      </Block>

      <Block title="Claves" description="Dos claves con usos muy distintos.">
        <FieldDoc name="Clave pública">
          Va dentro del código del chat, en tu sitio. Es normal que se vea: solo funciona desde tus dominios permitidos.
        </FieldDoc>
        <FieldDoc
          name="Clave secreta"
          tip="Si crees que alguien la vio, genera claves nuevas. Las anteriores dejan de funcionar al instante, así que actualiza tu sitio enseguida."
        >
          <strong>Solo para servidores</strong>, nunca en tu sitio web ni en un correo. Sirve para que tu propio sistema hable con Lobolune.
        </FieldDoc>
      </Block>

      <Block title="WhatsApp" description="Necesitas una cuenta de WhatsApp Business en Meta (developers.facebook.com). Los datos se copian de ahí.">
        <FieldDoc name="Phone number ID" example={<Code>106540352242922</Code>}>
          El identificador del número en Meta. Está en WhatsApp, <strong>Configuración de la API</strong>. No es tu número de teléfono.
        </FieldDoc>
        <FieldDoc name="Número (para mostrar)" example="+52 222 123 4567">
          Tu número tal como quieres verlo en el panel. Es solo informativo.
        </FieldDoc>
        <FieldDoc name="Token de acceso" tip="El token temporal que da Meta al principio caduca en 24 horas y el asistente dejaría de responder. Usa uno permanente.">
          La llave para que Luna pueda enviar mensajes. Usa un <strong>token permanente</strong> de un usuario del sistema de Meta.
        </FieldDoc>
        <FieldDoc name="Secreto de la app">
          Está en Meta, en <strong>Configuración de la app, Básica</strong>. Sirve para comprobar que los mensajes vienen de verdad de WhatsApp.
        </FieldDoc>
        <div className="flex flex-col gap-3 py-4 last:pb-0">
          <p className="text-sm font-medium">Después de guardar, el panel te muestra cómo terminar en Meta:</p>
          <Steps
            items={[
              <>Pega la URL de devolución de llamada que te da el panel en la configuración del webhook de WhatsApp.</>,
              <>Pega el token de verificación que también te da el panel.</>,
              <>
                Verifica y guarda. Luego suscríbete al campo <Code>messages</Code>.
              </>,
              <>Escribe a tu número desde tu WhatsApp para probar. ¡Luna debería contestarte!</>,
            ]}
          />
        </div>
      </Block>
    </GuideSection>
  )
}

function Team() {
  const rows: [string, boolean, boolean][] = [
    ['Ver y responder conversaciones', true, true],
    ['Consultar y reabrir el historial', true, true],
    ['Eliminar conversaciones del historial', false, true],
    ['Cargar documentos y escribir reglas', false, true],
    ['Configurar acciones, apariencia y canales', false, true],
    ['Invitar y quitar personas del equipo', false, true],
  ]
  return (
    <GuideSection
      id="equipo"
      kicker="Configuración"
      title="Equipo: quién atiende"
      lead="Las personas de tu empresa que entran a este panel. Entran con un enlace que les llega por correo: nadie tiene que recordar contraseñas."
    >
      <div className="overflow-hidden rounded-xl border bg-card shadow-xs">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2.5 font-medium">Qué puede hacer</th>
              <th className="w-28 px-4 py-2.5 text-center font-medium">Agente</th>
              <th className="w-28 px-4 py-2.5 text-center font-medium">Administrador</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map(([label, agent, admin]) => (
              <tr key={label}>
                <td className="px-4 py-2.5">{label}</td>
                {[agent, admin].map((yes, i) => (
                  <td key={i} className="px-4 py-2.5 text-center">
                    {yes ? (
                      <CheckIcon className="mx-auto size-4 text-emerald-600" aria-label="Sí" />
                    ) : (
                      <span className="text-muted-foreground/50" aria-label="No">
                        —
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Block title="Invitar" description="Llena los datos y la persona recibe un correo con su enlace para entrar.">
        <FieldDoc name="Correo" example="marta@cafelunar.com">
          El correo de trabajo de la persona. Ahí le llegan el enlace para entrar y los avisos.
        </FieldDoc>
        <FieldDoc name="Nombre" optional example="Marta">
          Aparece junto a sus respuestas en el panel y, en el chat del sitio, el cliente lo ve como “Marta, equipo de soporte”.
        </FieldDoc>
        <FieldDoc name="Rol" example="Agente" tip="Da el rol de Administrador solo a quien de verdad vaya a configurar el asistente.">
          <strong>Agente</strong> para quien atiende clientes. <strong>Administrador</strong> para quien además configura.
        </FieldDoc>
      </Block>

      <Tip>
        En la lista del equipo puedes cambiar el rol de cada persona y decidir si recibe los avisos por correo cuando una conversación pasa a una
        persona.
      </Tip>
    </GuideSection>
  )
}

function Faq() {
  const items: [string, ReactNode][] = [
    [
      'Luna dijo que no sabía algo que sí está en un documento. ¿Por qué?',
      'Revisa que el documento tenga texto (no una imagen escaneada) y que el tema esté explicado con las palabras que usan tus clientes. Puedes abrir el documento en Conocimiento para ver sus fragmentos. Si el tema es muy amplio, sube un poco los “Fragmentos por respuesta”.',
    ],
    [
      'El chat no aparece en mi sitio.',
      'Casi siempre es porque falta el dominio en Canales, Dominios permitidos. Revisa que esté exactamente como aparece en la barra del navegador, con https:// y sin páginas al final. También revisa que el asistente no esté en pausa.',
    ],
    [
      '¿Cómo pruebo un cambio sin que lo vean mis clientes?',
      'Con el botón “Probar el asistente”. Usa la configuración actual, incluidos los cambios que ya guardaste.',
    ],
    [
      '¿Qué pasa si pongo el asistente en pausa?',
      'Deja de responder en todos sus canales (sitio y WhatsApp) hasta que lo actives de nuevo. Útil si detectas un error y quieres corregirlo con calma.',
    ],
    [
      'Hice cambios y no se aplican.',
      'Los cambios de Comportamiento, Acciones, Apariencia y dominios se aplican al presionar “Guardar” en la barra que aparece abajo. Si sales sin guardar, se pierden.',
    ],
    [
      '¿Luna puede inventar respuestas?',
      'Está instruida para responder solo con tu Conocimiento y tus acciones. Si no encuentra la respuesta, lo dice y, si hace falta, pasa la conversación a tu equipo. Reglas claras y documentos al día lo hacen aún más preciso.',
    ],
  ]
  return (
    <GuideSection id="preguntas" kicker="Ayuda" title="Preguntas frecuentes" lead="Las dudas que más nos llegan.">
      <div className="flex flex-col divide-y rounded-xl border bg-card shadow-xs">
        {items.map(([q, a]) => (
          <details key={q} className="group px-5 py-4 [&_summary::-webkit-details-marker]:hidden">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-medium">
              {q}
              <span className="text-lg leading-none text-muted-foreground transition-transform group-open:rotate-45">+</span>
            </summary>
            <p className="mt-2.5 max-w-prose text-sm leading-relaxed text-muted-foreground">{a}</p>
          </details>
        ))}
      </div>
      <div className="flex flex-col items-center gap-3 rounded-xl border bg-card p-8 text-center shadow-xs">
        <Moon fraction={1} size={44} />
        <p className="font-semibold">¿Te quedó alguna duda?</p>
        <p className="max-w-sm text-sm text-muted-foreground">Escríbenos y con gusto te ayudamos a dejar tu asistente listo.</p>
      </div>
    </GuideSection>
  )
}
