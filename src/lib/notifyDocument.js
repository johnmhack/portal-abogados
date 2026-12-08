import { supabase } from '../supabase'

async function extraerDetalle(data, error) {
  if (data?.error) return data.error
  const ctx = error?.context
  if (!ctx) return error?.message || 'No se pudo enviar el correo'
  try {
    if (typeof ctx.json === 'function') {
      const parsed = ctx.clone ? await ctx.clone().json() : await ctx.json()
      if (parsed?.error) return parsed.error
      if (typeof parsed === 'string') return parsed
      if (parsed) return JSON.stringify(parsed)
    } else if (typeof ctx.text === 'function') {
      const text = await ctx.text()
      if (text) return text
    }
  } catch {
    /* ignore */
  }
  return error?.message || 'No se pudo enviar el correo'
}

async function invocarNotificacion(body) {
  const { data, error } = await supabase.functions.invoke('notify-document', {
    body,
  })

  if (data?.success) return data

  const detalle = await extraerDetalle(data, error)
  if (/Failed to send a request/i.test(detalle) || error?.name === 'FunctionsFetchError') {
    throw new Error(
      'No se pudo contactar la función notify-document. Despliégala en Supabase y vuelve a intentar. Detalle: ' +
        detalle
    )
  }
  throw new Error(detalle)
}

export async function notificarDocumentoCliente(docOrId) {
  const body = typeof docOrId === 'object' && docOrId
    ? {
        document_id: docOrId.id,
        case_id: docOrId.case_id,
        nombre: docOrId.nombre,
        url: docOrId.url,
      }
    : { document_id: docOrId }

  return invocarNotificacion(body)
}

export async function notificarActuacionCliente({
  caseId,
  stageId,
  documentIds = [],
  nota = null,
  tareas = [],
  destinatario = 'cliente',
}) {
  return invocarNotificacion({
    case_id: caseId,
    stage_id: stageId,
    document_ids: documentIds,
    nota: nota || undefined,
    tareas,
    destinatario,
  })
}

export async function notificarAudienciaCorreo({ audienciaId, cancelar = false, esEdicion = false }) {
  return invocarNotificacion({
    audiencia_id: audienciaId,
    cancelar,
    es_edicion: esEdicion,
  })
}

export async function notificarTerminoRegistrado({
  caseId,
  titulo,
  fecha,
  clase = 'Tarea',
  registroId,
  tabla,
}) {
  if (!caseId || !fecha || !registroId || !tabla) return null
  return invocarNotificacion({
    aviso_termino: true,
    case_id: caseId,
    registro_id: registroId,
    tabla,
    titulo,
    fecha: String(fecha).slice(0, 10),
    clase,
  })
}

export async function notificarInformeCliente({
  caseId,
  pdfBase64,
  nombre,
  destinatario = 'cliente',
  stageId = null,
  documentIds = [],
}) {
  return invocarNotificacion({
    case_id: caseId,
    informe_pdf: pdfBase64,
    informe_nombre: nombre,
    destinatario,
    stage_id: stageId || undefined,
    document_ids: documentIds,
  })
}
