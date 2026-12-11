import { useState, useEffect, useMemo } from 'react'
import { supabase } from '../supabase'
import { Download, Calendar, Mail } from 'lucide-react'
import html2pdf from 'html2pdf.js'
import { CONTACTO_DESPACHO, lineaContactoDespacho } from '../lib/contactoDespacho'
import { notificarActuacionCliente, notificarInformeCliente } from '../lib/notifyDocument'
import { insertarDocumento } from '../lib/documentos'

const statusLabel = {
  activo: 'Activo',
  en_proceso: 'En trámite',
  audiencia: 'En etapa de audiencia',
  cerrado: 'Cerrado',
  ganado: 'Favorable',
  perdido: 'Cerrado',
}

function logoSobreBlanco(src) {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        resolve(src)
        return
      }
      ctx.drawImage(img, 0, 0)
      const frame = ctx.getImageData(0, 0, canvas.width, canvas.height)
      const px = frame.data
      for (let i = 0; i < px.length; i += 4) {
        if (px[i] < 36 && px[i + 1] < 36 && px[i + 2] < 36) px[i + 3] = 0
      }
      ctx.putImageData(frame, 0, 0)
      resolve(canvas.toDataURL('image/png'))
    }
    img.onerror = () => resolve(src)
    img.src = src
  })
}

function nombreCompleto(u) {
  if (!u) return null
  return `${u.nombre || ''} ${u.apellido || ''}`.trim() || null
}

function instante(valor) {
  if (!valor) return null
  const texto = String(valor).trim()
  if (!texto) return null
  if (texto.length <= 10) {
    const dia = new Date(`${texto}T12:00:00`)
    return Number.isNaN(dia.getTime()) ? null : dia
  }
  const conZona = /[zZ]|[+-]\d{2}:?\d{2}$/.test(texto)
    ? texto
    : `${texto.replace(' ', 'T')}Z`
  const d = new Date(conZona)
  return Number.isNaN(d.getTime()) ? null : d
}

function formatearFecha(valor) {
  const d = instante(valor)
  if (!d) return null
  const texto = String(valor).trim()
  if (texto.length <= 10) {
    return d.toLocaleDateString('es-CO', { timeZone: 'America/Bogota' })
  }
  return d.toLocaleString('es-CO', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'America/Bogota',
  })
}

const tipoActuacion = {
  actuacion: 'Actuación',
  audiencia: 'Audiencia',
  notificacion: 'Notificación',
  decision: 'Decisión',
  otro: 'Actuación',
}

function frasesSituacionDe(casoData, entradas) {
  const cerrado = ['cerrado', 'ganado', 'perdido'].includes(casoData?.status)
  const estado = cerrado
    ? (casoData.status === 'ganado'
      ? 'El proceso culminó con resultado favorable.'
      : 'El proceso se encuentra cerrado.')
    : 'El proceso se encuentra en trámite.'

  const ultima = [...entradas].reverse().find((e) => formatearFecha(e.fecha)) || entradas[entradas.length - 1] || null
  const fecha = ultima ? formatearFecha(ultima.fecha) : null
  const ultimaTexto = ultima
    ? `Al ${fecha || 'la fecha más reciente'}, ${ultima.etiqueta}: ${ultima.titulo}`
    : null

  return { estado, ultima: ultimaTexto }
}

function tiempoEntrada(valor) {
  const d = instante(valor)
  return d ? d.getTime() : null
}

function notasPropiasEtapa(etapa) {
  const notas = (etapa.notas || '').trim()
  if (!notas) return ''
  const rel = etapa.template_stages
  const plantilla = (Array.isArray(rel) ? rel[0]?.descripcion : rel?.descripcion || '').trim()
  if (plantilla && notas === plantilla) return ''
  return notas
}

function entradasDelCaso(eventos, tareasLista, etapasLista, audienciasPasadas, documentos = []) {
  const nombreEtapa = {}
  etapasLista.forEach((e) => {
    nombreEtapa[e.id] = e.nombre
  })
  const items = []

  etapasLista.forEach((e) => {
    const nombre = (e.nombre || '').trim()
    const notas = notasPropiasEtapa(e)
    if (!nombre || !notas) return
    const cuando = e.notas_en || e.creado_en || null
    items.push({
      id: `nota-${e.id}`,
      fecha: cuando,
      subida: cuando,
      orden: e.orden ?? 0,
      titulo: notas,
      etiqueta: `Nota · ${nombre}`,
    })
  })

  eventos.forEach((e) => {
    const titulo = (e.descripcion || '').trim()
    if (!titulo) return
    items.push({
      id: `evt-${e.id}`,
      fecha: e.creado_en || null,
      subida: e.creado_en || null,
      orden: 0,
      titulo,
      etiqueta: tipoActuacion[e.tipo] || 'Actuación',
    })
  })

  tareasLista.forEach((t) => {
    const titulo = (t.titulo || '').trim()
    if (!titulo) return
    items.push({
      id: `task-${t.id}`,
      fecha: t.creado_en || null,
      subida: t.creado_en || null,
      orden: 0,
      titulo,
      etiqueta: (t.stage_id && nombreEtapa[t.stage_id]) || 'Tarea',
    })
  })

  documentos.forEach((doc) => {
    const titulo = (doc.nombre || '').trim()
    if (!titulo) return
    const etapa = doc.stage_id ? nombreEtapa[doc.stage_id] : ''
    items.push({
      id: `doc-${doc.id}`,
      fecha: doc.creado_en || null,
      subida: doc.creado_en || null,
      orden: 1,
      titulo,
      etiqueta: etapa ? `Archivo · ${etapa}` : 'Archivo',
    })
  })

  audienciasPasadas.forEach((a) => {
    const cuando = a.creado_en || a.fecha_hora || null
    const cita = a.fecha_hora ? formatearFecha(a.fecha_hora) : ''
    const titulo = [a.titulo, cita ? `Cita ${cita}` : '', a.lugar].filter(Boolean).join(' · ')
    if (!titulo) return
    items.push({
      id: `aud-${a.id}`,
      fecha: cuando,
      subida: cuando,
      orden: 0,
      titulo,
      etiqueta: 'Audiencia',
    })
  })

  return items.sort((a, b) => {
    const ta = tiempoEntrada(a.subida)
    const tb = tiempoEntrada(b.subida)
    if (ta == null && tb == null) return (a.orden ?? 0) - (b.orden ?? 0)
    if (ta == null) return 1
    if (tb == null) return -1
    if (ta !== tb) return ta - tb
    return (a.orden ?? 0) - (b.orden ?? 0)
  })
}

export default function InformeCliente({ casoId, autorId = null, onClose }) {
  const [caso, setCaso] = useState(null)
  const [etapas, setEtapas] = useState([])
  const [tareas, setTareas] = useState([])
  const [actuaciones, setActuaciones] = useState([])
  const [audienciasHechas, setAudienciasHechas] = useState([])
  const [proximaAudiencia, setProximaAudiencia] = useState(null)
  const [opciones, setOpciones] = useState(null)
  const [loading, setLoading] = useState(true)
  const [generandoPdf, setGenerandoPdf] = useState(false)
  const [enviandoPdf, setEnviandoPdf] = useState(false)
  const [destino, setDestino] = useState('cliente')
  const [logoSrc, setLogoSrc] = useState('/logo-sar.png')
  const [docsCaso, setDocsCaso] = useState([])
  const [incluirEtapa, setIncluirEtapa] = useState(false)
  const [etapaEnvioId, setEtapaEnvioId] = useState('')
  const [docsMarcados, setDocsMarcados] = useState({})

  const fetchDatos = async () => {
    setLoading(true)
    const ahora = new Date().toISOString()

    let casoData = null
    const full = await supabase
      .from('cases')
      .select('*, clients(nombre, apellido, correo), users!abogado_id(nombre, apellido, email), juzgados(nombre, ciudad)')
      .eq('id', casoId)
      .single()

    if (full.error) {
      const fallback = await supabase
        .from('cases')
        .select('*, clients(nombre, apellido)')
        .eq('id', casoId)
        .single()
      casoData = fallback.data
    } else {
      casoData = full.data
    }

    const [{ data: etapasData }, { data: tareasData }, { data: eventosData }, { data: auds }, { data: docsData }] = await Promise.all([
      (async () => {
        const conPlantilla = await supabase
          .from('case_stages')
          .select('*, template_stages(descripcion)')
          .eq('case_id', casoId)
          .order('orden', { ascending: true })
        if (!conPlantilla.error) return conPlantilla
        return supabase
          .from('case_stages')
          .select('*')
          .eq('case_id', casoId)
          .order('orden', { ascending: true })
      })(),
      supabase
        .from('tasks')
        .select('id, titulo, completado, stage_id, creado_en, fecha_completado')
        .eq('case_id', casoId)
        .order('creado_en', { ascending: true }),
      supabase
        .from('events')
        .select('id, descripcion, tipo, creado_en')
        .eq('case_id', casoId)
        .order('creado_en', { ascending: false }),
      supabase
        .from('audiencias')
        .select('id, titulo, fecha_hora, lugar, estado, creado_en')
        .eq('case_id', casoId)
        .neq('estado', 'cancelada')
        .order('fecha_hora', { ascending: true }),
      supabase
        .from('documents')
        .select('id, nombre, stage_id, task_id, creado_en')
        .eq('case_id', casoId)
        .order('creado_en', { ascending: true }),
    ])

    const etapasLista = etapasData || []
    const tareasLista = tareasData || []
    const eventosLista = eventosData || []
    const todasAud = auds || []
    const audiencia = todasAud.find((a) => a.fecha_hora >= ahora) || null
    const entradasIni = entradasDelCaso(eventosLista, tareasLista, etapasLista, todasAud, docsData || [])
    const frasesIni = frasesSituacionDe(casoData, entradasIni)

    setCaso(casoData)
    setEtapas(etapasLista)
    setTareas(tareasLista)
    setActuaciones(eventosLista)
    setAudienciasHechas(todasAud)
    setProximaAudiencia(audiencia)
    setDocsCaso(docsData || [])
    setOpciones({
      descripcion: !!(casoData?.descripcion || '').trim(),
      situacion: true,
      situacionPartes: {
        estado: true,
        ultima: !!frasesIni.ultima,
      },
      avance: true,
      cronologia: entradasIni.length > 0,
      cronologiaIds: Object.fromEntries(entradasIni.map((e) => [e.id, true])),
      audiencia: !!audiencia,
    })
    setLoading(false)
  }

  useEffect(() => {
    if (casoId) fetchDatos()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [casoId])

  useEffect(() => {
    let vigente = true
    logoSobreBlanco('/logo-sar.png').then((src) => {
      if (vigente) setLogoSrc(src)
    })
    return () => { vigente = false }
  }, [])

  const tareasPorEtapa = useMemo(() => {
    const map = {}
    tareas.forEach((t) => {
      if (!t.stage_id) return
      if (!map[t.stage_id]) map[t.stage_id] = []
      map[t.stage_id].push(t)
    })
    return map
  }, [tareas])

  const resumen = useMemo(() => {
    const completadas = etapas.filter(e => e.estado === 'completado')
    const enCurso = etapas.find(e => e.estado === 'en_proceso')
    const omitidas = etapas.filter(e => e.estado === 'omitido').length
    const relevantes = etapas.length - omitidas
    const progreso = relevantes > 0
      ? Math.round((completadas.length / relevantes) * 100)
      : 0

    const tareasEtapaActual = enCurso ? (tareasPorEtapa[enCurso.id] || []) : []
    const tareaActual =
      tareasEtapaActual.find(t => !t.completado) ||
      (tareasEtapaActual.length > 0 ? tareasEtapaActual[tareasEtapaActual.length - 1] : null)

    let situacion = 'El proceso se encuentra en gestión inicial por el despacho.'
    if (['cerrado', 'ganado', 'perdido'].includes(caso?.status)) {
      situacion = caso.status === 'ganado'
        ? 'El proceso culminó con resultado favorable.'
        : 'El proceso se encuentra cerrado.'
    } else if (enCurso) {
      situacion = tareaActual
        ? `El proceso se encuentra actualmente en la etapa: ${enCurso.nombre}. Tarea en curso: ${tareaActual.titulo}.`
        : `El proceso se encuentra actualmente en: ${enCurso.nombre}.`
    } else if (completadas.length > 0) {
      const ultima = completadas[completadas.length - 1]
      const tareasUltima = tareasPorEtapa[ultima.id] || []
      const ultimaTarea = tareasUltima.length > 0 ? tareasUltima[tareasUltima.length - 1] : null
      situacion = ultimaTarea
        ? `La etapa más reciente culminada es: ${ultima.nombre}. Última tarea: ${ultimaTarea.titulo}. El despacho continúa con el trámite correspondiente.`
        : `La etapa más reciente culminada es: ${ultima.nombre}. El despacho continúa con el trámite correspondiente.`
    }

    return { completadas, enCurso, progreso, situacion, tareaActual }
  }, [etapas, caso?.status, tareasPorEtapa])

  const entradas = useMemo(
    () => entradasDelCaso(actuaciones, tareas, etapas, audienciasHechas, docsCaso),
    [actuaciones, tareas, etapas, audienciasHechas, docsCaso]
  )

  const entradasVisibles = useMemo(() => {
    if (!opciones?.cronologia) return []
    return entradas.filter((e) => opciones.cronologiaIds?.[e.id])
  }, [entradas, opciones])

  const entradasSituacion = useMemo(() => {
    if (opciones?.cronologia && entradasVisibles.length) return entradasVisibles
    return entradas
  }, [opciones?.cronologia, entradasVisibles, entradas])

  const frasesSituacion = useMemo(
    () => frasesSituacionDe(caso, entradasSituacion),
    [caso, entradasSituacion]
  )

  if (loading || !opciones) {
    return (
      <div style={styles.overlay}>
        <div style={styles.modal}>
          <p style={styles.loading}>Preparando informe...</p>
        </div>
      </div>
    )
  }

  if (!caso) return null

  const cliente = caso.clients
  const abogado = nombreCompleto(caso.users)
  const juzgado = caso.juzgados?.nombre
    ? `${caso.juzgados.nombre}${caso.juzgados.ciudad ? ` (${caso.juzgados.ciudad})` : ''}`
    : null

  const ocupadoPdf = generandoPdf || enviandoPdf

  const blobABase64 = (blob) => new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const texto = String(reader.result || '')
      const corte = texto.indexOf(',')
      resolve(corte >= 0 ? texto.slice(corte + 1) : texto)
    }
    reader.onerror = () => reject(reader.error || new Error('No se pudo leer el PDF'))
    reader.readAsDataURL(blob)
  })

  const crearPdfInforme = async () => {
    const fuente = document.getElementById('informe-cliente-contenido')
    if (!fuente) return null

    const clone = fuente.cloneNode(true)
    clone.querySelectorAll('.no-print, .pdf-omit').forEach((el) => el.remove())
    clone.querySelectorAll('.print-only').forEach((el) => {
      el.style.display = 'block'
    })
    clone.style.maxHeight = 'none'
    clone.style.overflow = 'visible'
    clone.style.boxShadow = 'none'
    clone.style.borderRadius = '0'
    clone.style.width = '720px'
    clone.style.padding = '28px'
    clone.style.background = '#fff'
    clone.style.margin = '0'

    const wrap = document.createElement('div')
    wrap.style.cssText = 'position:fixed;left:-10000px;top:0;width:720px;background:#fff;z-index:-1;'
    wrap.appendChild(clone)
    document.body.appendChild(wrap)

    await Promise.all([...clone.querySelectorAll('img')].map((img) => {
      if (img.complete && img.naturalWidth > 0) return null
      return new Promise((resolve) => {
        img.onload = () => resolve()
        img.onerror = () => resolve()
      })
    }))

    try {
      const clienteNombre = cliente
        ? `${cliente.nombre || ''} ${cliente.apellido || ''}`.trim()
        : 'Cliente'
      const archivo = `Informe_${clienteNombre.replace(/[^\wáéíóúñÁÉÍÓÚÑ\s-]/gi, '').trim().replace(/\s+/g, '_') || 'cliente'}.pdf`

      const fechaGen = new Date().toLocaleString('es-CO')
      const pie1 = `Informe generado el ${fechaGen} — ${CONTACTO_DESPACHO.nombre}`
      const pie2 = 'Documento confidencial. Uso exclusivo del cliente y del despacho.'
      const pie3 = lineaContactoDespacho()

      const worker = html2pdf()
        .set({
          margin: [12, 12, 34, 12],
          filename: archivo,
          image: { type: 'jpeg', quality: 0.98 },
          html2canvas: { scale: 2, useCORS: true, logging: false, backgroundColor: '#ffffff' },
          jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
          pagebreak: { mode: ['css', 'legacy'], avoid: ['.bloque-print', '.aud-box-print', '.crono-row-print'] },
        })
        .from(clone)

      const pdf = await worker.toPdf().get('pdf')
      const total = pdf.internal.getNumberOfPages()
      const pageW = pdf.internal.pageSize.getWidth()
      const pageH = pdf.internal.pageSize.getHeight()
      const pieAlto = 24

      for (let i = 1; i <= total; i++) {
        pdf.setPage(i)
        pdf.setFillColor(255, 255, 255)
        pdf.rect(0, pageH - pieAlto, pageW, pieAlto, 'F')

        pdf.setDrawColor(210, 210, 210)
        pdf.setLineWidth(0.25)
        pdf.line(12, pageH - 20, pageW - 12, pageH - 20)
        pdf.setFont('helvetica', 'normal')
        pdf.setFontSize(7.5)
        pdf.setTextColor(99, 110, 114)
        pdf.text(pie1, pageW / 2, pageH - 15, { align: 'center' })
        pdf.text(pie2, pageW / 2, pageH - 10.5, { align: 'center' })
        pdf.setFontSize(7)
        pdf.setTextColor(26, 26, 46)
        pdf.text(pie3, pageW / 2, pageH - 6, { align: 'center' })
        pdf.setTextColor(150, 150, 150)
        pdf.text(`${i} / ${total}`, pageW - 12, pageH - 6, { align: 'right' })
      }

      const blob = pdf.output('blob')
      return { archivo, blob }
    } finally {
      document.body.removeChild(wrap)
    }
  }

  const descargarPdf = async () => {
    if (ocupadoPdf) return
    setGenerandoPdf(true)
    try {
      const listo = await crearPdfInforme()
      if (!listo) return
      const url = URL.createObjectURL(listo.blob)
      const enlace = document.createElement('a')
      enlace.href = url
      enlace.download = listo.archivo
      enlace.click()
      URL.revokeObjectURL(url)
    } catch (e) {
      alert('No se pudo generar el PDF: ' + (e.message || e))
    } finally {
      setGenerandoPdf(false)
    }
  }

  const enviarPdf = async () => {
    if (ocupadoPdf) return
    const clienteRel = Array.isArray(caso?.clients) ? caso.clients[0] : caso?.clients
    const abogadoRel = Array.isArray(caso?.users) ? caso.users[0] : caso?.users
    const nombreCliente = nombreCompleto(clienteRel) || 'el cliente'
    const nombreAbogado = nombreCompleto(abogadoRel)
    if (destino === 'abogado' && !caso?.abogado_id) {
      alert('Este proceso no tiene un abogado asignado.')
      return
    }
    let stageId = null
    let documentIds = []
    let nombreEtapa = ''
    if (incluirEtapa) {
      const etapa = etapas.find((e) => e.id === etapaEnvioId)
      if (!etapa) {
        alert('Elige la etapa que quieres incluir en el mismo correo.')
        return
      }
      const deLaEtapa = docsCaso.filter((d) => d.stage_id === etapa.id)
      documentIds = deLaEtapa.filter((d) => docsMarcados[d.id]).map((d) => d.id)
      if (deLaEtapa.length && !documentIds.length) {
        alert('Marca al menos un documento de la etapa, o desactiva “Incluir una etapa”.')
        return
      }
      stageId = etapa.id
      nombreEtapa = etapa.nombre || 'la etapa'
    }
    const quien = destino === 'abogado'
      ? `al abogado asignado${nombreAbogado ? ` (${nombreAbogado})` : ''}`
      : `al cliente (${nombreCliente})`
    const extra = stageId
      ? ` y la etapa «${nombreEtapa}»${documentIds.length ? ` con ${documentIds.length} documento${documentIds.length === 1 ? '' : 's'}` : ''}`
      : ''
    const sigue = window.confirm(
      stageId
        ? `Se enviará ${quien} un solo correo con el informe${extra}.`
        : `Se enviará ${quien} el PDF tal como está en la vista previa.`
    )
    if (!sigue) return
    setEnviandoPdf(true)
    try {
      const listo = await crearPdfInforme()
      if (!listo) return
      if (listo.blob.size > 8 * 1024 * 1024) {
        alert('El PDF es demasiado grande para enviarlo por correo.')
        return
      }
      const pdfBase64 = await blobABase64(listo.blob)
      let res
      try {
        res = await notificarInformeCliente({
          caseId: casoId,
          pdfBase64,
          nombre: listo.archivo,
          destinatario: destino,
          stageId,
          documentIds,
        })
      } catch (e) {
        const msg = e?.message || String(e)
        if (stageId || !/documento|nota o una tarea/i.test(msg)) throw e
        res = await enviarInformeComoDocumento(listo)
      }
      const nAdj = res.attached_count || 1
      const omitidos = res.omitted?.length ? `\nNo se adjuntaron por tamaño: ${res.omitted.join(', ')}.` : ''
      alert(
        stageId
          ? `Un solo correo enviado a ${res.sent_to} con el informe${nAdj > 1 ? ` y ${nAdj - 1} documento${nAdj - 1 === 1 ? '' : 's'} de la etapa` : ''}.${omitidos}`
          : `Informe enviado a ${res.sent_to}.`
      )
    } catch (e) {
      alert('No se pudo enviar el informe: ' + (e.message || e))
    } finally {
      setEnviandoPdf(false)
    }
  }

  const enviarInformeComoDocumento = async (listo) => {
    const path = `${casoId}/informes/${Date.now()}_${listo.archivo}`
    const { error: upErr } = await supabase.storage.from('documentos').upload(path, listo.blob, {
      contentType: 'application/pdf',
    })
    if (upErr) throw new Error(upErr.message)

    const { data, error: dbErr } = await insertarDocumento({
      case_id: casoId,
      nombre: listo.archivo,
      tipo_documento: 'application/pdf',
      url: path,
      creado_por: autorId,
    })
    let doc = Array.isArray(data) ? data[0] : data
    if (dbErr || !doc?.id) {
      const { data: hallado } = await supabase
        .from('documents')
        .select('id')
        .eq('case_id', casoId)
        .eq('url', path)
        .maybeSingle()
      doc = hallado
    }
    if (dbErr && !doc?.id) {
      await supabase.storage.from('documentos').remove([path])
      throw new Error(dbErr.message)
    }
    if (!doc?.id) {
      await supabase.storage.from('documentos').remove([path])
      throw new Error('No se pudo registrar el PDF para enviarlo.')
    }

    try {
      return await notificarActuacionCliente({
        caseId: casoId,
        documentIds: [doc.id],
        nota: 'Se adjunta el informe de avance del proceso.',
        destinatario: destino,
      })
    } finally {
      await supabase.from('documents').delete().eq('id', doc.id)
      await supabase.storage.from('documentos').remove([path])
    }
  }

  const patchOpciones = (partial) => setOpciones((prev) => ({ ...prev, ...partial }))

  const toggleCronologia = () => {
    setOpciones((prev) => {
      if (prev.cronologia) return { ...prev, cronologia: false }
      const alguna = Object.values(prev.cronologiaIds || {}).some(Boolean)
      if (alguna) return { ...prev, cronologia: true }
      return {
        ...prev,
        cronologia: true,
        cronologiaIds: Object.fromEntries(entradas.map((e) => [e.id, true])),
      }
    })
  }

  const toggleEntrada = (id) => {
    setOpciones((prev) => ({
      ...prev,
      cronologiaIds: { ...prev.cronologiaIds, [id]: !prev.cronologiaIds[id] },
    }))
  }

  const toggleSituacion = () => {
    setOpciones((prev) => {
      if (prev.situacion) return { ...prev, situacion: false }
      const alguna = Object.values(prev.situacionPartes || {}).some(Boolean)
      if (alguna) return { ...prev, situacion: true }
      return {
        ...prev,
        situacion: true,
        situacionPartes: {
          estado: true,
          ultima: !!frasesSituacion.ultima,
        },
      }
    })
  }

  const toggleParteSituacion = (clave) => {
    setOpciones((prev) => ({
      ...prev,
      situacionPartes: { ...prev.situacionPartes, [clave]: !prev.situacionPartes[clave] },
    }))
  }

  const entradasMarcadas = Object.values(opciones.cronologiaIds || {}).filter(Boolean).length
  const docsDeEtapa = etapaEnvioId ? docsCaso.filter((d) => d.stage_id === etapaEnvioId) : []
  const hayDescripcion = !!(caso.descripcion || '').trim()
  const textoSituacion = [
    opciones.situacionPartes?.estado ? frasesSituacion.estado : null,
    opciones.situacionPartes?.ultima ? frasesSituacion.ultima : null,
  ].filter(Boolean).join(' ')

  return (
    <div style={styles.overlay}>
      <div style={styles.shell}>
        <div style={styles.shellHeader}>
          <div>
            <h2 style={styles.shellTitulo}>Armar informe</h2>
            <p style={styles.shellSub}>
              Elige qué verá el cliente. Los datos del caso siempre van. Puedes adjuntar una etapa en el mismo correo.
            </p>
          </div>
          <div style={styles.headerBtns}>
            <button
              style={{
                ...styles.btnImprimir,
                backgroundColor: '#c9a84c',
                color: '#1a1a2e',
                opacity: ocupadoPdf ? 0.7 : 1,
              }}
              onClick={descargarPdf}
              disabled={ocupadoPdf}
              title="Descarga el informe en PDF sin encabezados del navegador."
            >
              <Download size={16} /> {generandoPdf ? 'Generando PDF...' : 'Descargar PDF'}
            </button>
            <select
              style={styles.selectDestino}
              value={destino}
              onChange={e => setDestino(e.target.value)}
              disabled={ocupadoPdf}
              title="A quién se envía el informe"
            >
              <option value="cliente">Al cliente</option>
              <option value="abogado">Al abogado</option>
            </select>
            <button
              type="button"
              style={{ ...styles.btnEnviar, opacity: ocupadoPdf ? 0.7 : 1 }}
              onClick={enviarPdf}
              disabled={ocupadoPdf}
              title={incluirEtapa
                ? 'Envía el informe y la etapa en un solo correo.'
                : (destino === 'abogado' ? 'Envía el PDF al abogado asignado.' : 'Envía el PDF al correo del cliente.')}
            >
              <Mail size={16} /> {enviandoPdf ? 'Enviando...' : 'Enviar'}
            </button>
            <button style={styles.btnCerrarClaro} onClick={onClose} type="button">✕</button>
          </div>
        </div>

        <div className="informe-shell-body" style={{ flex: 1, minHeight: 0 }}>
          <aside className="informe-panel" style={styles.panel}>
            <p style={styles.panelNota}>
              Los datos del caso se incluyen siempre.
            </p>

            <label style={{ ...styles.checkRow, opacity: hayDescripcion ? 1 : 0.55 }}>
              <input
                type="checkbox"
                checked={opciones.descripcion && hayDescripcion}
                disabled={!hayDescripcion}
                onChange={() => patchOpciones({ descripcion: !opciones.descripcion })}
              />
              <span>
                <strong>Descripción</strong>
                {!hayDescripcion && <span style={styles.checkHint}>Este caso no tiene descripción</span>}
              </span>
            </label>

            <div style={styles.grupo}>
              <label style={styles.grupoCabeza}>
                <input
                  type="checkbox"
                  checked={opciones.situacion}
                  onChange={toggleSituacion}
                />
                <span>
                  <strong>Situación actual</strong>
                  <span style={styles.checkHint}>Según la fecha más reciente</span>
                </span>
              </label>
              {opciones.situacion && (
                <div style={styles.grupoCuerpo}>
                  <label style={styles.parteOpcion}>
                    <input
                      type="checkbox"
                      checked={!!opciones.situacionPartes.estado}
                      onChange={() => toggleParteSituacion('estado')}
                    />
                    <span style={{ minWidth: 0, flex: 1 }}>
                      <span style={styles.actCheckTexto}>Estado del proceso</span>
                      <span style={styles.radioFecha}>{frasesSituacion.estado}</span>
                    </span>
                  </label>
                  {frasesSituacion.ultima && (
                    <label style={styles.parteOpcion}>
                      <input
                        type="checkbox"
                        checked={!!opciones.situacionPartes.ultima}
                        onChange={() => toggleParteSituacion('ultima')}
                      />
                      <span style={{ minWidth: 0, flex: 1 }}>
                        <span style={styles.actCheckTexto}>Última fecha</span>
                        <span style={styles.radioFecha}>{frasesSituacion.ultima}</span>
                      </span>
                    </label>
                  )}
                </div>
              )}
            </div>

            <label style={styles.checkRow}>
              <input
                type="checkbox"
                checked={opciones.avance}
                onChange={() => patchOpciones({ avance: !opciones.avance })}
              />
              <span><strong>Avance del proceso</strong></span>
            </label>

            <div style={{ ...styles.grupo, opacity: entradas.length ? 1 : 0.55 }}>
              <label style={styles.grupoCabeza}>
                <input
                  type="checkbox"
                  checked={opciones.cronologia && entradas.length > 0}
                  disabled={entradas.length === 0}
                  onChange={toggleCronologia}
                />
                <span>
                  <strong>Actuaciones del proceso</strong>
                  <span style={styles.checkHint}>
                    {entradas.length === 0
                      ? 'Todavía no hay actuaciones con fecha'
                      : `${entradasMarcadas} de ${entradas.length} · cada movimiento queda debajo del anterior`}
                  </span>
                </span>
              </label>
              {opciones.cronologia && entradas.length > 0 && (
                <div style={styles.grupoCuerpo}>
                  {entradas.map((entrada) => (
                    <label key={entrada.id} style={styles.entradaOpcion}>
                      <input
                        type="checkbox"
                        checked={!!opciones.cronologiaIds[entrada.id]}
                        onChange={() => toggleEntrada(entrada.id)}
                      />
                      <span style={{ minWidth: 0, flex: 1 }}>
                        <span style={styles.entradaFecha}>
                          {formatearFecha(entrada.fecha) || 'Sin fecha'} · {entrada.etiqueta}
                        </span>
                        <span style={styles.actCheckTexto}>{entrada.titulo}</span>
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            <label style={{ ...styles.checkRow, opacity: proximaAudiencia ? 1 : 0.55 }}>
              <input
                type="checkbox"
                checked={opciones.audiencia && !!proximaAudiencia}
                disabled={!proximaAudiencia}
                onChange={() => patchOpciones({ audiencia: !opciones.audiencia })}
              />
              <span>
                <strong>Próxima audiencia</strong>
                {!proximaAudiencia && <span style={styles.checkHint}>No hay audiencia próxima</span>}
              </span>
            </label>

            <div style={styles.grupo}>
              <label style={styles.grupoCabeza}>
                <input
                  type="checkbox"
                  checked={incluirEtapa}
                  onChange={() => {
                    setIncluirEtapa((prev) => {
                      if (prev) {
                        setEtapaEnvioId('')
                        setDocsMarcados({})
                      }
                      return !prev
                    })
                  }}
                />
                <span>
                  <strong>Incluir una etapa en el mismo correo</strong>
                  <span style={styles.checkHint}>
                    El informe y el PDF de la etapa salen juntos, en un solo envío.
                  </span>
                </span>
              </label>
              {incluirEtapa && (
                <div style={styles.grupoCuerpo}>
                  <select
                    style={styles.selectEtapa}
                    value={etapaEnvioId}
                    onChange={(e) => {
                      const id = e.target.value
                      setEtapaEnvioId(id)
                      const marcados = {}
                      docsCaso.filter((d) => d.stage_id === id).forEach((d) => { marcados[d.id] = true })
                      setDocsMarcados(marcados)
                    }}
                  >
                    <option value="">Elige la etapa</option>
                    {etapas.map((etapa) => (
                      <option key={etapa.id} value={etapa.id}>{etapa.nombre}</option>
                    ))}
                  </select>
                  {etapaEnvioId && docsDeEtapa.length === 0 && (
                    <span style={styles.checkHint}>Esta etapa no tiene documentos. El correo igual nombrará la etapa junto al informe.</span>
                  )}
                  {docsDeEtapa.map((doc) => (
                    <label key={doc.id} style={styles.entradaOpcion}>
                      <input
                        type="checkbox"
                        checked={!!docsMarcados[doc.id]}
                        onChange={() => setDocsMarcados((prev) => ({ ...prev, [doc.id]: !prev[doc.id] }))}
                      />
                      <span style={styles.actCheckTexto}>{doc.nombre}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          </aside>

          <div className="informe-preview-wrap" style={styles.previewWrap}>
            <p style={styles.previewLabel}>Vista previa</p>
            <div style={styles.preview} className="informe-cliente-print" id="informe-cliente-contenido">
        <div style={styles.printHeader}>
          <img src={logoSrc} alt="SAR Consultores Integrales" style={styles.printLogo} />
          <div>
            <p style={styles.printBrand}>SAR Consultores Integrales</p>
            <h2 style={styles.titulo}>Informe de avance del proceso</h2>
            <p style={styles.subtitulo}>Documento confidencial para el cliente</p>
          </div>
        </div>

        <div style={styles.infoCaso} className="bloque-print">
          <div style={styles.infoGrid}>
            <div>
              <p style={styles.infoLabel}>Cliente</p>
              <p style={styles.infoValor}>
                {cliente ? `${cliente.nombre} ${cliente.apellido || ''}`.trim() : '—'}
              </p>
            </div>
            <div>
              <p style={styles.infoLabel}>Asunto</p>
              <p style={styles.infoValor}>{caso.titulo}</p>
            </div>
            <div>
              <p style={styles.infoLabel}>Radicado</p>
              <p style={styles.infoValor}>{caso.numero_radicado || 'En trámite'}</p>
            </div>
            <div>
              <p style={styles.infoLabel}>Ciudad</p>
              <p style={styles.infoValor}>{caso.ciudad || caso.juzgados?.ciudad || '—'}</p>
            </div>
            <div>
              <p style={styles.infoLabel}>Estado del caso</p>
              <p style={styles.infoValor}>{statusLabel[caso.status] || caso.status || '—'}</p>
            </div>
            <div>
              <p style={styles.infoLabel}>Fecha de apertura</p>
              <p style={styles.infoValor}>
                {caso.fecha_apertura
                  ? new Date(caso.fecha_apertura).toLocaleDateString('es-CO')
                  : '—'}
              </p>
            </div>
            {abogado && (
              <div>
                <p style={styles.infoLabel}>Abogado a cargo</p>
                <p style={styles.infoValor}>{abogado}</p>
              </div>
            )}
            {juzgado && (
              <div>
                <p style={styles.infoLabel}>Despacho judicial</p>
                <p style={styles.infoValor}>{juzgado}</p>
              </div>
            )}
          </div>
        </div>

        {opciones.descripcion && hayDescripcion && (
          <div style={styles.descBox} className="bloque-print">
            <p style={styles.descLabel}>Descripción del caso</p>
            <p style={styles.descTexto}>{caso.descripcion.trim()}</p>
          </div>
        )}

        {opciones.situacion && textoSituacion && (
          <div style={styles.situacionBox} className="bloque-print">
            <p style={styles.situacionLabel}>Situación actual</p>
            <p style={styles.situacionTexto}>{textoSituacion}</p>
          </div>
        )}

        {opciones.avance && (
        <div style={styles.progresoBox} className="bloque-print">
          <div style={styles.progresoHeader}>
            <span style={styles.progresoLabel}>Avance del proceso</span>
            <span style={styles.progresoNum}>{resumen.progreso}%</span>
          </div>
          <div style={styles.progresoBar}>
            <div style={{ ...styles.progresoFill, width: `${resumen.progreso}%` }} />
          </div>
          <p style={styles.progresoSub}>
            {resumen.progreso === 0
              ? 'El proceso ha iniciado y se encuentra en gestión por el despacho.'
              : resumen.progreso === 100
                ? 'Se han culminado las etapas previstas del proceso.'
                : 'Indicador del avance logrado hasta la fecha.'}
          </p>
        </div>
        )}

        {opciones.cronologia && entradasVisibles.length > 0 && (
          <>
            <h3 style={styles.sectionTitle}>Actuaciones del proceso</h3>
            <div style={styles.cronoList}>
              {entradasVisibles.map((entrada, indice) => (
                <div
                  key={entrada.id}
                  style={{
                    ...styles.cronoRow,
                    borderBottom: indice === entradasVisibles.length - 1 ? 'none' : '1px solid #eef1f4',
                  }}
                  className="crono-row-print"
                >
                  <p style={styles.cronoFecha}>{formatearFecha(entrada.fecha) || 'Sin fecha'}</p>
                  <div style={{ minWidth: 0 }}>
                    <p style={styles.cronoEtiqueta}>{entrada.etiqueta}</p>
                    <p style={styles.cronoTexto}>{entrada.titulo}</p>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
        {opciones.cronologia && entradas.length === 0 && (
          <>
            <h3 style={styles.sectionTitle}>Actuaciones del proceso</h3>
            <p style={styles.empty}>
              El proceso fue aperturado. Cada tarea, nota, actuación o archivo que se registre queda debajo del anterior.
            </p>
          </>
        )}

        {opciones.audiencia && proximaAudiencia && (
          <>
            <h3 style={styles.sectionTitle}>Próxima audiencia</h3>
            <div style={styles.audBox} className="aud-box-print">
              <Calendar size={18} color="#6c5ce7" />
              <div style={{ flex: 1 }}>
                <p style={styles.audTitulo}>{proximaAudiencia.titulo}</p>
                <p style={styles.audMeta}>
                  {new Date(proximaAudiencia.fecha_hora).toLocaleString('es-CO', {
                    dateStyle: 'full',
                    timeStyle: 'short',
                  })}
                  {proximaAudiencia.lugar ? ` · ${proximaAudiencia.lugar}` : ''}
                </p>
              </div>
            </div>
          </>
        )}

        <div style={styles.footer} className="pdf-omit">
          <p>Informe generado el {new Date().toLocaleString('es-CO')} — {CONTACTO_DESPACHO.nombre}</p>
          <p>Documento confidencial. Uso exclusivo del cliente y del despacho.</p>
          <p style={styles.footerContacto}>
            <a href={CONTACTO_DESPACHO.telefonoHref} style={styles.footerLink}>{CONTACTO_DESPACHO.telefono}</a>
            {' · '}
            <a href={CONTACTO_DESPACHO.emailHref} style={styles.footerLink}>{CONTACTO_DESPACHO.email}</a>
            {' · '}
            <a href={CONTACTO_DESPACHO.webHref} style={styles.footerLink} target="_blank" rel="noreferrer">
              {CONTACTO_DESPACHO.web}
            </a>
          </p>
        </div>
            </div>
          </div>
        </div>
      </div>

      <style>{`
        .print-only { display: none; }
        .informe-shell-body { display: flex; min-height: 0; flex: 1; }
        .informe-panel { width: 312px; flex-shrink: 0; }
        @media (max-width: 860px) {
          .informe-shell-body { flex-direction: column; }
          .informe-panel {
            width: 100% !important;
            max-height: 46vh;
            border-right: none !important;
            border-bottom: 1px solid #e6e9ee;
          }
        }
      `}</style>
    </div>
  )
}

const styles = {
  overlay: {
    position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.6)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    zIndex: 300, padding: '16px',
  },
  shell: {
    backgroundColor: '#eef1f4',
    borderRadius: '16px',
    width: '100%',
    maxWidth: '1120px',
    height: 'calc(100vh - 32px)',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    boxShadow: '0 20px 60px rgba(0,0,0,0.28)',
  },
  shellHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: '12px',
    padding: '16px 18px',
    backgroundColor: '#1a1a2e',
    flexShrink: 0,
    flexWrap: 'wrap',
  },
  shellTitulo: { margin: 0, fontSize: '16px', fontWeight: 700, color: '#fff' },
  shellSub: { margin: '4px 0 0', fontSize: '12px', color: '#c9a84c', lineHeight: 1.4, maxWidth: '560px' },
  btnCerrarClaro: {
    background: 'none', border: 'none', cursor: 'pointer', fontSize: '18px', color: '#dfe6e9', lineHeight: 1,
  },
  panel: {
    overflowY: 'auto',
    padding: '14px',
    backgroundColor: '#f7f8fa',
    borderRight: '1px solid #e6e9ee',
    accentColor: '#1a1a2e',
  },
  panelNota: {
    margin: '0 0 12px',
    fontSize: '12px',
    color: '#636e72',
    lineHeight: 1.45,
    backgroundColor: '#fff',
    borderRadius: '10px',
    padding: '10px 12px',
    border: '1px solid #e6e9ee',
  },
  grupo: {
    backgroundColor: '#fff',
    border: '1px solid #d5dbe3',
    borderRadius: '12px',
    marginBottom: '10px',
    overflow: 'hidden',
  },
  grupoCabeza: {
    display: 'flex',
    gap: '10px',
    alignItems: 'flex-start',
    padding: '10px 12px',
    cursor: 'pointer',
    fontSize: '13px',
    color: '#1a1a2e',
    backgroundColor: '#fff',
  },
  grupoCuerpo: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
    padding: '8px 10px 10px 18px',
    backgroundColor: '#eef2f6',
    borderTop: '1px solid #e2e7ee',
  },
  parteOpcion: {
    display: 'flex',
    gap: '8px',
    alignItems: 'flex-start',
    padding: '6px 2px',
    cursor: 'pointer',
    fontSize: '12px',
    color: '#2d3436',
  },
  etapaOpcion: {
    display: 'flex',
    gap: '8px',
    alignItems: 'flex-start',
    padding: '8px 10px',
    borderRadius: '8px',
    backgroundColor: '#fff',
    border: '1px solid #e6e9ee',
    cursor: 'pointer',
    fontSize: '12px',
    color: '#1a1a2e',
  },
  entradaOpcion: {
    display: 'flex',
    gap: '8px',
    alignItems: 'flex-start',
    padding: '8px 10px',
    borderRadius: '8px',
    backgroundColor: '#fff',
    borderLeft: '3px solid #1a1a2e',
    cursor: 'pointer',
    fontSize: '12px',
    color: '#1a1a2e',
  },
  entradaFecha: {
    display: 'block',
    fontSize: '11px',
    fontWeight: 700,
    color: '#1a1a2e',
    marginBottom: '2px',
  },
  etapaMarca: {
    width: '8px',
    height: '8px',
    borderRadius: '50%',
    marginTop: '4px',
    flexShrink: 0,
  },
  checkRow: {
    display: 'flex',
    gap: '10px',
    alignItems: 'flex-start',
    padding: '10px 12px',
    backgroundColor: '#fff',
    borderRadius: '10px',
    border: '1px solid #e6e9ee',
    cursor: 'pointer',
    marginBottom: '8px',
    fontSize: '13px',
    color: '#1a1a2e',
  },
  checkHint: {
    display: 'block',
    fontSize: '11px',
    color: '#8a94a6',
    fontWeight: 500,
    marginTop: '2px',
  },
  subOpciones: {
    margin: '-2px 0 10px 8px',
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
  },
  radioLine: {
    display: 'flex',
    gap: '8px',
    alignItems: 'center',
    fontSize: '12px',
    color: '#2d3436',
    cursor: 'pointer',
  },
  radioCard: {
    display: 'flex',
    gap: '8px',
    alignItems: 'flex-start',
    padding: '8px',
    borderRadius: '8px',
    border: '1px solid #e6e9ee',
    backgroundColor: '#fff',
    cursor: 'pointer',
  },
  radioCardOn: {
    border: '1px solid #c9a84c',
    backgroundColor: '#c9a84c14',
  },
  radioFecha: {
    display: 'block',
    fontSize: '11px',
    color: '#8a94a6',
    marginBottom: '2px',
  },
  radioTitulo: {
    display: '-webkit-box',
    WebkitLineClamp: 2,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
    fontSize: '12px',
    color: '#1a1a2e',
    lineHeight: 1.35,
  },
  btnLista: {
    background: 'none',
    border: 'none',
    color: '#1a1a2e',
    fontSize: '12px',
    fontWeight: 700,
    cursor: 'pointer',
    padding: '0 0 8px 12px',
    textDecoration: 'underline',
  },
  listaActuaciones: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    margin: '0 0 10px',
  },
  actCheck: {
    display: 'flex',
    gap: '8px',
    alignItems: 'flex-start',
    fontSize: '12px',
    color: '#2d3436',
    padding: '6px 8px',
    cursor: 'pointer',
    backgroundColor: '#fff',
    borderRadius: '8px',
    border: '1px solid #e6e9ee',
  },
  actCheckTexto: {
    display: '-webkit-box',
    WebkitLineClamp: 2,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
    lineHeight: 1.35,
  },
  previewWrap: {
    flex: 1,
    overflowY: 'auto',
    padding: '16px 18px 28px',
    backgroundColor: '#e4e8ee',
    minWidth: 0,
  },
  previewLabel: {
    margin: '0 auto 8px',
    maxWidth: '720px',
    fontSize: '11px',
    fontWeight: 700,
    letterSpacing: '0.08em',
    textTransform: 'uppercase',
    color: '#8a94a6',
  },
  preview: {
    backgroundColor: '#fff',
    borderRadius: '12px',
    padding: '28px',
    width: '100%',
    maxWidth: '720px',
    margin: '0 auto',
    boxShadow: '0 8px 28px rgba(26,26,46,0.08)',
  },
  gestionBox: {
    backgroundColor: '#fff',
    border: '1px solid #e8d9a8',
    borderLeft: '4px solid #c9a84c',
    borderRadius: '10px',
    padding: '16px 18px',
    marginBottom: '18px',
  },
  gestionLabel: {
    fontSize: '11px', color: '#c9a84c', textTransform: 'uppercase',
    letterSpacing: '0.05em', fontWeight: 700, margin: '0 0 6px',
  },
  gestionMeta: { margin: '0 0 6px', fontSize: '12px', color: '#8a94a6' },
  gestionTexto: {
    margin: 0, fontSize: '14px', color: '#1a1a2e', fontWeight: 600,
    lineHeight: 1.5, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
  },
  modal: {
    backgroundColor: '#fff', borderRadius: '16px', padding: '32px',
    width: '100%', maxWidth: '720px', maxHeight: '90vh', overflowY: 'auto',
  },
  loading: { textAlign: 'center', color: '#b2bec3', padding: '40px' },
  empty: { color: '#8a94a6', fontSize: '13px', lineHeight: 1.5, margin: '0 0 8px', textAlign: 'justify' },

  header: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
    marginBottom: '24px', paddingBottom: '20px', borderBottom: '2px solid #1a1a2e',
    gap: '12px', flexWrap: 'wrap',
  },
  printHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: '16px',
    marginBottom: '20px',
    paddingBottom: '14px',
    borderBottom: '2px solid #1a1a2e',
  },
  printLogo: {
    width: '92px',
    height: 'auto',
    flexShrink: 0,
    display: 'block',
  },
  printBrand: {
    margin: '0 0 6px',
    fontSize: '11px',
    fontWeight: 700,
    letterSpacing: '0.14em',
    textTransform: 'uppercase',
    color: '#c9a84c',
  },
  titulo: { fontSize: '20px', fontWeight: 700, color: '#1a1a2e', margin: 0 },
  subtitulo: { fontSize: '13px', color: '#636e72', marginTop: '4px' },
  headerBtns: { display: 'flex', gap: '10px', alignItems: 'center' },
  btnImprimir: {
    display: 'flex', alignItems: 'center', gap: '6px',
    backgroundColor: '#1a1a2e', color: '#c9a84c', border: 'none',
    padding: '8px 16px', borderRadius: '8px', cursor: 'pointer',
    fontWeight: 600, fontSize: '13px',
  },
  selectEtapa: {
    width: '100%',
    padding: '8px 10px',
    borderRadius: '8px',
    border: '1px solid #d5dbe3',
    background: '#fff',
    color: '#1a1a2e',
    fontSize: '12px',
  },
  selectDestino: {
    padding: '8px 10px',
    borderRadius: '8px',
    border: '1px solid #c9a84c',
    background: '#fff',
    color: '#1a1a2e',
    fontSize: '13px',
    fontWeight: 600,
    cursor: 'pointer',
  },
  btnEnviar: {
    display: 'flex', alignItems: 'center', gap: '6px',
    backgroundColor: 'transparent', color: '#fff', border: '1px solid #c9a84c',
    padding: '8px 16px', borderRadius: '8px', cursor: 'pointer',
    fontWeight: 600, fontSize: '13px',
  },
  btnCerrar: { background: 'none', border: 'none', cursor: 'pointer', fontSize: '18px', color: '#636e72' },

  infoCaso: { backgroundColor: '#f8f9fa', borderRadius: '10px', padding: '20px', marginBottom: '18px' },
  infoGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '16px' },
  infoLabel: { fontSize: '11px', color: '#8a94a6', textTransform: 'uppercase', marginBottom: '4px', letterSpacing: '0.03em' },
  infoValor: { fontSize: '14px', fontWeight: 600, color: '#1a1a2e', margin: 0 },

  descBox: {
    backgroundColor: '#fff',
    border: '1px solid #e8ecf0',
    borderRadius: '10px',
    padding: '16px 18px',
    marginBottom: '18px',
  },
  descLabel: {
    fontSize: '11px', color: '#8a94a6', textTransform: 'uppercase',
    letterSpacing: '0.05em', fontWeight: 700, margin: '0 0 8px',
  },
  descTexto: {
    fontSize: '14px', color: '#2d3436', margin: 0, lineHeight: 1.55,
    whiteSpace: 'pre-wrap', wordBreak: 'break-word', textAlign: 'justify',
  },

  situacionBox: {
    backgroundColor: '#1a1a2e', borderRadius: '10px', padding: '18px 20px', marginBottom: '18px',
  },
  situacionLabel: {
    fontSize: '11px', color: '#c9a84c', textTransform: 'uppercase',
    letterSpacing: '0.05em', fontWeight: 700, margin: '0 0 8px',
  },
  situacionTexto: { fontSize: '15px', color: '#fff', fontWeight: 600, margin: 0, lineHeight: 1.45, textAlign: 'justify' },
  situacionHint: { fontSize: '12px', color: '#a0aec0', margin: '8px 0 0', textAlign: 'justify' },

  progresoBox: { backgroundColor: '#f8f9fa', borderRadius: '10px', padding: '16px', marginBottom: '22px' },
  progresoHeader: { display: 'flex', justifyContent: 'space-between', marginBottom: '8px' },
  progresoLabel: { fontSize: '13px', color: '#636e72', fontWeight: 600 },
  progresoNum: { fontSize: '13px', fontWeight: 700, color: '#1a1a2e' },
  progresoBar: { height: '10px', backgroundColor: '#dfe6e9', borderRadius: '5px', overflow: 'hidden' },
  progresoFill: { height: '100%', backgroundColor: '#00b894', borderRadius: '5px' },
  progresoSub: { fontSize: '12px', color: '#8a94a6', marginTop: '6px', marginBottom: 0, textAlign: 'justify' },

  sectionTitle: { fontSize: '15px', fontWeight: 700, color: '#1a1a2e', margin: '0 0 14px' },

  timeline: { display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '22px' },
  timelineItem: { display: 'flex', gap: '12px', alignItems: 'flex-start' },
  timelineIcon: {
    width: '32px', height: '32px', borderRadius: '50%', backgroundColor: '#00b89418',
    display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  puntoActual: { width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#c9a84c' },
  puntoPendiente: { width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#b2bec3' },
  timelineBody: {
    flex: 1, backgroundColor: '#f8f9fa', borderRadius: '8px', padding: '12px 14px',
  },
  timelineNombre: { fontSize: '14px', fontWeight: 600, color: '#1a1a2e', margin: 0 },
  timelineFecha: { fontSize: '12px', color: '#00b894', margin: '4px 0 0' },
  timelineNotas: { fontSize: '13px', color: '#636e72', margin: 0, lineHeight: 1.5, textAlign: 'justify', whiteSpace: 'pre-wrap', wordBreak: 'break-word' },
  notaBox: { marginTop: '8px' },
  subLabel: {
    fontSize: '11px',
    fontWeight: 700,
    color: '#8a94a6',
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
    margin: '10px 0 4px',
  },
  badgeActual: {
    display: 'inline-block', marginTop: '6px', fontSize: '11px', fontWeight: 700,
    color: '#c9a84c', backgroundColor: '#c9a84c20', padding: '2px 8px', borderRadius: '10px',
  },
  badgePendiente: {
    display: 'inline-block', marginTop: '6px', fontSize: '11px', fontWeight: 700,
    color: '#636e72', backgroundColor: '#dfe6e9', padding: '2px 8px', borderRadius: '10px',
  },
  tareasLista: {
    margin: '0',
    padding: '0 0 0 4px',
    listStyle: 'none',
    display: 'flex',
    flexDirection: 'column',
    gap: '5px',
  },
  tareaItem: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '8px',
    fontSize: '13px',
    lineHeight: 1.4,
    textAlign: 'justify',
  },
  tareaCheck: {
    flexShrink: 0,
    width: '14px',
    color: '#c9a84c',
    fontWeight: 700,
  },
  tareaFecha: {
    flexShrink: 0,
    fontSize: '11px',
    color: '#8a94a6',
    whiteSpace: 'nowrap',
  },

  cronoList: {
    display: 'flex',
    flexDirection: 'column',
    marginBottom: '22px',
    border: '1px solid #e8ecf0',
    borderRadius: '10px',
    overflow: 'hidden',
  },
  cronoRow: {
    display: 'grid',
    gridTemplateColumns: '148px 1fr',
    gap: '12px',
    padding: '12px 14px',
    alignItems: 'start',
  },
  cronoFecha: {
    margin: 0,
    fontSize: '12px',
    fontWeight: 700,
    color: '#1a1a2e',
  },
  cronoEtiqueta: {
    margin: '0 0 4px',
    fontSize: '11px',
    fontWeight: 700,
    letterSpacing: '0.04em',
    textTransform: 'uppercase',
    color: '#c9a84c',
  },
  cronoTexto: {
    margin: 0,
    fontSize: '13px',
    color: '#2d3436',
    lineHeight: 1.45,
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
  },
  actList: { display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '22px' },
  actRow: {
    display: 'flex', gap: '12px', alignItems: 'flex-start',
    padding: '11px 13px', backgroundColor: '#f8f9fa', borderRadius: '8px',
  },
  actDesc: { margin: 0, fontSize: '13px', color: '#1a1a2e', fontWeight: 500, textAlign: 'justify', lineHeight: 1.45 },
  actTipo: { margin: '3px 0 0', fontSize: '11px', color: '#8a94a6', textTransform: 'capitalize' },
  actFecha: { fontSize: '12px', color: '#8a94a6', whiteSpace: 'nowrap' },

  audBox: {
    display: 'flex', gap: '12px', alignItems: 'flex-start',
    padding: '14px 16px', backgroundColor: '#6c5ce712', borderRadius: '10px',
    marginBottom: '8px',
  },
  audTitulo: { margin: 0, fontSize: '14px', fontWeight: 600, color: '#1a1a2e' },
  audMeta: { margin: '4px 0 0', fontSize: '12px', color: '#636e72', lineHeight: 1.4, textAlign: 'justify' },

  footer: {
    marginTop: '28px', paddingTop: '16px', borderTop: '1px solid #f0f2f5',
    fontSize: '11px', color: '#b2bec3', textAlign: 'center', lineHeight: 1.6,
  },
  footerContacto: {
    margin: '8px 0 0',
    fontSize: '12px',
    color: '#636e72',
    fontWeight: 500,
  },
  footerLink: {
    color: '#1a1a2e',
    textDecoration: 'none',
  },
}
