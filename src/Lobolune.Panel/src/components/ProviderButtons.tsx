import { Button } from '@/components/ui/button'
import { setAdminKey, type ExternalProvider } from '@/api'
import { PROVIDER_NAMES } from '@/authErrors'

function ProviderMark({ provider }: { provider: ExternalProvider }) {
  if (provider === 'google') {
    return (
      <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
        <path fill="#4285F4" d="M22.5 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h5.9a5.04 5.04 0 0 1-2.19 3.31v2.75h3.54c2.07-1.91 3.25-4.72 3.25-8.3Z" />
        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.54-2.75c-.98.66-2.24 1.05-3.74 1.05-2.87 0-5.3-1.94-6.17-4.55H2.17v2.84A11 11 0 0 0 12 23Z" />
        <path fill="#FBBC05" d="M5.83 14.09a6.6 6.6 0 0 1 0-4.18V7.07H2.17a11 11 0 0 0 0 9.86l3.66-2.84Z" />
        <path fill="#EA4335" d="M12 5.36c1.62 0 3.07.56 4.21 1.65l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.17 7.07l3.66 2.84C6.7 7.3 9.13 5.36 12 5.36Z" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
      <path fill="#F25022" d="M2 2h9.5v9.5H2z" />
      <path fill="#7FBA00" d="M12.5 2H22v9.5h-9.5z" />
      <path fill="#00A4EF" d="M2 12.5h9.5V22H2z" />
      <path fill="#FFB900" d="M12.5 12.5H22V22h-9.5z" />
    </svg>
  )
}

/** Botones de proveedor. Son navegaciones completas (no fetch): el proveedor redirige de vuelta al panel. */
export function ProviderButtons({
  providers,
  action,
  label,
}: {
  providers: { google: boolean; microsoft: boolean }
  action: 'login' | 'link'
  label: (name: string) => string
}) {
  const enabled = (Object.keys(PROVIDER_NAMES) as ExternalProvider[]).filter((p) => providers[p])
  if (enabled.length === 0) return null
  return (
    <div className="flex flex-col gap-2">
      {enabled.map((p) => (
        <Button
          key={p}
          type="button"
          variant="outline"
          size="lg"
          className="w-full"
          onClick={() => {
            // Al entrar con un proveedor la sesión sustituye a la clave de administración, como con correo.
            if (action === 'login') setAdminKey(null)
            window.location.href = `/auth/external/${p}/${action}`
          }}
        >
          <ProviderMark provider={p} />
          {label(PROVIDER_NAMES[p])}
        </Button>
      ))}
    </div>
  )
}
