import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { LOGO_SAR_PNG_BASE64 } from './logoSar.ts'
import { CORREOS_AVISO_AUDIENCIA, agregarCorreo, correoRegistradoDelCliente } from '../_shared/correosAviso.ts'
import { adjuntarPdfsTermino, textoAdjuntosTermino } from '../_shared/pdfsTermino.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-supabase-api-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const STAFF_ROLES = ['admin', 'superadmin', 'abogado', 'socio', 'asistente', 'contador']
const MAX_ATTACH_BYTES = 8 * 1024 * 1024
const MAX_TOTAL_ATTACH_BYTES = 12 * 1024 * 1024

async function avisarClienteEnCampana(
  admin: ReturnType<typeof createClient>,
  clientId: string | null | undefined,
  caseId: string,
  titulo: string,
  mensaje: string,
  tipo: 'audiencia' | 'termino',
) {
  if (!clientId || !caseId) return
  const { data: cuentas } = await admin
    .from('users')
    .select('id')
    .eq('rol', 'cliente')
    .eq('client_id', clientId)
  const ids = (cuentas || []).map((u: { id: string }) => u.id).filter(Boolean)
  if (!ids.length) return
  await admin.from('notifications').insert(ids.map((user_id: string) => ({
    user_id,
    titulo,
    mensaje,
    tipo,
    link_tipo: 'caso',
    link_id: caseId,
    leida: false,
  })))
}

function escapeHtml(value: string) {
  return (value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function bytesToBase64(bytes: Uint8Array) {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

function logoPngBase64() {
  return LOGO_SAR_PNG_BASE64 || null
}

function fechaDdMmYyyy(iso?: string | null) {
  const d = iso ? new Date(iso) : new Date()
  if (Number.isNaN(d.getTime())) return fechaDdMmYyyy(null)
  return new Intl.DateTimeFormat('es-CO', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'America/Bogota',
  }).format(d)
}

function filaDetalle(etiqueta: string, valor: string, ultima = false) {
  const borde = ultima ? 'none' : '1px solid #eadcc0'
  return `<tr>
    <td style="padding:12px 16px 12px 0;width:180px;vertical-align:middle;border-bottom:${borde};font-size:11px;letter-spacing:0.06em;text-transform:uppercase;font-weight:700;color:#1a1a2e;white-space:nowrap;">${etiqueta}</td>
    <td style="padding:12px 0;vertical-align:middle;border-bottom:${borde};font-size:14px;color:#2d3436;">${valor}</td>
  </tr>`
}

async function tamanoArchivo(
  admin: ReturnType<typeof createClient>,
  path: string,
): Promise<number | null> {
  const slash = path.lastIndexOf('/')
  const folder = slash === -1 ? '' : path.slice(0, slash)
  const name = slash === -1 ? path : path.slice(slash + 1)
  const { data: listed } = await admin.storage
    .from('documentos')
    .list(folder, { search: name, limit: 100 })
  const meta = listed?.find((f) => f.name === name) as
    | { metadata?: { size?: number }; meta?: { size?: number } }
    | undefined
  const fromMeta = meta?.metadata?.size ?? meta?.meta?.size
  if (typeof fromMeta === 'number' && fromMeta > 0) return fromMeta

  const { data: signed } = await admin.storage
    .from('documentos')
    .createSignedUrl(path, 60)
  if (!signed?.signedUrl) return null
  try {
    const head = await fetch(signed.signedUrl, { method: 'HEAD' })
    const len = head.headers.get('content-length')
    if (len) return Number(len)
  } catch {
    /* ignore */
  }
  return null
}

function listaHtml(items: string[]) {
  return items.map((item) => escapeHtml(item)).join('<br/>')
}

function documentoHtml(opts: {
  nombreCliente: string
  tituloCaso: string
  radicado: string | null
  nombreEtapa: string | null
  archivos: string[]
  nota: string | null
  tareas: string[]
  fechaRegistro: string
  conAdjunto: boolean
  omitidos: string[]
  logoSrc: string
  paraAbogado?: boolean
  nombreClienteCaso?: string
}) {
  const nombre = escapeHtml(opts.nombreCliente)
  const proceso = escapeHtml(
    opts.radicado ? `${opts.tituloCaso} / ${opts.radicado}` : opts.tituloCaso,
  )
  const etapa = escapeHtml(opts.nombreEtapa || 'En trámite')
  const fecha = escapeHtml(opts.fechaRegistro)
  const archivos = opts.archivos.length ? listaHtml(opts.archivos) : '—'
  const actuacion = opts.tareas.length
    ? listaHtml(opts.tareas)
    : (opts.archivos.length
      ? archivos
      : (opts.nota ? 'Nota de la etapa' : 'Actuación'))
  const filas = [
    filaDetalle('Proceso', proceso),
  ]
  if (opts.paraAbogado && opts.nombreClienteCaso) {
    filas.push(filaDetalle('Cliente', escapeHtml(opts.nombreClienteCaso)))
  }
  filas.push(
    filaDetalle('Actuación registrada', actuacion),
    filaDetalle('Etapa procesal', etapa),
  )
  if (opts.archivos.length) {
    filas.push(filaDetalle('Documento adjunto', archivos))
  }
  if (opts.nota) {
    filas.push(filaDetalle('Notas', escapeHtml(opts.nota).replace(/\n/g, '<br/>')))
  }
  filas.push(filaDetalle('Fecha de registro', fecha, true))

  const intro = opts.paraAbogado
    ? `Le compartimos una actuación registrada en el proceso${opts.nombreClienteCaso ? ` de ${escapeHtml(opts.nombreClienteCaso)}` : ''}. A continuación, los detalles:`
    : 'Le informamos que se ha registrado una nueva actuación en el seguimiento de su proceso. A continuación, encontrará los detalles de la actuación:'
  const cierre = opts.paraAbogado
    ? 'Este aviso es para el abogado asignado al proceso.'
    : 'Continuaremos realizando el seguimiento jurídico de su proceso y le mantendremos informado(a) sobre las actuaciones relevantes.'

  let adjuntoTxt = 'No hay documentos adjuntos en este envío.'
  if (opts.conAdjunto && opts.omitidos.length) {
    adjuntoTxt = `Se adjuntan los documentos que caben en el correo. No se adjuntaron por tamaño: ${escapeHtml(opts.omitidos.join(', '))}.`
  } else if (opts.conAdjunto) {
    adjuntoTxt = opts.archivos.length > 1
      ? 'Se adjuntan los documentos correspondientes para su conocimiento y consulta.'
      : 'Se adjunta el documento correspondiente para su conocimiento y consulta.'
  } else if (opts.archivos.length) {
    adjuntoTxt = 'Los archivos son demasiado grandes para adjuntarlos. Ingrese al portal o comuníquese con el despacho para recibirlos.'
  }

  return `<!DOCTYPE html>
<html lang="es">
<body style="margin:0;padding:0;background:#eef0f4;font-family:Georgia,Times,'Times New Roman',serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#eef0f4;padding:28px 12px;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:14px;overflow:hidden;max-width:600px;border:1px solid #e6e8ee;">
          <tr>
            <td style="background:#0c1630;padding:26px 32px 12px;">
              <table cellpadding="0" cellspacing="0">
                <tr>
                  <td style="vertical-align:middle;padding-right:16px;">
                    <img src="${opts.logoSrc}" width="78" alt="SAR Consultores Integrales" style="display:block;border:0;outline:none;height:auto;max-width:78px;"/>
                  </td>
                  <td style="vertical-align:middle;border-left:1px solid #c9a84c;padding-left:16px;">
                    <p style="margin:0;color:#c9a84c;font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:0.18em;text-transform:uppercase;font-weight:700;">SAR Consultores Integrales</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="background:#0c1630;padding:8px 32px 28px;">
              <h1 style="margin:0;color:#ffffff;font-size:26px;line-height:1.3;font-weight:400;">Se ha registrado una nueva actuación</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px 8px;color:#2d3436;font-size:15px;line-height:1.65;font-family:Arial,Helvetica,sans-serif;">
              <p style="margin:0 0 10px;font-weight:700;color:#1a1a2e;">Estimado(a) ${nombre}:</p>
              <p style="margin:0 0 18px;">${intro}</p>
              <table width="100%" cellpadding="0" cellspacing="0" style="background:#f8f5ec;border-radius:8px;">
                <tr>
                  <td style="padding:8px 20px 8px 18px;">
                    <table width="100%" cellpadding="0" cellspacing="0">
                      ${filas.join('')}
                    </table>
                  </td>
                </tr>
              </table>
              <p style="margin:18px 0 12px;">${adjuntoTxt}</p>
              <p style="margin:0 0 22px;">${cierre}</p>
              <table cellpadding="0" cellspacing="0">
                <tr>
                  <td style="border-left:3px solid #c9a84c;padding:2px 0 2px 14px;">
                    <p style="margin:0;font-weight:700;color:#1a1a2e;font-style:italic;">Cordialmente,</p>
                    <p style="margin:4px 0 0;color:#1a1a2e;font-style:italic;">Despacho Jurídico — SAR Consultores Integrales</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 32px 12px;font-size:11px;color:#95a5a6;font-family:Arial,Helvetica,sans-serif;font-style:italic;">
              Notificación automática del sistema de seguimiento de procesos. Si tiene alguna inquietud, comuníquese con nuestro despacho.
            </td>
          </tr>
          <tr>
            <td style="padding:0 32px 28px;font-size:10px;line-height:1.5;color:#95a5a6;font-family:Arial,Helvetica,sans-serif;border-top:1px solid #eef0f3;">
              <p style="margin:14px 0 8px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;color:#7f8c8d;">Aviso legal</p>
              <p style="margin:0 0 8px;">Este mensaje es confidencial y puede contener información privilegiada. Su uso o divulgación está prohibido para personas distintas de su destinatario. Si ha recibido esta comunicación por error, por favor, elimine su contenido y notifique inmediatamente al remitente.</p>
              <p style="margin:0 0 8px;">Queda prohibida su retención, grabación, utilización, aprovechamiento o divulgación con cualquier propósito sin autorización.</p>
              <p style="margin:0 0 8px;">Este mensaje ha sido sometido a programas antivirus. No obstante, SAR Consultores Integrales no asume responsabilidad por eventuales daños derivados de la recepción o utilización de este material. Es responsabilidad del destinatario verificar, por sus propios medios, la existencia de virus u otros defectos.</p>
              <p style="margin:0;">El contenido de este correo electrónico refleja exclusivamente la opinión de su remitente y no representa necesariamente la posición oficial de SAR Consultores Integrales ni la de sus directivos.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
  </html>`
}

function icsEscape(value: string) {
  return (value || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\n|\r/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
}

function icsUtc(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  )
}

function foldIcsLine(line: string) {
  if (line.length <= 73) return line
  const parts = [line.slice(0, 73)]
  let rest = line.slice(73)
  while (rest.length) {
    parts.push(' ' + rest.slice(0, 72))
    rest = rest.slice(72)
  }
  return parts.join('\r\n')
}

function citaAudienciaIcs(opts: {
  id: string
  titulo: string
  descripcion: string
  lugar: string
  inicio: Date
  cancelada: boolean
  organizador: string
  asistentes: string[]
}) {
  const fin = new Date(opts.inicio.getTime() + 60 * 60 * 1000)
  const method = opts.cancelada ? 'CANCEL' : 'REQUEST'
  const status = opts.cancelada ? 'CANCELLED' : 'CONFIRMED'
  const asistentes = opts.asistentes.map((correo) =>
    `ATTENDEE;ROLE=REQ-PARTICIPANT;RSVP=TRUE;PARTSTAT=NEEDS-ACTION:mailto:${correo}`
  )
  const lines = [
    'BEGIN:VCALENDAR',
    'PRODID:-//SAR Consultores Integrales//Audiencias//ES',
    'VERSION:2.0',
    'CALSCALE:GREGORIAN',
    `METHOD:${method}`,
    'BEGIN:VEVENT',
    `UID:audiencia-${opts.id}@abogadossar.com`,
    `DTSTAMP:${icsUtc(new Date())}`,
    `DTSTART:${icsUtc(opts.inicio)}`,
    `DTEND:${icsUtc(fin)}`,
    `SUMMARY:${icsEscape(opts.titulo)}`,
    `DESCRIPTION:${icsEscape(opts.descripcion)}`,
    `LOCATION:${icsEscape(opts.lugar || 'Por confirmar')}`,
    `ORGANIZER;CN=SAR Consultores Integrales:mailto:${opts.organizador}`,
    ...asistentes,
    `STATUS:${status}`,
    `SEQUENCE:${Math.floor(Date.now() / 1000)}`,
    'BEGIN:VALARM',
    'TRIGGER:-P1D',
    'ACTION:DISPLAY',
    'DESCRIPTION:Audiencia mañana',
    'END:VALARM',
    'BEGIN:VALARM',
    'TRIGGER:-PT2H',
    'ACTION:DISPLAY',
    'DESCRIPTION:Audiencia en 2 horas',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return lines.map(foldIcsLine).join('\r\n') + '\r\n'
}

function fechaHoraBogota(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat('es-CO', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: 'America/Bogota',
  }).format(d)
}

function audienciaHtml(opts: {
  nombre: string
  tituloAviso: string
  intro: string
  filas: string
  cierre: string
  logoSrc: string
  paraCliente?: boolean
}) {
  return `<!DOCTYPE html>
<html lang="es">
<body style="margin:0;padding:0;background:#eef0f4;font-family:Georgia,Times,'Times New Roman',serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#eef0f4;padding:28px 12px;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:14px;overflow:hidden;max-width:600px;border:1px solid #e6e8ee;">
          <tr>
            <td style="background:#0c1630;padding:26px 32px 12px;">
              <table cellpadding="0" cellspacing="0">
                <tr>
                  <td style="vertical-align:middle;padding-right:16px;">
                    <img src="${opts.logoSrc}" width="78" alt="SAR Consultores Integrales" style="display:block;border:0;outline:none;height:auto;max-width:78px;"/>
                  </td>
                  <td style="vertical-align:middle;border-left:1px solid #c9a84c;padding-left:16px;">
                    <p style="margin:0;color:#c9a84c;font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:0.18em;text-transform:uppercase;font-weight:700;">SAR Consultores Integrales</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="background:#0c1630;padding:8px 32px 28px;">
              <h1 style="margin:0;color:#ffffff;font-size:26px;line-height:1.3;font-weight:400;">${escapeHtml(opts.tituloAviso)}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px 8px;color:#2d3436;font-size:15px;line-height:1.65;font-family:Arial,Helvetica,sans-serif;">
              <p style="margin:0 0 10px;font-weight:700;color:#1a1a2e;">${opts.nombre ? `Hola ${escapeHtml(opts.nombre)}:` : 'Hola:'}</p>
              <p style="margin:0 0 18px;">${opts.intro}</p>
              <table width="100%" cellpadding="0" cellspacing="0" style="background:#f8f5ec;border-radius:8px;">
                <tr>
                  <td style="padding:8px 20px 8px 18px;">
                    <table width="100%" cellpadding="0" cellspacing="0">
                      ${opts.filas}
                    </table>
                  </td>
                </tr>
              </table>
              <p style="margin:18px 0 22px;">${opts.cierre}</p>
              <table cellpadding="0" cellspacing="0">
                <tr>
                  <td style="border-left:3px solid #c9a84c;padding:2px 0 2px 14px;">
                    <p style="margin:0;font-weight:700;color:#1a1a2e;font-style:italic;">Cordialmente,</p>
                    <p style="margin:4px 0 0;color:#1a1a2e;font-style:italic;">Despacho Jurídico — SAR Consultores Integrales</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 32px 28px;font-size:11px;color:#95a5a6;font-family:Arial,Helvetica,sans-serif;font-style:italic;">
              ${opts.paraCliente
                ? 'Mensaje de su despacho. El archivo adjunto es la cita de calendario.'
                : 'Aviso interno del portal. El archivo adjunto es la cita de calendario.'}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`
}

function nombrePdfSeguro(nombre: string) {
  const limpio = (nombre || 'Informe')
    .replace(/\.pdf$/i, '')
    .replace(/[^\w.\-áéíóúñÁÉÍÓÚÑ]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 80)
  return `${limpio || 'Informe'}.pdf`
}

function informeHtml(opts: {
  nombreCliente: string
  tituloCaso: string
  radicado: string | null
  fechaRegistro: string
  logoSrc: string
  paraAbogado?: boolean
  nombreClienteCaso?: string
  nombreEtapa?: string | null
  archivosEtapa?: string[]
  omitidos?: string[]
}) {
  const nombre = escapeHtml(opts.nombreCliente)
  const proceso = escapeHtml(
    opts.radicado ? `${opts.tituloCaso} / ${opts.radicado}` : opts.tituloCaso,
  )
  const fecha = escapeHtml(opts.fechaRegistro)
  const archivosEtapa = opts.archivosEtapa || []
  const omitidos = opts.omitidos || []
  const conEtapa = !!(opts.nombreEtapa || archivosEtapa.length)
  const filas = [
    filaDetalle('Proceso', proceso),
  ]
  if (opts.paraAbogado && opts.nombreClienteCaso) {
    filas.push(filaDetalle('Cliente', escapeHtml(opts.nombreClienteCaso)))
  }
  filas.push(filaDetalle('Informe', 'Informe de avance del proceso (PDF)'))
  if (opts.nombreEtapa) {
    filas.push(filaDetalle('Etapa procesal', escapeHtml(opts.nombreEtapa)))
  }
  if (archivosEtapa.length) {
    filas.push(filaDetalle('Documentos de la etapa', listaHtml(archivosEtapa)))
  }
  filas.push(filaDetalle('Fecha', fecha, true))
  const introInforme = conEtapa
    ? (opts.paraAbogado
      ? `Le compartimos, en un solo correo, el informe de avance y la actuación de la etapa${opts.nombreClienteCaso ? ` del proceso de ${escapeHtml(opts.nombreClienteCaso)}` : ''}. Los documentos van adjuntos.`
      : 'Le enviamos en un solo correo el informe de avance de su proceso y la actuación de la etapa indicada. Los documentos van adjuntos a este mensaje.')
    : (opts.paraAbogado
      ? `Le compartimos el informe de avance del proceso${opts.nombreClienteCaso ? ` de ${escapeHtml(opts.nombreClienteCaso)}` : ''}. El documento va adjunto a este correo.`
      : 'Le enviamos el informe de avance de su proceso, con el estado y las actuaciones registradas hasta la fecha. El documento va adjunto a este correo.')
  const avisoOmitidos = omitidos.length
    ? `<p style="margin:0 0 12px;">No se adjuntaron por tamaño: ${escapeHtml(omitidos.join(', '))}.</p>`
    : ''
  const cierreInforme = opts.paraAbogado
    ? 'Este aviso es para el abogado asignado al proceso.'
    : 'Continuaremos realizando el seguimiento jurídico de su proceso y le mantendremos informado(a) sobre las actuaciones relevantes.'

  return `<!DOCTYPE html>
<html lang="es">
<body style="margin:0;padding:0;background:#eef0f4;font-family:Georgia,Times,'Times New Roman',serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#eef0f4;padding:28px 12px;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:14px;overflow:hidden;max-width:600px;border:1px solid #e6e8ee;">
          <tr>
            <td style="background:#0c1630;padding:26px 32px 12px;">
              <table cellpadding="0" cellspacing="0">
                <tr>
                  <td style="vertical-align:middle;padding-right:16px;">
                    <img src="${opts.logoSrc}" width="78" alt="SAR Consultores Integrales" style="display:block;border:0;outline:none;height:auto;max-width:78px;"/>
                  </td>
                  <td style="vertical-align:middle;border-left:1px solid #c9a84c;padding-left:16px;">
                    <p style="margin:0;color:#c9a84c;font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:0.18em;text-transform:uppercase;font-weight:700;">SAR Consultores Integrales</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="background:#0c1630;padding:8px 32px 28px;">
              <h1 style="margin:0;color:#ffffff;font-size:26px;line-height:1.3;font-weight:400;">${conEtapa ? 'Informe y actuación del proceso' : 'Informe de avance del proceso'}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px 8px;color:#2d3436;font-size:15px;line-height:1.65;font-family:Arial,Helvetica,sans-serif;">
              <p style="margin:0 0 10px;font-weight:700;color:#1a1a2e;">Estimado(a) ${nombre}:</p>
              <p style="margin:0 0 18px;">${introInforme}</p>
              <table width="100%" cellpadding="0" cellspacing="0" style="background:#f8f5ec;border-radius:8px;">
                <tr>
                  <td style="padding:8px 20px 8px 18px;">
                    <table width="100%" cellpadding="0" cellspacing="0">
                      ${filas.join('')}
                    </table>
                  </td>
                </tr>
              </table>
              ${avisoOmitidos}
              <p style="margin:18px 0 22px;">${cierreInforme}</p>
              <table cellpadding="0" cellspacing="0">
                <tr>
                  <td style="border-left:3px solid #c9a84c;padding:2px 0 2px 14px;">
                    <p style="margin:0;font-weight:700;color:#1a1a2e;font-style:italic;">Cordialmente,</p>
                    <p style="margin:4px 0 0;color:#1a1a2e;font-style:italic;">Despacho Jurídico — SAR Consultores Integrales</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 32px 12px;font-size:11px;color:#95a5a6;font-family:Arial,Helvetica,sans-serif;font-style:italic;">
              Notificación automática del sistema de seguimiento de procesos. Si tiene alguna inquietud, comuníquese con nuestro despacho.
            </td>
          </tr>
          <tr>
            <td style="padding:0 32px 28px;font-size:10px;line-height:1.5;color:#95a5a6;font-family:Arial,Helvetica,sans-serif;border-top:1px solid #eef0f3;">
              <p style="margin:14px 0 8px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;color:#7f8c8d;">Aviso legal</p>
              <p style="margin:0 0 8px;">Este mensaje es confidencial y puede contener información privilegiada. Su uso o divulgación está prohibido para personas distintas de su destinatario. Si ha recibido esta comunicación por error, por favor, elimine su contenido y notifique inmediatamente al remitente.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`
}

type Sb = ReturnType<typeof createClient>

async function leerPrimero<T>(
  lector: Sb,
  admin: Sb,
  fn: (c: Sb) => Promise<{ data: T | null; error: { message: string } | null }>,
) {
  const propio = await fn(lector)
  if (!propio.error && propio.data) return propio
  if (propio.error && !/permission denied/i.test(propio.error.message)) return propio
  const interno = await fn(admin)
  if (!interno.error && interno.data) return interno
  return propio.error ? propio : interno
}

async function enviarCorreoAudiencia(opts: {
  admin: Sb
  lector: Sb
  perfil: { id: string; rol: string }
  audienciaId: string
  cancelar: boolean
  esEdicion: boolean
}) {
  const { data: aud, error: audError } = await leerPrimero(opts.lector, opts.admin, (c) =>
    c.from('audiencias')
      .select('id, case_id, titulo, descripcion, fecha_hora, lugar, juzgado, tipo, estado, notas')
      .eq('id', opts.audienciaId)
      .maybeSingle()
  )

  if (audError) throw new Error('Error al leer la audiencia: ' + audError.message)
  if (!aud) throw new Error('No se encontró la audiencia')

  const inicio = new Date(aud.fecha_hora)
  if (Number.isNaN(inicio.getTime())) throw new Error('La audiencia no tiene fecha válida')

  const { data: caso, error: casoError } = await leerPrimero(opts.lector, opts.admin, (c) =>
    c.from('cases')
      .select('id, titulo, numero_radicado, abogado_id, client_id, clients(nombre, apellido, correo)')
      .eq('id', aud.case_id)
      .maybeSingle()
  )

  if (casoError) throw new Error('Error al leer el caso: ' + casoError.message)
  if (!caso) throw new Error('No se encontró el caso de la audiencia')

  const veDespacho = ['admin', 'superadmin', 'asistente'].includes(opts.perfil.rol)
  if (!veDespacho && caso.abogado_id !== opts.perfil.id) {
    throw new Error('No tiene acceso a este caso')
  }

  const correos = [...CORREOS_AVISO_AUDIENCIA]
  if (caso.abogado_id) {
    const { data: abogado } = await opts.admin
      .from('users')
      .select('email')
      .eq('id', caso.abogado_id)
      .maybeSingle()
    agregarCorreo(correos, abogado?.email)
  }

  const cancelada = opts.cancelar || aud.estado === 'cancelada'
  const clienteRel = Array.isArray(caso.clients) ? caso.clients[0] : caso.clients
  const cliente = `${clienteRel?.nombre || ''} ${clienteRel?.apellido || ''}`.trim()
  const correoCliente = correoRegistradoDelCliente(clienteRel?.correo)
  const tituloCaso = caso.titulo || 'Caso'
  const radicado = caso.numero_radicado || ''
  const lugar = [aud.juzgado, aud.lugar].filter(Boolean).join(' · ')
  const cuando = fechaHoraBogota(aud.fecha_hora)
  const modalidad = aud.tipo === 'virtual' ? 'Virtual' : 'Presencial'
  const estados: Record<string, string> = {
    programada: 'Programada',
    realizada: 'Realizada',
    aplazada: 'Aplazada',
    cancelada: 'Cancelada',
  }
  const estadoTxt = cancelada ? 'Cancelada' : (estados[aud.estado] || aud.estado || 'Programada')
  const nombreDestino = ''

  const detalle = [
    `Caso: ${tituloCaso}`,
    radicado ? `Radicado: ${radicado}` : '',
    cliente ? `Cliente: ${cliente}` : '',
    `Fecha: ${cuando}`,
    lugar ? `Lugar: ${lugar}` : '',
    `Modalidad: ${modalidad}`,
    aud.descripcion ? `Detalle: ${aud.descripcion}` : '',
    aud.notas ? `Notas: ${aud.notas}` : '',
    'Duración estimada: 1 hora.',
  ].filter(Boolean).join('\n')

  const ics = citaAudienciaIcs({
    id: aud.id,
    titulo: `${aud.titulo || 'Audiencia'} — ${tituloCaso}`,
    descripcion: detalle,
    lugar,
    inicio,
    cancelada,
    organizador: 'contacto@abogadossar.com',
    asistentes: correos,
  })

  const filas = [
    filaDetalle('Proceso', escapeHtml(radicado ? `${tituloCaso} / ${radicado}` : tituloCaso)),
    filaDetalle('Audiencia', escapeHtml(aud.titulo || 'Audiencia')),
    filaDetalle('Fecha y hora', escapeHtml(cuando)),
    filaDetalle('Lugar', escapeHtml(lugar || 'Por confirmar')),
    filaDetalle('Modalidad', escapeHtml(modalidad)),
    filaDetalle('Estado', escapeHtml(estadoTxt), true),
  ].join('')

  const tituloAviso = cancelada
    ? 'Audiencia cancelada'
    : (opts.esEdicion ? 'Audiencia actualizada' : 'Nueva audiencia')
  const intro = cancelada
    ? 'Se canceló esta audiencia. El archivo adjunto la quita del calendario si ya la habías agregado.'
    : 'Quedó registrada esta audiencia. El archivo adjunto la agrega a Google Calendar o a Outlook, con aviso un día antes y dos horas antes.'
  const cierre = cancelada
    ? 'Abre audiencia.ics para actualizar tu calendario.'
    : 'La cita dura una hora a partir de la hora indicada. Si la audiencia cambia de nuevo, llegará otro correo con la misma cita actualizada.'

  const apiKey = Deno.env.get('RESEND_API_KEY')
  if (!apiKey) throw new Error('Falta RESEND_API_KEY en los secretos de Supabase')
  const from = Deno.env.get('RESEND_FROM') || 'SAR Consultores Integrales <onboarding@resend.dev>'
  const logo = logoPngBase64()
  const logoSrc = logo
    ? 'cid:logo-sar'
    : (Deno.env.get('EMAIL_LOGO_URL') || 'https://portal-abogadossar.vercel.app/logo-sar.png')

  const attachments: Record<string, string>[] = []
  if (logo) {
    attachments.push({
      filename: 'logo-sar.png',
      content: logo,
      content_id: 'logo-sar',
      content_type: 'image/png',
    })
  }
  attachments.push({
    filename: 'audiencia.ics',
    content: bytesToBase64(new TextEncoder().encode(ics)),
    content_type: cancelada
      ? 'text/calendar; charset=utf-8; method=CANCEL'
      : 'text/calendar; charset=utf-8; method=REQUEST',
  })

  await avisarClienteEnCampana(
    opts.admin,
    caso.client_id,
    caso.id,
    tituloAviso,
    `${aud.titulo || 'Audiencia'} — ${tituloCaso} · ${cuando}`,
    'audiencia',
  )

  const asunto = `${tituloAviso} — ${aud.titulo || 'Audiencia'} — ${tituloCaso}`
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: correos,
      subject: asunto,
      html: audienciaHtml({ nombre: nombreDestino, tituloAviso, intro, filas, cierre, logoSrc }),
      attachments,
    }),
  })

  if (!res.ok) {
    const errBody = await res.text()
    throw new Error('Resend no pudo enviar el correo: ' + errBody)
  }

  if (correoCliente) {
    const icsCliente = citaAudienciaIcs({
      id: aud.id,
      titulo: `${aud.titulo || 'Audiencia'} — ${tituloCaso}`,
      descripcion: detalle,
      lugar,
      inicio,
      cancelada,
      organizador: 'contacto@abogadossar.com',
      asistentes: [correoCliente],
    })
    const adjuntosCliente = attachments.map((adjunto) =>
      adjunto.filename === 'audiencia.ics'
        ? { ...adjunto, content: bytesToBase64(new TextEncoder().encode(icsCliente)) }
        : adjunto
    )
    const resCliente = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [correoCliente],
        subject: asunto,
        html: audienciaHtml({
          nombre: clienteRel?.nombre || '',
          tituloAviso,
          intro,
          filas,
          cierre,
          logoSrc,
          paraCliente: true,
        }),
        attachments: adjuntosCliente,
      }),
    })
    if (!resCliente.ok) {
      const errBody = await resCliente.text()
      throw new Error('El aviso interno salió. El correo del cliente no: ' + errBody)
    }
    correos.push(correoCliente)
  }

  return { sent_to: correos, cancelada }
}

function hoyBogotaTermino() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

function soloFecha(value: unknown) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getUTCFullYear()
    const m = String(value.getUTCMonth() + 1).padStart(2, '0')
    const d = String(value.getUTCDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }
  const texto = typeof value === 'string' ? value : value == null ? '' : String(value)
  const encontrada = texto.match(/\d{4}-\d{2}-\d{2}/)
  return encontrada ? encontrada[0] : ''
}

function diasHastaTermino(fecha: string, hoy: string) {
  const [y, m, d] = fecha.slice(0, 10).split('-').map(Number)
  const [hy, hm, hd] = hoy.split('-').map(Number)
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(hy, hm - 1, hd)) / 86400000)
}

function fechaTerminoLegible(fecha: string) {
  const [y, m, d] = fecha.slice(0, 10).split('-').map(Number)
  const texto = new Intl.DateTimeFormat('es-CO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'America/Bogota',
  }).format(new Date(Date.UTC(y, m - 1, d, 17)))
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

function htmlAvisoTermino(opts: {
  frase: string
  fecha: string
  intro: string
  filas: string
  cierre: string
  logoSrc: string
}) {
  return `<!DOCTYPE html>
<html lang="es">
<body style="margin:0;padding:0;background:#eef0f4;font-family:Georgia,Times,'Times New Roman',serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#eef0f4;padding:28px 12px;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:14px;overflow:hidden;max-width:600px;border:1px solid #e6e8ee;">
          <tr>
            <td style="background:#0c1630;padding:26px 32px 12px;">
              <table cellpadding="0" cellspacing="0">
                <tr>
                  <td style="vertical-align:middle;padding-right:16px;">
                    <img src="${opts.logoSrc}" width="78" alt="SAR Consultores Integrales" style="display:block;border:0;outline:none;height:auto;max-width:78px;"/>
                  </td>
                  <td style="vertical-align:middle;border-left:1px solid #c9a84c;padding-left:16px;">
                    <p style="margin:0;color:#c9a84c;font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:0.18em;text-transform:uppercase;font-weight:700;">SAR Consultores Integrales</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="background:#0c1630;padding:8px 32px 28px;">
              <h1 style="margin:0;color:#ffffff;font-size:26px;line-height:1.3;font-weight:400;">Aviso de término</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px 8px;color:#2d3436;font-size:15px;line-height:1.65;font-family:Arial,Helvetica,sans-serif;">
              <p style="margin:0 0 18px;">${opts.intro}</p>
              <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;">
                <tr>
                  <td align="center">
                    <table cellpadding="0" cellspacing="0">
                      <tr>
                        <td style="background:#0c1630;border-radius:12px;padding:16px 36px;text-align:center;">
                          <p style="margin:0;color:#c9a84c;font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:0.16em;text-transform:uppercase;font-weight:700;">Plazo</p>
                          <p style="margin:6px 0 0;color:#ffffff;font-size:28px;line-height:1.2;font-weight:400;">${escapeHtml(opts.frase)}</p>
                          <p style="margin:6px 0 0;color:#d7deea;font-family:Arial,Helvetica,sans-serif;font-size:13px;">${escapeHtml(opts.fecha)}</p>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
              <table width="100%" cellpadding="0" cellspacing="0" style="background:#f8f5ec;border-radius:8px;">
                <tr>
                  <td style="padding:8px 20px 8px 18px;">
                    <table width="100%" cellpadding="0" cellspacing="0">
                      ${opts.filas}
                    </table>
                  </td>
                </tr>
              </table>
              <p style="margin:18px 0 22px;">${opts.cierre}</p>
              <table cellpadding="0" cellspacing="0">
                <tr>
                  <td style="border-left:3px solid #c9a84c;padding:2px 0 2px 14px;">
                    <p style="margin:0;font-weight:700;color:#1a1a2e;font-style:italic;">Cordialmente,</p>
                    <p style="margin:4px 0 0;color:#1a1a2e;font-style:italic;">Despacho Jurídico — SAR Consultores Integrales</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 32px 28px;font-size:11px;color:#95a5a6;font-family:Arial,Helvetica,sans-serif;font-style:italic;">
              Notificación automática del sistema de seguimiento de procesos. Este aviso es para la persona asignada al caso y para la administración.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`
}

async function enviarAvisoTerminoRegistrado(
  admin: ReturnType<typeof createClient>,
  body: Record<string, unknown>,
) {
  const caseId = typeof body.case_id === 'string' ? body.case_id : ''
  const fecha = typeof body.fecha === 'string' ? body.fecha.slice(0, 10) : ''
  const titulo = typeof body.titulo === 'string' && body.titulo.trim()
    ? body.titulo.trim().slice(0, 180)
    : 'Término'
  const clase = body.clase === 'Etapa' ? 'Etapa' : 'Tarea'
  if (!caseId || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    throw new Error('Falta el caso o la fecha del término')
  }

  const dias = diasHastaTermino(fecha, hoyBogotaTermino())
  if (dias < 0) return { sent_to: null, omitido: true, dias }

  const { data: caso, error: casoError } = await admin
    .from('cases')
    .select('titulo, numero_radicado, abogado_id, client_id')
    .eq('id', caseId)
    .maybeSingle()
  if (casoError) throw new Error('Error al leer el caso: ' + casoError.message)
  if (!caso) throw new Error('No se encontró el caso')

  const correos = [...CORREOS_AVISO_AUDIENCIA]
  if (caso.abogado_id) {
    const { data: asignado } = await admin
      .from('users')
      .select('email')
      .eq('id', caso.abogado_id)
      .maybeSingle()
    agregarCorreo(correos, asignado?.email)
  }

  const apiKey = Deno.env.get('RESEND_API_KEY')
  if (!apiKey) throw new Error('Falta RESEND_API_KEY en los secretos de Supabase')
  const from = Deno.env.get('RESEND_FROM') || 'SAR Consultores Integrales <onboarding@resend.dev>'
  const logo = logoPngBase64()
  const logoSrc = logo
    ? 'cid:logo-sar'
    : (Deno.env.get('EMAIL_LOGO_URL') || 'https://portal-abogadossar.vercel.app/logo-sar.png')
  const frase = dias === 0 ? 'Vence hoy' : dias === 1 ? 'Queda 1 día' : `Quedan ${dias} días`
  const fechaLegible = fechaTerminoLegible(fecha)
  const cierreBase = dias <= 0
    ? 'El término vence hoy. No hay más avisos.'
    : dias === 1
      ? 'Este es el último aviso. No se envía otro el día del vencimiento.'
      : dias <= 3
        ? 'El último aviso llega un día antes del vencimiento.'
        : 'Después llega un aviso cuando falten 3 días y el último, un día antes.'

  const registroId = typeof body.registro_id === 'string' ? body.registro_id : ''
  const tabla = body.tabla === 'case_stages' ? 'case_stages' : body.tabla === 'tasks' ? 'tasks' : ''
  const { adjuntos: pdfs, omitidos, encontrados } = await adjuntarPdfsTermino(admin, tabla, registroId)
  const notaPdf = textoAdjuntosTermino(
    pdfs.length,
    omitidos.map((nombre) => escapeHtml(nombre)),
  )
  const cierre = notaPdf ? `${cierreBase} ${notaPdf}` : cierreBase

  let reclamo: Record<string, string> | null = null
  if (registroId && tabla && body.sin_campana !== true) {
    const { data: marcaActual } = await admin
      .from(tabla)
      .select('aviso_alta_para, aviso_pdf_para, fecha_termino')
      .eq('id', registroId)
      .maybeSingle()
    const fechaGuardada = soloFecha(marcaActual?.fecha_termino)
    if (marcaActual && fechaGuardada === fecha) {
      const alta = soloFecha(marcaActual.aviso_alta_para)
      if (alta === fecha) return { sent_to: null, omitido: true, dias }
      const marca: Record<string, string> = { aviso_alta_para: fecha }
      if (pdfs.length) marca.aviso_pdf_para = fecha
      const { data: tomado } = await admin
        .from(tabla)
        .update(marca)
        .eq('id', registroId)
        .eq('fecha_termino', fecha)
        .or(`aviso_alta_para.is.null,aviso_alta_para.neq.${fecha}`)
        .select('id')
      if (!tomado?.length) return { sent_to: null, omitido: true, dias }
      reclamo = marca
    }
  }

  const { data: desk } = await admin
    .from('users')
    .select('id')
    .in('rol', ['admin', 'superadmin', 'asistente'])
  const destinatarios = new Set((desk || []).map((u: { id: string }) => u.id))
  if (caso.abogado_id) destinatarios.add(caso.abogado_id)
  if (destinatarios.size && body.sin_campana !== true) {
    await admin.from('notifications').insert([...destinatarios].map((user_id) => ({
      user_id,
      titulo: frase,
      mensaje: `${clase}: ${titulo} — ${caso.titulo || 'Caso'}`,
      tipo: 'termino',
      link_tipo: 'caso',
      link_id: caseId,
      leida: false,
    })))
  }
  if (body.sin_campana !== true) {
    await avisarClienteEnCampana(
      admin,
      caso.client_id,
      caseId,
      frase,
      `${clase}: ${titulo} — ${caso.titulo || 'Caso'}`,
      'termino',
    )
  }
  const proceso = caso.numero_radicado
    ? `${caso.titulo || 'Caso'} / ${caso.numero_radicado}`
    : (caso.titulo || 'Caso')
  const filas = [
    filaDetalle('Proceso', escapeHtml(proceso)),
    filaDetalle(clase, escapeHtml(titulo)),
    filaDetalle('Fecha del término', escapeHtml(fechaLegible), true),
  ].join('')
  const attachments: Record<string, string>[] = []
  if (logo) {
    attachments.push({
      filename: 'logo-sar.png',
      content: logo,
      content_id: 'logo-sar',
      content_type: 'image/png',
    })
  }
  for (const pdf of pdfs) attachments.push(pdf)
  const html = htmlAvisoTermino({
    frase,
    fecha: fechaLegible,
    intro: `Se registró el término de esta ${clase.toLowerCase()} en el seguimiento del proceso.`,
    filas,
    cierre,
    logoSrc,
  })

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: correos,
      subject: `${frase} — ${titulo}`,
      html,
      attachments: attachments.length ? attachments : undefined,
    }),
  })

  if (!res.ok) {
    if (reclamo && registroId && tabla) {
      const revertir: Record<string, null> = {}
      if (reclamo.aviso_alta_para) revertir.aviso_alta_para = null
      if (reclamo.aviso_pdf_para) revertir.aviso_pdf_para = null
      await admin.from(tabla).update(revertir).eq('id', registroId).eq('fecha_termino', fecha)
    }
    throw new Error('Resend no pudo enviar el correo: ' + await res.text())
  }

  if (registroId && tabla && dias >= 1 && dias <= 3) {
    const marca = dias === 1
      ? { aviso_vence_para: fecha, aviso_3d_para: fecha }
      : { aviso_3d_para: fecha }
    await admin.from(tabla).update(marca).eq('id', registroId).eq('fecha_termino', fecha)
  }

  return { sent_to: correos.join(', '), dias, pdfs: pdfs.length, encontrados, omitidos }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const authHeader = req.headers.get('Authorization') || ''
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

    const supabaseUser = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    })

    if (!serviceKey) throw new Error('Falta SUPABASE_SERVICE_ROLE_KEY')

    let body: Record<string, unknown> = {}
    try {
      const raw = await req.json()
      body = typeof raw === 'string' ? JSON.parse(raw) : (raw || {})
    } catch {
      throw new Error('No se pudo leer el cuerpo de la petición')
    }

    const token = authHeader.replace(/^Bearer\s+/i, '').trim()
    const parteToken = token.split('.')[1] || ''
    let rolToken = ''
    try {
      const jsonToken = JSON.parse(atob(parteToken.replace(/-/g, '+').replace(/_/g, '/')))
      rolToken = typeof jsonToken.role === 'string' ? jsonToken.role : ''
    } catch {
      rolToken = ''
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
        },
      },
    })

    type Sb = ReturnType<typeof createClient>
    const lecturas: Sb[] = [supabaseUser, admin]

    async function primeroQuePueda<T>(
      fn: (c: Sb) => Promise<{ data: T | null; error: { message: string } | null }>,
    ) {
      let ultimo: { data: T | null; error: { message: string } | null } = {
        data: null,
        error: { message: 'sin resultado' },
      }
      for (const c of lecturas) {
        const res = await fn(c)
        ultimo = res
        if (!res.error && res.data) return res
        if (res.error && !/permission denied/i.test(res.error.message)) return res
      }
      return ultimo
    }

    if (body.aviso_termino === true && rolToken === 'service_role') {
      const resultado = await enviarAvisoTerminoRegistrado(admin, body)
      return new Response(JSON.stringify({ success: true, ...resultado }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const { data: authData, error: authError } = await supabaseUser.auth.getUser()
    if (authError || !authData?.user) {
      throw new Error('No autorizado')
    }

    const { data: perfilAdmin } = await admin
      .from('users')
      .select('id, rol')
      .eq('auth_id', authData.user.id)
      .maybeSingle()

    let perfil = perfilAdmin
    if (!perfil) {
      const { data: perfilUser } = await supabaseUser
        .from('users')
        .select('id, rol')
        .eq('auth_id', authData.user.id)
        .maybeSingle()
      perfil = perfilUser
    }

    if (!perfil || !STAFF_ROLES.includes(perfil.rol)) {
      throw new Error('No tiene permiso para notificar documentos')
    }

    const audienciaId = typeof body.audiencia_id === 'string' ? body.audiencia_id.trim() : ''
    if (audienciaId) {
      const resultado = await enviarCorreoAudiencia({
        admin,
        lector: supabaseUser,
        perfil: perfil as { id: string; rol: string },
        audienciaId,
        cancelar: body.cancelar === true,
        esEdicion: body.es_edicion === true,
      })
      return new Response(JSON.stringify({ success: true, ...resultado }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    if (body.aviso_termino === true) {
      const resultado = await enviarAvisoTerminoRegistrado(admin, body)
      return new Response(JSON.stringify({ success: true, ...resultado }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const documentId = body.document_id ?? body.documentId ?? body.id
    const idsRaw = body.document_ids ?? body.documentIds
    const documentIds = Array.isArray(idsRaw)
      ? idsRaw.filter((id) => id != null && String(id).length > 0).map(String)
      : (documentId ? [String(documentId)] : [])
    const caseId = body.case_id ?? body.caseId
    const stageId = body.stage_id ?? body.stageId
    const nombreArchivo = typeof body.nombre === 'string' ? body.nombre : null
    const urlArchivo = typeof body.url === 'string' ? body.url : null
    const nota = typeof body.nota === 'string' ? body.nota.trim() : ''
    const informePdf = typeof body.informe_pdf === 'string'
      ? body.informe_pdf.replace(/\s/g, '')
      : ''
    const esInforme = informePdf.length > 0
    const tareas = Array.isArray(body.tareas)
      ? body.tareas.map((t) => (typeof t === 'string' ? t.trim() : String(t?.titulo || '').trim())).filter(Boolean)
      : []
    const camposDoc = 'id, nombre, tipo_documento, url, case_id, stage_id, creado_en'

    type DocRow = {
      id: string
      nombre: string
      tipo_documento: string | null
      url: string
      case_id: string
      stage_id: string | null
      creado_en?: string | null
    }

    async function buscarDocUnico(): Promise<DocRow | null> {
      if (documentIds.length === 1) {
        const porId = await primeroQuePueda((c) =>
          c.from('documents').select(camposDoc).eq('id', documentIds[0]).maybeSingle()
        )
        if (porId.error) throw new Error('Error al leer documento: ' + porId.error.message)
        if (porId.data) return porId.data as DocRow
      }
      if (caseId && urlArchivo) {
        const porUrl = await primeroQuePueda((c) =>
          c.from('documents').select(camposDoc).eq('case_id', caseId).eq('url', urlArchivo).maybeSingle()
        )
        if (porUrl.data) return porUrl.data as DocRow
      }
      if (caseId && nombreArchivo) {
        const porNombre = await primeroQuePueda(async (c) => {
          const r = await c
            .from('documents')
            .select(camposDoc)
            .eq('case_id', caseId)
            .eq('nombre', nombreArchivo)
            .limit(1)
          return { data: r.data?.[0] ?? null, error: r.error }
        })
        if (porNombre.data) return porNombre.data as DocRow
      }
      return null
    }

    const docs: DocRow[] = []
    if (documentIds.length > 1) {
      for (const id of documentIds) {
        const porId = await primeroQuePueda((c) =>
          c.from('documents').select(camposDoc).eq('id', id).maybeSingle()
        )
        if (porId.error) throw new Error('Error al leer documento: ' + porId.error.message)
        if (porId.data) docs.push(porId.data as DocRow)
      }
    } else {
      const uno = await buscarDocUnico()
      if (uno) docs.push(uno)
    }

    if (!docs.length && !nota && !tareas.length && !esInforme) {
      throw new Error(
        'Seleccione al menos un documento, una nota o una tarea' +
          (documentIds[0] ? ` (id=${documentIds[0]})` : '') +
          (nombreArchivo ? ` (${nombreArchivo})` : '')
      )
    }

    const caseIdFinal = docs[0]?.case_id || caseId
    if (!caseIdFinal) throw new Error('Falta el caso para notificar')

    const { data: caso, error: casoError } = await primeroQuePueda((c) =>
      c.from('cases')
        .select('id, titulo, numero_radicado, abogado_id, client_id, clients(nombre, apellido, correo)')
        .eq('id', caseIdFinal)
        .maybeSingle()
    )

    if (casoError) throw new Error('Error al leer el caso: ' + casoError.message)
    if (!caso) throw new Error('No se encontró el caso')

    const veDespacho = ['admin', 'superadmin', 'asistente'].includes(perfil.rol)
    if (!veDespacho && caso.abogado_id !== perfil.id) {
      throw new Error('No tiene acceso a este caso')
    }

    const cliente = Array.isArray(caso.clients) ? caso.clients[0] : caso.clients
    const nombreClienteCaso = `${cliente?.nombre || ''} ${cliente?.apellido || ''}`.trim()
    const paraAbogado = body.destinatario === 'abogado'
    let correo = ''
    let nombreDestino = ''
    if (paraAbogado) {
      if (!caso.abogado_id) throw new Error('Este proceso no tiene abogado asignado')
      const { data: abogado, error: abogadoError } = await admin
        .from('users')
        .select('nombre, apellido, email')
        .eq('id', caso.abogado_id)
        .maybeSingle()
      if (abogadoError) throw new Error('Error al leer el abogado: ' + abogadoError.message)
      correo = (abogado?.email || '').trim()
      if (!correo) throw new Error('El abogado asignado no tiene correo registrado')
      nombreDestino = `${abogado?.nombre || ''} ${abogado?.apellido || ''}`.trim() || 'abogado'
    } else {
      correo = (cliente?.correo || '').trim()
      if (!correo) throw new Error('El cliente no tiene correo registrado')
      nombreDestino = nombreClienteCaso || 'cliente'
    }

    const informeBytes = esInforme ? Math.floor(informePdf.length * 3 / 4) : 0
    if (esInforme && (informeBytes <= 0 || informeBytes > MAX_ATTACH_BYTES)) {
      throw new Error('El PDF del informe es demasiado grande para enviarlo por correo.')
    }

    const stageIdFinal = stageId || docs[0]?.stage_id
    let nombreEtapa: string | null = null
    if (stageIdFinal) {
      const { data: etapa } = await primeroQuePueda((c) =>
        c.from('case_stages').select('nombre').eq('id', stageIdFinal).maybeSingle()
      )
      nombreEtapa = etapa?.nombre || null
    }

    async function descargarArchivo(path: string) {
      const downUser = await supabaseUser.storage.from('documentos').download(path)
      if (!downUser.error && downUser.data) return downUser.data
      const downAdmin = await admin.storage.from('documentos').download(path)
      if (downAdmin.error || !downAdmin.data) return null
      return downAdmin.data
    }

    const pdfAdjuntos: { filename: string; content: string; content_type: string }[] = []
    const omitidos: string[] = []
    let totalAdjuntos = informeBytes
    const docsAAdjuntos = esInforme ? docs.filter((d) => d.case_id === caseIdFinal) : docs

    for (const doc of docsAAdjuntos) {
      let fileBytes = await tamanoArchivo(supabaseUser, doc.url)
      if (fileBytes == null) fileBytes = await tamanoArchivo(admin, doc.url)
      if (fileBytes == null || fileBytes <= 0 || fileBytes > MAX_ATTACH_BYTES || totalAdjuntos + fileBytes > MAX_TOTAL_ATTACH_BYTES) {
        omitidos.push(doc.nombre)
        continue
      }
      const archivo = await descargarArchivo(doc.url)
      if (!archivo) {
        omitidos.push(doc.nombre)
        continue
      }
      const buffer = new Uint8Array(await archivo.arrayBuffer())
      if (!buffer.length || buffer.length > MAX_ATTACH_BYTES || totalAdjuntos + buffer.length > MAX_TOTAL_ATTACH_BYTES) {
        omitidos.push(doc.nombre)
        continue
      }
      totalAdjuntos += buffer.length
      pdfAdjuntos.push({
        filename: doc.nombre,
        content: bytesToBase64(buffer),
        content_type: doc.tipo_documento || 'application/octet-stream',
      })
    }

    const apiKey = Deno.env.get('RESEND_API_KEY')
    if (!apiKey) throw new Error('Falta RESEND_API_KEY en los secretos de Supabase')

    const from = Deno.env.get('RESEND_FROM') || 'SAR Consultores Integrales <onboarding@resend.dev>'
    const tituloCaso = caso.titulo || 'su proceso'
    const logoB64 = logoPngBase64()
    const logoSrc = logoB64
      ? 'cid:logo-sar'
      : (Deno.env.get('EMAIL_LOGO_URL') || 'https://portal-abogadossar.vercel.app/logo-sar.png')

    if (esInforme) {
      const filename = nombrePdfSeguro(typeof body.informe_nombre === 'string' ? body.informe_nombre : 'Informe.pdf')
      const conEtapa = !!(nombreEtapa || pdfAdjuntos.length)
      const attachmentsInforme: Record<string, string>[] = []
      if (logoB64) {
        attachmentsInforme.push({
          filename: 'logo-sar.png',
          content: logoB64,
          content_id: 'logo-sar',
          content_type: 'image/png',
        })
      }
      attachmentsInforme.push({
        filename,
        content: informePdf,
        content_type: 'application/pdf',
      })
      for (const pdf of pdfAdjuntos) attachmentsInforme.push(pdf)

      const resInforme = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [correo],
          subject: conEtapa
            ? (paraAbogado
              ? `Informe y actuación para el abogado — ${tituloCaso}`
              : `Informe y actuación del proceso — ${tituloCaso}`)
            : (paraAbogado
              ? `Informe de avance para el abogado — ${tituloCaso}`
              : `Informe de avance del proceso — ${tituloCaso}`),
          html: informeHtml({
            nombreCliente: nombreDestino,
            tituloCaso,
            radicado: caso.numero_radicado || null,
            fechaRegistro: fechaDdMmYyyy(null),
            logoSrc,
            paraAbogado,
            nombreClienteCaso,
            nombreEtapa,
            archivosEtapa: pdfAdjuntos.map((d) => d.filename),
            omitidos,
          }),
          attachments: attachmentsInforme,
        }),
      })

      if (!resInforme.ok) {
        const errBody = await resInforme.text()
        throw new Error('Resend no pudo enviar el correo: ' + errBody)
      }

      return new Response(
        JSON.stringify({
          success: true,
          sent_to: correo,
          attached: true,
          attached_count: 1 + pdfAdjuntos.length,
          omitted: omitidos,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    let conAdjunto = pdfAdjuntos.length > 0

    const subject = paraAbogado
      ? `Actuación del proceso — ${tituloCaso}`
      : `Se ha registrado una nueva actuación — ${tituloCaso}`
    const htmlOpts = {
      nombreCliente: nombreDestino,
      tituloCaso,
      radicado: caso.numero_radicado || null,
      nombreEtapa,
      archivos: docs.map((d) => d.nombre),
      nota: nota || null,
      tareas,
      fechaRegistro: fechaDdMmYyyy(docs[0]?.creado_en || null),
      conAdjunto,
      omitidos,
      logoSrc,
      paraAbogado,
      nombreClienteCaso,
    }

    const payload: Record<string, unknown> = {
      from,
      to: [correo],
      subject,
      html: documentoHtml(htmlOpts),
    }

    const attachments: Record<string, string>[] = []
    if (logoB64) {
      attachments.push({
        filename: 'logo-sar.png',
        content: logoB64,
        content_id: 'logo-sar',
        content_type: 'image/png',
      })
    }
    for (const pdf of pdfAdjuntos) {
      attachments.push(pdf)
    }
    if (attachments.length) payload.attachments = attachments

    let res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    })

    if (!res.ok && conAdjunto) {
      conAdjunto = false
      htmlOpts.conAdjunto = false
      payload.html = documentoHtml(htmlOpts)
      payload.attachments = logoB64
        ? [{
            filename: 'logo-sar.png',
            content: logoB64,
            content_id: 'logo-sar',
            content_type: 'image/png',
          }]
        : undefined
      res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      })
    }

    if (!res.ok) {
      const errBody = await res.text()
      throw new Error('Resend no pudo enviar el correo: ' + errBody)
    }

    return new Response(
      JSON.stringify({
        success: true,
        sent_to: correo,
        attached: conAdjunto,
        attached_count: pdfAdjuntos.length,
        omitted: omitidos,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (error) {
    const message = error?.message || 'Error al notificar'
    console.error('notify-document', message)
    return new Response(
      JSON.stringify({ success: false, error: message }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
