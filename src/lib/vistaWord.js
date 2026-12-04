import mammoth from 'mammoth'

export function esDocx(nombre = '', tipo = '') {
  return /\.docx$/i.test(nombre) || /wordprocessingml/i.test(tipo)
}

export function esDocAntiguo(nombre = '', tipo = '') {
  const wordViejo = /\.doc$/i.test(nombre) && !/\.docx$/i.test(nombre)
  return wordViejo || tipo === 'application/msword'
}

export async function htmlDeDocx(blob) {
  const arrayBuffer = await blob.arrayBuffer()
  const resultado = await mammoth.convertToHtml({ arrayBuffer })
  return resultado.value || ''
}
