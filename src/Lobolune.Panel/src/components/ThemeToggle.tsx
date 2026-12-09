import { MoonIcon, SunIcon } from 'lucide-react'
import { useTheme } from 'next-themes'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'

/** Switch claro/oscuro. La preferencia la guarda next-themes en localStorage. */
export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme()
  const dark = resolvedTheme === 'dark'

  return (
    <label className={cn('flex items-center gap-1.5 text-muted-foreground', className)}>
      <SunIcon aria-hidden className={cn('size-3.5 transition-colors', !dark && 'text-foreground')} />
      <Switch
        checked={dark}
        onCheckedChange={(on) => setTheme(on ? 'dark' : 'light')}
        aria-label="Tema oscuro"
      />
      <MoonIcon aria-hidden className={cn('size-3.5 transition-colors', dark && 'text-foreground')} />
    </label>
  )
}
