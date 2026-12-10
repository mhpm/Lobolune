import {
  ArchiveIcon,
  BookOpenIcon,
  CircleHelpIcon,
  LogInIcon,
  MessagesSquareIcon,
  PaletteIcon,
  PlugIcon,
  SlidersHorizontalIcon,
  SparklesIcon,
  UsersIcon,
  ZapIcon,
} from 'lucide-react'

/** Secciones de la guía. Sus id coinciden con los de las pestañas, para enlazar #/guia/<pestaña>. */
export const GUIDE_SECTIONS = [
  { id: 'inicio', label: 'Cómo funciona', icon: SparklesIcon, group: 'Empieza aquí' },
  { id: 'acceso', label: 'Cómo entrar', icon: LogInIcon, group: 'Empieza aquí' },
  { id: 'conversaciones', label: 'Conversaciones', icon: MessagesSquareIcon, group: 'Atención' },
  { id: 'historial', label: 'Historial', icon: ArchiveIcon, group: 'Atención' },
  { id: 'conocimiento', label: 'Conocimiento', icon: BookOpenIcon, group: 'Configuración' },
  { id: 'comportamiento', label: 'Comportamiento', icon: SlidersHorizontalIcon, group: 'Configuración' },
  { id: 'acciones', label: 'Acciones', icon: ZapIcon, group: 'Configuración' },
  { id: 'apariencia', label: 'Apariencia', icon: PaletteIcon, group: 'Configuración' },
  { id: 'integracion', label: 'Canales', icon: PlugIcon, group: 'Configuración' },
  { id: 'equipo', label: 'Equipo', icon: UsersIcon, group: 'Configuración' },
  { id: 'preguntas', label: 'Preguntas frecuentes', icon: CircleHelpIcon, group: 'Ayuda' },
] as const

export type GuideSectionId = (typeof GUIDE_SECTIONS)[number]['id']

export function isGuideSection(value: string | undefined): value is GuideSectionId {
  return GUIDE_SECTIONS.some((s) => s.id === value)
}
