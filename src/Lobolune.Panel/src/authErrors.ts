import type { ExternalProvider } from '@/api'

export const PROVIDER_NAMES: Record<ExternalProvider, string> = { google: 'Google', microsoft: 'Microsoft' }

/** Textos para los códigos de error que vuelven de Google o Microsoft (#/?error=<código>). */
export function authErrorMessage(code: string): string {
  switch (code) {
    case 'sin-acceso':
      return 'Ese correo no tiene acceso a Lobolune. Pide a un administrador de tu empresa que te invite.'
    case 'correo-no-verificado':
      return 'Tu proveedor no confirmó que ese correo sea tuyo. Entra con tu contraseña o con un enlace por correo y vincula la cuenta desde Mi cuenta.'
    case 'ya-vinculada':
      return 'Esa cuenta ya está vinculada a otro usuario de Lobolune.'
    case 'proveedor-ya-vinculado':
      return 'Ya tienes otra cuenta de ese proveedor vinculada. Desvincúlala primero desde Mi cuenta.'
    case 'cancelado':
      return 'No se completó el inicio de sesión con el proveedor.'
    default:
      return 'No se pudo iniciar sesión. Intenta de nuevo.'
  }
}

/** Lee ?error=<código> del hash (#/ruta?error=x). */
export function readHashError(): string | null {
  const hash = window.location.hash
  const i = hash.indexOf('?')
  return i < 0 ? null : new URLSearchParams(hash.slice(i + 1)).get('error')
}

/** Quita ?error= de la barra de direcciones para que recargar no repita el aviso. */
export function clearHashError() {
  const hash = window.location.hash
  const i = hash.indexOf('?')
  if (i < 0) return
  const params = new URLSearchParams(hash.slice(i + 1))
  params.delete('error')
  const rest = params.toString()
  history.replaceState(null, '', `${window.location.pathname}${window.location.search}${hash.slice(0, i)}${rest ? `?${rest}` : ''}`)
}
