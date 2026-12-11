/**
 * Fortaleza aproximada de una contraseña, solo para orientar a la persona mientras escribe.
 * La regla de verdad (10–128 caracteres, distinta del correo) la aplica el servidor.
 *
 * Lo que más pesa es la longitud: una frase de varias palabras gana a una palabra corta con símbolos.
 */

export type StrengthScore = 0 | 1 | 2 | 3 | 4

export interface PasswordStrength {
  score: StrengthScore
  /** Fase de la luna (0 = nueva, 1 = llena) para dibujar el indicador. */
  moon: number
  label: string
  /** Un solo consejo, el más útil para subir de nivel. null si ya es excelente. */
  tip: string | null
}

export const MIN_PASSWORD_LENGTH = 10

const LEVELS: { label: string; moon: number }[] = [
  { label: 'Luna nueva · muy débil', moon: 0.06 },
  { label: 'Creciente · débil', moon: 0.25 },
  { label: 'Cuarto creciente · aceptable', moon: 0.5 },
  { label: 'Gibosa · fuerte', moon: 0.78 },
  { label: 'Luna llena · excelente', moon: 1 },
]

const COMMON = [
  'password', 'contrasena', 'contraseña', 'qwerty', 'asdf', 'zxcv', 'letmein', 'admin', 'welcome', 'bienvenido',
  'iloveyou', 'teamo', 'lobolune', 'monkey', 'dragon', 'abc123', '123456', '111111', '000000', 'secreto', 'clave',
]

const SEQUENCES = ['0123456789', 'abcdefghijklmnopqrstuvwxyz', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm']

function hasSequence(value: string, length = 4): boolean {
  const v = value.toLowerCase()
  for (const seq of SEQUENCES) {
    const both = [seq, [...seq].reverse().join('')]
    for (const s of both) {
      for (let i = 0; i + length <= s.length; i++) {
        if (v.includes(s.slice(i, i + length))) return true
      }
    }
  }
  return false
}

function characterClasses(value: string): number {
  return [/[a-zñáéíóúü]/, /[A-ZÑÁÉÍÓÚÜ]/, /\d/, /\s/, /[^\p{L}\d\s]/u].filter((re) => re.test(value)).length
}

export function measurePassword(password: string, email?: string | null): PasswordStrength {
  const length = [...password].length
  const lower = password.toLowerCase()
  const localPart = email?.split('@')[0]?.toLowerCase() ?? ''
  let tip: string | null = null
  const suggest = (t: string) => {
    tip ??= t
  }

  // Base por longitud.
  let score = length < MIN_PASSWORD_LENGTH ? 0 : length < 12 ? 1 : length < 16 ? 2 : length < 20 ? 3 : 4
  if (length < MIN_PASSWORD_LENGTH) suggest(`Faltan ${MIN_PASSWORD_LENGTH - length} caracteres para el mínimo.`)

  // Variedad: ayuda un poco, nunca reemplaza a la longitud.
  if (length >= MIN_PASSWORD_LENGTH && characterClasses(password) >= 3) score += 1

  // Penalizaciones por patrones fáciles de adivinar.
  if (email && lower === email.toLowerCase()) {
    score = 0
    suggest('No uses tu correo como contraseña.')
  } else if (localPart.length >= 4 && lower.includes(localPart)) {
    score -= 1
    suggest('Evita incluir tu correo o tu nombre.')
  }
  if (COMMON.some((w) => lower.includes(w))) {
    score -= 2
    suggest('Incluye una contraseña muy común; cámbiala por palabras tuyas.')
  }
  if (hasSequence(password)) {
    score -= 1
    suggest('Evita secuencias como 1234, abcd o qwerty.')
  }
  if (length > 0 && new Set(lower).size <= Math.max(2, length / 4)) {
    score -= 2
    suggest('Tiene muchos caracteres repetidos.')
  }

  const final = Math.max(0, Math.min(4, score)) as StrengthScore
  if (final < 4) suggest(length < 16 ? 'Agrega una o dos palabras más: la longitud es lo que más cuenta.' : 'Mezcla mayúsculas, números o un espacio.')

  return { score: final, moon: LEVELS[final].moon, label: LEVELS[final].label, tip: final === 4 ? null : tip }
}

// Palabras cortas, sin acentos, fáciles de escribir en cualquier teclado.
const WORDS = (
  'agua aire alba ancla arena arco arroz avena bahia balsa barco baul bosque brisa brujula cabra cafe calma campo canoa ' +
  'cardo carta casa cebra cedro cerro cielo cinta cisne clavo cobre cofre colina coral corcho cuerda delta duna eco ' +
  'enebro faro fiesta flauta flor foca fresa fruta fuego gato globo gota grano grillo guitarra haba hielo hierba higo ' +
  'hoja huerto isla jardin jazmin jirafa junco koala lago lana lapiz laurel leche lento libro lima limon lince lirio ' +
  'llama lluvia lobo loro luna madera mango manta mapa mar marea melon menta mesa miel mirlo molino monte mora musgo ' +
  'nube nuez ola olivo onda oro oso otono palma panda pardo pato pera perla piano pino pluma polen pozo prado puente ' +
  'puma queso rama rana rayo red remo rio roble roca rocio rosa rueda sabana sal salvia sapo selva sendero sol ' +
  'tallo tambor teja tigre tinta tomate torre trigo trueno tulipan uva valle vela verano viento vino violeta volcan zorro'
).split(' ')

function randomIndex(max: number): number {
  // Rechazo para evitar sesgo de módulo.
  const limit = Math.floor(0x1_0000_0000 / max) * max
  const buf = new Uint32Array(1)
  do crypto.getRandomValues(buf)
  while (buf[0] >= limit)
  return buf[0] % max
}

/** Frase de contraseña aleatoria: cuatro palabras y un número, p. ej. "Marea-cedro-faro-luna-47". */
export function suggestPassphrase(): string {
  const words = Array.from({ length: 4 }, () => WORDS[randomIndex(WORDS.length)])
  words[0] = words[0][0].toUpperCase() + words[0].slice(1)
  return `${words.join('-')}-${10 + randomIndex(90)}`
}
