export function formatearCOP(valor) {
  const n = Number(valor)
  if (!Number.isFinite(n)) return '$ 0'
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(n)
}

export function parseMonto(texto) {
  if (texto == null || texto === '') return NaN
  let s = String(texto).trim().replace(/\$/g, '').replace(/\s/g, '')
  if (!s) return NaN

  const ultimaComa = s.lastIndexOf(',')
  const ultimoPunto = s.lastIndexOf('.')
  if (ultimaComa !== -1 && ultimoPunto !== -1) {
    s = ultimaComa > ultimoPunto
      ? s.replace(/\./g, '').replace(',', '.')
      : s.replace(/,/g, '')
  } else if (ultimaComa !== -1) {
    const partes = s.split(',')
    const sonMiles = partes.slice(1).every((p) => p.length === 3)
    s = sonMiles ? partes.join('') : s.replace(',', '.')
  } else if (ultimoPunto !== -1) {
    const partes = s.split('.')
    const sonMiles = partes.slice(1).every((p) => p.length === 3)
    if (sonMiles) s = partes.join('')
  }

  const n = Number(s)
  return n
}
