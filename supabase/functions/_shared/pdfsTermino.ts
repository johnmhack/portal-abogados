import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const MAX_ATTACH_BYTES = 8 * 1024 * 1024
const MAX_TOTAL_ATTACH_BYTES = 12 * 1024 * 1024

export function esPdfTermino(nombre: string | null, tipo: string | null) {
  const n = (nombre || '').toLowerCase()
  const t = (tipo || '').toLowerCase()
  return t.includes('pdf') || n.endsWith('.pdf')
}

export function nombreAdjuntoPdf(nombre: string) {
  const limpio = (nombre || 'termino.pdf')
    .replace(/[\\/:*?"<>|\r\n]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120)
  if (!limpio) return 'termino.pdf'
  return /\.pdf$/i.test(limpio) ? limpio : `${limpio}.pdf`
}

function bytesToBase64(bytes: Uint8Array) {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

export async function adjuntarPdfsTermino(
  admin: ReturnType<typeof createClient>,
  tabla: string,
  registroId: string,
) {
  const adjuntos: { filename: string; content: string; content_type: string }[] = []
  const omitidos: string[] = []
  if (!registroId || (tabla !== 'tasks' && tabla !== 'case_stages')) {
    return { adjuntos, omitidos, encontrados: 0 }
  }

  let data: { nombre: string | null; tipo_documento: string | null; url: string | null }[] | null = null
  let ultimoError = ''
  for (let intento = 0; intento < 4; intento++) {
    const consulta = admin.from('documents').select('nombre, tipo_documento, url')
    const filtrada = tabla === 'tasks'
      ? consulta.eq('task_id', registroId)
      : consulta.eq('stage_id', registroId).is('task_id', null)
    const res = await filtrada
    if (res.error) ultimoError = res.error.message
    data = res.data || []
    const hayPdf = (data || []).some((doc) => esPdfTermino(doc.nombre, doc.tipo_documento))
    if (hayPdf || intento === 3) break
    await new Promise((resolver) => setTimeout(resolver, 700))
  }
  if (!data?.length) {
    return { adjuntos, omitidos, encontrados: 0, error: ultimoError }
  }

  let total = 0
  for (const doc of data) {
    const nombre = typeof doc.nombre === 'string' && doc.nombre.trim() ? doc.nombre.trim() : 'termino.pdf'
    const tipo = typeof doc.tipo_documento === 'string' ? doc.tipo_documento : null
    const url = typeof doc.url === 'string' ? doc.url : ''
    if (!url || !esPdfTermino(nombre, tipo)) continue

    let buffer = new Uint8Array()
    const down = await admin.storage.from('documentos').download(url)
    if (!down.error && down.data) {
      buffer = new Uint8Array(await down.data.arrayBuffer())
    } else {
      const firmado = await admin.storage.from('documentos').createSignedUrl(url, 120)
      if (firmado.data?.signedUrl) {
        const archivo = await fetch(firmado.data.signedUrl)
        if (archivo.ok) buffer = new Uint8Array(await archivo.arrayBuffer())
      }
      if (!buffer.length) continue
    }
    if (!buffer.length || buffer.length > MAX_ATTACH_BYTES || total + buffer.length > MAX_TOTAL_ATTACH_BYTES) {
      omitidos.push(nombre)
      continue
    }
    total += buffer.length
    adjuntos.push({
      filename: nombreAdjuntoPdf(nombre),
      content: bytesToBase64(buffer),
      content_type: 'application/pdf',
    })
  }

  return { adjuntos, omitidos, encontrados: data.length }
}

export function textoAdjuntosTermino(cantidad: number, omitidos: string[]) {
  const partes: string[] = []
  if (cantidad === 1) partes.push('Se adjunta el PDF del término.')
  else if (cantidad > 1) partes.push(`Se adjuntan ${cantidad} PDF del término.`)
  if (omitidos.length) partes.push(`No se adjuntó por tamaño: ${omitidos.join(', ')}.`)
  return partes.join(' ')
}
