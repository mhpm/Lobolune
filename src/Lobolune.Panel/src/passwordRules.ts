/** Ayuda en el cliente; la regla de verdad la aplica el servidor. */
export function passwordProblem(password: string, confirm: string, email?: string | null): string | null {
  if (password.length < 10) return 'Usa al menos 10 caracteres.'
  if (password.length > 128) return 'Usa 128 caracteres como máximo.'
  if (email && password.toLowerCase() === email.toLowerCase()) return 'La contraseña no puede ser tu correo.'
  if (password !== confirm) return 'Las dos contraseñas no coinciden.'
  return null
}
