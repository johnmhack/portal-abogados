// Avisos internos de audiencia: crear, editar, cancelar y recordatorios.
export const CORREOS_AVISO_AUDIENCIA = ['RUBYRAMOSABOGADA@GMAIL.COM']

// El cliente recibe su propia copia en el correo registrado en su ficha.
export const ENVIAR_AVISO_AUDIENCIA_AL_CLIENTE = true

/** Correo del cliente solo si el aviso al cliente está activado y el dato es válido. */
export function correoRegistradoDelCliente(correo: string | null | undefined): string | null {
  if (!ENVIAR_AVISO_AUDIENCIA_AL_CLIENTE) return null
  const limpio = (correo || '').trim()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(limpio)) return null
  return limpio
}
