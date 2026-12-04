// Avisos internos de audiencia: crear, editar, cancelar y recordatorios.
export const CORREOS_AVISO_AUDIENCIA = ['RUBYRAMOSABOGADA@GMAIL.COM']

// El cliente recibe su propia copia en el correo registrado en su ficha.
export const ENVIAR_AVISO_AUDIENCIA_AL_CLIENTE = true

export function correoValido(correo: string | null | undefined): string | null {
  const limpio = (correo || '').trim()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(limpio)) return null
  return limpio
}

/** Agrega un correo si es válido y todavía no está en la lista. */
export function agregarCorreo(lista: string[], correo: string | null | undefined) {
  const limpio = correoValido(correo)
  if (!limpio) return
  if (lista.some((item) => item.toLowerCase() === limpio.toLowerCase())) return
  lista.push(limpio)
}

/** Correo del cliente solo si el aviso al cliente está activado y el dato es válido. */
export function correoRegistradoDelCliente(correo: string | null | undefined): string | null {
  if (!ENVIAR_AVISO_AUDIENCIA_AL_CLIENTE) return null
  return correoValido(correo)
}
