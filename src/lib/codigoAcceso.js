// Cuentas sin correo: quien se registra por QR solo escribe su nombre y recibe
// un código de acceso (p. ej. "K7M4-Q2XP-9TRA"). Por dentro, Supabase Auth
// necesita un correo y una contraseña, así que se derivan del código:
//   - correo:     alumno-<4 primeros caracteres>@sin-correo.invalid (ficticio, nunca recibe nada)
//   - contraseña: el código entero, sin guiones
// Debe coincidir con supabase/functions/registro/index.ts.

export const DOMINIO_SIN_CORREO = 'sin-correo.invalid'
export const LARGO_CODIGO = 12

// Mayúsculas, sin espacios ni guiones. Admite que lo escriban en minúsculas o con espacios.
export function normalizarCodigo(texto) {
  return texto.toUpperCase().replace(/[^0-9A-Z]/g, '')
}

export function formatearCodigo(codigo) {
  return normalizarCodigo(codigo).match(/.{1,4}/g)?.join('-') ?? ''
}

// null si el código no tiene la forma correcta.
export function credencialesDeCodigo(texto) {
  const codigo = normalizarCodigo(texto)
  if (codigo.length !== LARGO_CODIGO) return null
  return { email: `alumno-${codigo.slice(0, 4).toLowerCase()}@${DOMINIO_SIN_CORREO}`, password: codigo }
}

export const esCuentaSinCorreo = (email) => !!email?.endsWith(`@${DOMINIO_SIN_CORREO}`)
