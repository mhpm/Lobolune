import type { ReactNode } from 'react'
import { Logo } from '@/components/Moon'
import { ThemeToggle } from '@/components/ThemeToggle'

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-svh flex-col items-center justify-center bg-background px-4 py-12">
      <ThemeToggle className="absolute top-4 right-4" />
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center justify-center gap-2.5">
          <Logo size={32} />
          <span className="text-lg font-semibold tracking-tight">Lobolune</span>
        </div>
        <div className="rounded-2xl border bg-card p-6 shadow-sm sm:p-8">{children}</div>
      </div>
    </div>
  )
}
