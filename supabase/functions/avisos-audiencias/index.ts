import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { LOGO_SAR_PNG_BASE64 } from '../notify-document/logoSar.ts'
import { CORREOS_AVISO_AUDIENCIA, agregarCorreo, correoRegistradoDelCliente } from '../_shared/correosAviso.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-supabase-api-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const MS_HORA = 60 * 60 * 1000
const MS_24H = 24 * MS_HORA
const MS_3D = 72 * MS_HORA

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

function bytesToBase64(bytes: Uint8Array) {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

function rolDelToken(req: Request) {
  const header = req.headers.get('Authorization') || ''
  const token = header.replace(/^Bearer\s+/i, '').trim()
  const parte = token.split('.')[1]
  if (!parte) return ''
  try {
    const json = JSON.parse(atob(parte.replace(/-/g, '+').replace(/_/g, '/')))
    return typeof json.role === 'string' ? json.role : ''
  } catch {
    return ''
  }
}

function mismaMarca(marca: string | null, fecha: string) {
  if (!marca) return false
  const a = new Date(marca).getTime()
  const b = new Date(fecha).getTime()
  return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) < 1500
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

function citaIcs(opts: {
  id: string
  titulo: string
  descripcion: string
  lugar: string
  inicio: Date
  asistentes: string[]
}) {
  const fin = new Date(opts.inicio.getTime() + MS_HORA)
  const asistentes = opts.asistentes.map((correo) =>
    `ATTENDEE;ROLE=REQ-PARTICIPANT;RSVP=TRUE;PARTSTAT=NEEDS-ACTION:mailto:${correo}`
  )
  const lines = [
    'BEGIN:VCALENDAR',
    'PRODID:-//SAR Consultores Integrales//Audiencias//ES',
    'VERSION:2.0',
    'CALSCALE:GREGORIAN',
    'METHOD:REQUEST',
    'BEGIN:VEVENT',
    `UID:audiencia-${opts.id}@abogadossar.com`,
    `DTSTAMP:${icsUtc(new Date())}`,
    `DTSTART:${icsUtc(opts.inicio)}`,
    `DTEND:${icsUtc(fin)}`,
    `SUMMARY:${icsEscape(opts.titulo)}`,
    `DESCRIPTION:${icsEscape(opts.descripcion)}`,
    `LOCATION:${icsEscape(opts.lugar || 'Por confirmar')}`,
    'ORGANIZER;CN=SAR Consultores Integrales:mailto:contacto@abogadossar.com',
    ...asistentes,
    'STATUS:CONFIRMED',
    `SEQUENCE:${Math.floor(Date.now() / 1000)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return lines.map(foldIcsLine).join('\r\n') + '\r\n'
}

function htmlAviso(opts: {
  tituloAviso: string
  intro: string
  filas: string
  logoSrc: string
  nombre?: string
  cierre?: string
}) {
  return `<!DOCTYPE html>
<html lang="es">
<body style="margin:0;padding:0;background:#eef0f4;font-family:Georgia,Times,'Times New Roman',serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#eef0f4;padding:28px 12px;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:14px;overflow:hidden;max-width:600px;border:1px solid #e6e8ee;">
        <tr>
          <td style="background:#0c1630;padding:26px 32px 12px;">
            <img src="${opts.logoSrc}" width="78" alt="SAR Consultores Integrales" style="display:block;border:0;height:auto;max-width:78px;"/>
          </td>
        </tr>
        <tr>
          <td style="background:#0c1630;padding:8px 32px 28px;">
            <h1 style="margin:0;color:#ffffff;font-size:26px;line-height:1.3;font-weight:400;">${escapeHtml(opts.tituloAviso)}</h1>
          </td>
        </tr>
        <tr>
          <td style="padding:28px 32px 28px;color:#2d3436;font-size:15px;line-height:1.65;font-family:Arial,Helvetica,sans-serif;">
            <p style="margin:0 0 10px;font-weight:700;color:#1a1a2e;">${opts.nombre ? `Hola ${escapeHtml(opts.nombre)}:` : 'Hola:'}</p>
            <p style="margin:0 0 18px;">${opts.intro}</p>
            <table width="100%" cellpadding="0" cellspacing="0" style="background:#f8f5ec;border-radius:8px;">
              <tr><td style="padding:8px 20px;">${opts.filas}</td></tr>
            </table>
            <p style="margin:18px 0 0;">${opts.cierre || 'El archivo adjunto actualiza la cita en el calendario.'}</p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`
}

function fila(etiqueta: string, valor: string) {
  return `<p style="margin:8px 0;font-size:14px;"><strong>${etiqueta}:</strong> ${valor}</p>`
}

function filaTermino(etiqueta: string, valor: string, ultima = false) {
  const borde = ultima ? 'none' : '1px solid #eadcc0'
  return `<tr>
    <td style="padding:12px 16px 12px 0;width:180px;vertical-align:middle;border-bottom:${borde};font-size:11px;letter-spacing:0.06em;text-transform:uppercase;font-weight:700;color:#1a1a2e;white-space:nowrap;">${etiqueta}</td>
    <td style="padding:12px 0;vertical-align:middle;border-bottom:${borde};font-size:14px;color:#2d3436;">${valor}</td>
  </tr>`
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

function hoyBogota() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

function diasHasta(fecha: string, hoy: string) {
  const [y, m, d] = fecha.slice(0, 10).split('-').map(Number)
  const [hy, hm, hd] = hoy.split('-').map(Number)
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(hy, hm - 1, hd)) / 86400000)
}

function fechaLegible(fecha: string) {
  const [y, m, d] = fecha.slice(0, 10).split('-').map(Number)
  return new Intl.DateTimeFormat('es-CO', {
    dateStyle: 'full',
    timeZone: 'America/Bogota',
  }).format(new Date(Date.UTC(y, m - 1, d, 17)))
}

async function revisarTerminos(
  admin: ReturnType<typeof createClient>,
  apiKey: string,
  from: string,
  logoSrc: string,
  logo: string | null,
) {
  const hoy = hoyBogota()
  const [hy, hm, hd] = hoy.split('-').map(Number)
  const manana = new Date(Date.UTC(hy, hm - 1, hd + 1)).toISOString().slice(0, 10)
  const hasta = new Date(Date.UTC(hy, hm - 1, hd + 3)).toISOString().slice(0, 10)
  const enviados: { id: string; tipo: string; titulo: string }[] = []
  const errores: { id: string; error: string }[] = []

  const [tareasRes, etapasRes] = await Promise.all([
    admin
      .from('tasks')
      .select('id, titulo, fecha_termino, aviso_alta_para, aviso_3d_para, aviso_vence_para, case_id, cases(titulo, numero_radicado, abogado_id, client_id)')
      .eq('completado', false)
      .not('fecha_termino', 'is', null)
      .gte('fecha_termino', manana)
      .lte('fecha_termino', hasta),
    admin
      .from('case_stages')
      .select('id, nombre, fecha_termino, aviso_alta_para, aviso_3d_para, aviso_vence_para, estado, case_id, cases(titulo, numero_radicado, abogado_id, client_id)')
      .not('fecha_termino', 'is', null)
      .gte('fecha_termino', manana)
      .lte('fecha_termino', hasta),
  ])
  if (tareasRes.error) throw new Error('Error al leer términos de tareas: ' + tareasRes.error.message)
  if (etapasRes.error) throw new Error('Error al leer términos de etapas: ' + etapasRes.error.message)

  type Pendiente = {
    id: string
    tabla: 'tasks' | 'case_stages'
    titulo: string
    clase: string
    fecha: string
    aviso3: string | null
    avisoVence: string | null
    caseId: string
    casoTitulo: string
    radicado: string
    abogadoId: string | null
    clientId: string | null
  }

  const pendientes: Pendiente[] = []
  for (const t of tareasRes.data || []) {
    const caso = Array.isArray(t.cases) ? t.cases[0] : t.cases
    if (!t.fecha_termino) continue
    if (String(t.aviso_alta_para || '').slice(0, 10) !== String(t.fecha_termino).slice(0, 10)) continue
    pendientes.push({
      id: t.id,
      tabla: 'tasks',
      titulo: t.titulo || 'Tarea',
      clase: 'Tarea',
      fecha: String(t.fecha_termino).slice(0, 10),
      aviso3: t.aviso_3d_para ? String(t.aviso_3d_para).slice(0, 10) : null,
      avisoVence: t.aviso_vence_para ? String(t.aviso_vence_para).slice(0, 10) : null,
      caseId: t.case_id,
      casoTitulo: caso?.titulo || 'Caso',
      radicado: caso?.numero_radicado || '',
      abogadoId: caso?.abogado_id || null,
      clientId: caso?.client_id || null,
    })
  }
  for (const e of etapasRes.data || []) {
    if (e.estado === 'completado' || e.estado === 'omitido' || !e.fecha_termino) continue
    if (String(e.aviso_alta_para || '').slice(0, 10) !== String(e.fecha_termino).slice(0, 10)) continue
    const caso = Array.isArray(e.cases) ? e.cases[0] : e.cases
    pendientes.push({
      id: e.id,
      tabla: 'case_stages',
      titulo: e.nombre || 'Etapa',
      clase: 'Etapa',
      fecha: String(e.fecha_termino).slice(0, 10),
      aviso3: e.aviso_3d_para ? String(e.aviso_3d_para).slice(0, 10) : null,
      avisoVence: e.aviso_vence_para ? String(e.aviso_vence_para).slice(0, 10) : null,
      caseId: e.case_id,
      casoTitulo: caso?.titulo || 'Caso',
      radicado: caso?.numero_radicado || '',
      abogadoId: caso?.abogado_id || null,
      clientId: caso?.client_id || null,
    })
  }

  const idsAbogado = [...new Set(pendientes.map((p) => p.abogadoId).filter((id): id is string => !!id))]
  const correoPorAbogado = new Map<string, string>()
  if (idsAbogado.length) {
    const { data: abogados } = await admin.from('users').select('id, email').in('id', idsAbogado)
    for (const abogado of abogados || []) {
      if (abogado?.id && abogado.email) correoPorAbogado.set(abogado.id, abogado.email)
    }
  }

  for (const item of pendientes) {
    const dias = diasHasta(item.fecha, hoy)
    if (dias < 1 || dias > 3) continue
    const ultimo = dias === 1
    if (ultimo && item.avisoVence === item.fecha) continue
    if (!ultimo && item.aviso3 === item.fecha) continue

    const correos = [...CORREOS_AVISO_AUDIENCIA]
    agregarCorreo(correos, item.abogadoId ? correoPorAbogado.get(item.abogadoId) : null)
    const proceso = item.radicado ? `${item.casoTitulo} / ${item.radicado}` : item.casoTitulo
    const cuando = fechaLegible(item.fecha)
    const frase = ultimo ? 'Queda 1 día' : `Quedan ${dias} días`
    const tituloAviso = ultimo
      ? 'Término: queda 1 día'
      : `Término: quedan ${dias} días`
    const intro = ultimo
      ? `Queda 1 día para el término de esta ${item.clase.toLowerCase()}. Este es el último aviso.`
      : `Quedan ${dias} días para el término de esta ${item.clase.toLowerCase()}.`
    const filasHtml = [
      filaTermino('Proceso', escapeHtml(proceso)),
      filaTermino(item.clase, escapeHtml(item.titulo)),
      filaTermino('Fecha del término', escapeHtml(cuando), true),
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
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: correos,
        subject: `${tituloAviso} — ${item.titulo} — ${item.casoTitulo}`,
        html: htmlAvisoTermino({
          frase,
          fecha: cuando,
          intro,
          filas: filasHtml,
          logoSrc,
          cierre: ultimo
            ? 'Este es el último aviso. No se envía otro el día del vencimiento.'
            : 'El último aviso llega un día antes del vencimiento.',
        }),
        attachments: attachments.length ? attachments : undefined,
      }),
    })

    if (!res.ok) {
      errores.push({ id: item.id, error: await res.text() })
      continue
    }

    const marca = ultimo
      ? { aviso_vence_para: item.fecha, aviso_3d_para: item.fecha }
      : { aviso_3d_para: item.fecha }
    const { error: marcaError } = await admin.from(item.tabla).update(marca).eq('id', item.id)
    if (marcaError) {
      errores.push({ id: item.id, error: 'Correo enviado, no se pudo marcar: ' + marcaError.message })
    }
    await avisarClienteEnCampana(
      admin,
      item.clientId,
      item.caseId,
      tituloAviso,
      `${item.titulo} · ${item.casoTitulo} · ${frase}`,
      'termino',
    )
    enviados.push({ id: item.id, tipo: ultimo ? '24h' : '3d', titulo: item.titulo })
  }

  return { enviados, errores }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    if (rolDelToken(req) !== 'service_role') {
      return new Response(JSON.stringify({ success: false, error: 'No autorizado' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    if (!serviceKey) throw new Error('Falta SUPABASE_SERVICE_ROLE_KEY')

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })

    const ahora = new Date()
    const limite = new Date(ahora.getTime() + MS_3D)
    const { data: filas, error } = await admin
      .from('audiencias')
      .select('id, case_id, titulo, descripcion, fecha_hora, lugar, juzgado, tipo, estado, notas, aviso_3d_para, aviso_24h_para, cases(titulo, numero_radicado, abogado_id, client_id, clients(nombre, apellido, correo))')
      .gt('fecha_hora', ahora.toISOString())
      .lte('fecha_hora', limite.toISOString())
      .in('estado', ['programada', 'aplazada'])
      .order('fecha_hora', { ascending: true })

    if (error) throw new Error('Error al leer audiencias: ' + error.message)

    const apiKey = Deno.env.get('RESEND_API_KEY')
    if (!apiKey) throw new Error('Falta RESEND_API_KEY en los secretos de Supabase')
    const from = Deno.env.get('RESEND_FROM') || 'SAR Consultores Integrales <onboarding@resend.dev>'
    const logo = LOGO_SAR_PNG_BASE64 || null
    const logoSrc = logo
      ? 'cid:logo-sar'
      : (Deno.env.get('EMAIL_LOGO_URL') || 'https://portal-abogadossar.vercel.app/logo-sar.png')
    const idsAbogado = [...new Set((filas || []).map((aud) => {
      const caso = Array.isArray(aud.cases) ? aud.cases[0] : aud.cases
      return caso?.abogado_id || null
    }).filter((id): id is string => !!id))]
    const correoPorAbogado = new Map<string, string>()
    if (idsAbogado.length) {
      const { data: abogados } = await admin
        .from('users')
        .select('id, email')
        .in('id', idsAbogado)
      for (const abogado of abogados || []) {
        if (abogado?.id && abogado.email) correoPorAbogado.set(abogado.id, abogado.email)
      }
    }

    const enviados: { id: string; tipo: string; titulo: string }[] = []
    const errores: { id: string; error: string }[] = []

    for (const aud of filas || []) {
      const inicio = new Date(aud.fecha_hora)
      const falta = inicio.getTime() - ahora.getTime()
      if (!Number.isFinite(falta) || falta <= 0) continue

      const dentro24 = falta <= MS_24H
      const ya24 = mismaMarca(aud.aviso_24h_para, aud.fecha_hora)
      const ya3 = mismaMarca(aud.aviso_3d_para, aud.fecha_hora)
      const tipo = dentro24 ? '24h' : '3d'
      if (dentro24 && ya24) continue
      if (!dentro24 && ya3) continue

      const caso = Array.isArray(aud.cases) ? aud.cases[0] : aud.cases
      const correos = [...CORREOS_AVISO_AUDIENCIA]
      agregarCorreo(correos, caso?.abogado_id ? correoPorAbogado.get(caso.abogado_id) : null)
      const clienteRel = Array.isArray(caso?.clients) ? caso.clients[0] : caso?.clients
      const cliente = `${clienteRel?.nombre || ''} ${clienteRel?.apellido || ''}`.trim()
      const tituloCaso = caso?.titulo || 'Caso'
      const radicado = caso?.numero_radicado || ''
      const lugar = [aud.juzgado, aud.lugar].filter(Boolean).join(' · ')
      const cuando = fechaHoraBogota(aud.fecha_hora)
      const modalidad = aud.tipo === 'virtual' ? 'Virtual' : 'Presencial'
      const tituloAviso = dentro24
        ? 'Audiencia en menos de 24 horas'
        : 'Audiencia en los próximos 3 días'
      const intro = dentro24
        ? 'Falta menos de 24 horas para esta audiencia.'
        : 'Faltan 3 días o menos para esta audiencia.'

      const detalle = [
        `Caso: ${tituloCaso}`,
        radicado ? `Radicado: ${radicado}` : '',
        cliente ? `Cliente: ${cliente}` : '',
        `Fecha: ${cuando}`,
        lugar ? `Lugar: ${lugar}` : '',
        `Modalidad: ${modalidad}`,
        aud.descripcion ? `Detalle: ${aud.descripcion}` : '',
        aud.notas ? `Notas: ${aud.notas}` : '',
      ].filter(Boolean).join('\n')

      const ics = citaIcs({
        id: aud.id,
        titulo: `${aud.titulo || 'Audiencia'} — ${tituloCaso}`,
        descripcion: detalle,
        lugar,
        inicio,
        asistentes: correos,
      })

      const filasHtml = [
        fila('Proceso', escapeHtml(radicado ? `${tituloCaso} / ${radicado}` : tituloCaso)),
        fila('Audiencia', escapeHtml(aud.titulo || 'Audiencia')),
        fila('Fecha y hora', escapeHtml(cuando)),
        fila('Lugar', escapeHtml(lugar || 'Por confirmar')),
        fila('Modalidad', escapeHtml(modalidad)),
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
      attachments.push({
        filename: 'audiencia.ics',
        content: bytesToBase64(new TextEncoder().encode(ics)),
        content_type: 'text/calendar; charset=utf-8; method=REQUEST',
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
          subject: `${tituloAviso} — ${aud.titulo || 'Audiencia'} — ${tituloCaso}`,
          html: htmlAviso({ tituloAviso, intro, filas: filasHtml, logoSrc }),
          attachments,
        }),
      })

      if (!res.ok) {
        errores.push({ id: aud.id, error: await res.text() })
        continue
      }

      const correoCliente = correoRegistradoDelCliente(clienteRel?.correo)
      if (correoCliente) {
        const icsCliente = citaIcs({
          id: aud.id,
          titulo: `${aud.titulo || 'Audiencia'} — ${tituloCaso}`,
          descripcion: detalle,
          lugar,
          inicio,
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
            subject: `${tituloAviso} — ${aud.titulo || 'Audiencia'} — ${tituloCaso}`,
            html: htmlAviso({
              tituloAviso,
              intro,
              filas: filasHtml,
              logoSrc,
              nombre: clienteRel?.nombre || '',
            }),
            attachments: adjuntosCliente,
          }),
        })
        if (!resCliente.ok) {
          errores.push({ id: aud.id, error: 'Aviso interno enviado. El del cliente no: ' + await resCliente.text() })
        }
      }

      const marca: Record<string, string> = dentro24
        ? { aviso_24h_para: aud.fecha_hora, aviso_3d_para: aud.fecha_hora }
        : { aviso_3d_para: aud.fecha_hora }
      const { error: marcaError } = await admin.from('audiencias').update(marca).eq('id', aud.id)
      if (marcaError) {
        errores.push({ id: aud.id, error: 'Correo enviado, no se pudo marcar: ' + marcaError.message })
      }
      await avisarClienteEnCampana(
        admin,
        caso?.client_id,
        aud.case_id,
        tituloAviso,
        `${aud.titulo || 'Audiencia'} — ${tituloCaso} · ${cuando}`,
        'audiencia',
      )
      enviados.push({ id: aud.id, tipo, titulo: aud.titulo || 'Audiencia' })
    }

    let terminos: { enviados: { id: string; tipo: string; titulo: string }[]; errores: { id: string; error: string }[] } = {
      enviados: [],
      errores: [],
    }
    try {
      terminos = await revisarTerminos(admin, apiKey, from, logoSrc, logo)
    } catch (error) {
      terminos.errores.push({ id: 'terminos', error: error?.message || 'Error al revisar términos' })
    }

    return new Response(JSON.stringify({ success: true, enviados, errores, terminos }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (error) {
    const message = error?.message || 'Error al revisar audiencias'
    console.error('avisos-audiencias', message)
    return new Response(JSON.stringify({ success: false, error: message }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
