import { useState, useEffect, useMemo } from 'react'
import { supabase } from '../supabase'
import { CheckCircle, Download, Calendar } from 'lucide-react'
import html2pdf from 'html2pdf.js'
import { CONTACTO_DESPACHO, lineaContactoDespacho } from '../lib/contactoDespacho'

const statusLabel = {
  activo: 'Activo',
  en_proceso: 'En trámite',
  audiencia: 'En etapa de audiencia',
  cerrado: 'Cerrado',
  ganado: 'Favorable',
  perdido: 'Cerrado',
}

function nombreCompleto(u) {
  if (!u) return null
  return `${u.nombre || ''} ${u.apellido || ''}`.trim() || null
}

function formatearFecha(valor) {
  if (!valor) return null
  const d = String(valor).length <= 10
    ? new Date(`${valor}T12:00:00`)
    : new Date(valor)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleDateString('es-CO')
}

function fechaTarea(t) {
  if (t.completado && t.fecha_completado) return formatearFecha(t.fecha_completado)
  return formatearFecha(t.fecha_completado || t.creado_en)
}

function fechaNotasEtapa(etapa) {
  return formatearFecha(etapa.fecha || etapa.fecha_completado)
}

const tipoActuacion = {
  actuacion: 'Actuación',
  audiencia: 'Audiencia',
  notificacion: 'Notificación',
  decision: 'Decisión',
  otro: 'Actuación',
}

const estadoEtapaLabel = {
  pendiente: 'Pendiente',
  en_proceso: 'En curso',
  completado: 'Completada',
  omitido: 'Omitida',
}

function seleccionInicialEtapas(lista) {
  return Object.fromEntries(
    lista
      .filter((e) => e.estado === 'completado' || e.estado === 'en_proceso')
      .map((e) => [e.id, true])
  )
}

function frasesSituacionDe(casoData, etapasLista, tareasLista) {
  const map = {}
  tareasLista.forEach((t) => {
    if (!t.stage_id) return
    if (!map[t.stage_id]) map[t.stage_id] = []
    map[t.stage_id].push(t)
  })
  const completadas = etapasLista.filter((e) => e.estado === 'completado')
  const enCurso = etapasLista.find((e) => e.estado === 'en_proceso')
  const tareasEtapaActual = enCurso ? (map[enCurso.id] || []) : []
  const tareaActual = tareasEtapaActual.find((t) => !t.completado)
    || (tareasEtapaActual.length ? tareasEtapaActual[tareasEtapaActual.length - 1] : null)

  const cerrado = ['cerrado', 'ganado', 'perdido'].includes(casoData?.status)
  const estado = cerrado
    ? (casoData.status === 'ganado'
      ? 'El proceso culminó con resultado favorable.'
      : 'El proceso se encuentra cerrado.')
    : 'El proceso se encuentra en trámite.'

  let etapa = null
  if (enCurso) etapa = `Etapa actual: ${enCurso.nombre}.`
  else if (completadas.length) etapa = `Última etapa culminada: ${completadas[completadas.length - 1].nombre}.`

  let tarea = null
  if (enCurso && tareaActual) tarea = `Tarea en curso: ${tareaActual.titulo}.`
  else if (completadas.length) {
    const lista = map[completadas[completadas.length - 1].id] || []
    const ultimaTarea = lista[lista.length - 1]
    if (ultimaTarea) tarea = `Última tarea: ${ultimaTarea.titulo}.`
  }

  return { estado, etapa, tarea }
}

const colorEstadoEtapa = {
  pendiente: '#b2bec3',
  en_proceso: '#c9a84c',
  completado: '#00b894',
  omitido: '#636e72',
}

function candidatosGestion(eventos, tareas, etapas) {
  const nombreEtapa = {}
  etapas.forEach((e) => { nombreEtapa[e.id] = e.nombre })

  const items = []
  eventos.forEach((e) => {
    const titulo = (e.descripcion || '').trim()
    if (!titulo || !e.creado_en) return
    items.push({
      id: `evt-${e.id}`,
      fecha: e.creado_en,
      titulo,
      detalle: tipoActuacion[e.tipo] || 'Actuación',
    })
  })

  tareas.forEach((t) => {
    if (!t.completado) return
    const titulo = (t.titulo || '').trim()
    const fecha = t.fecha_completado || t.creado_en
    if (!titulo || !fecha) return
    const etapa = t.stage_id ? nombreEtapa[t.stage_id] : null
    items.push({
      id: `task-${t.id}`,
      fecha,
      titulo,
      detalle: etapa ? `Tarea · ${etapa}` : 'Tarea',
    })
  })

  return items
    .sort((a, b) => new Date(b.fecha) - new Date(a.fecha))
    .slice(0, 4)
}

export default function InformeCliente({ casoId, onClose }) {
  const [caso, setCaso] = useState(null)
  const [etapas, setEtapas] = useState([])
  const [tareas, setTareas] = useState([])
  const [actuaciones, setActuaciones] = useState([])
  const [proximaAudiencia, setProximaAudiencia] = useState(null)
  const [opciones, setOpciones] = useState(null)
  const [loading, setLoading] = useState(true)
  const [generandoPdf, setGenerandoPdf] = useState(false)

  const fetchDatos = async () => {
    setLoading(true)
    const ahora = new Date().toISOString()

    let casoData = null
    const full = await supabase
      .from('cases')
      .select('*, clients(nombre, apellido), users!abogado_id(nombre, apellido), juzgados(nombre, ciudad)')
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

    const [{ data: etapasData }, { data: tareasData }, { data: eventosData }, { data: auds }] = await Promise.all([
      supabase
        .from('case_stages')
        .select('*')
        .eq('case_id', casoId)
        .order('orden', { ascending: true }),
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
        .select('id, titulo, fecha_hora, lugar, estado')
        .eq('case_id', casoId)
        .gte('fecha_hora', ahora)
        .neq('estado', 'cancelada')
        .order('fecha_hora', { ascending: true })
        .limit(1),
    ])

    const etapasLista = etapasData || []
    const tareasLista = tareasData || []
    const eventosLista = eventosData || []
    const audiencia = auds?.[0] || null
    const gestionesIni = candidatosGestion(eventosLista, tareasLista, etapasLista)
    const frasesIni = frasesSituacionDe(casoData, etapasLista, tareasLista)

    setCaso(casoData)
    setEtapas(etapasLista)
    setTareas(tareasLista)
    setActuaciones(eventosLista)
    setProximaAudiencia(audiencia)
    setOpciones({
      descripcion: !!(casoData?.descripcion || '').trim(),
      situacion: true,
      situacionPartes: {
        estado: true,
        etapa: !!frasesIni.etapa,
        tarea: !!frasesIni.tarea,
      },
      avance: true,
      etapas: etapasLista.length > 0,
      etapasIds: seleccionInicialEtapas(etapasLista),
      ultimaGestion: gestionesIni.length > 0,
      gestionId: gestionesIni[0]?.id || null,
      actuaciones: eventosLista.length > 0,
      actuacionesIds: Object.fromEntries(eventosLista.slice(0, 6).map((e) => [e.id, true])),
      mostrarListaActuaciones: false,
      audiencia: !!audiencia,
    })
    setLoading(false)
  }

  useEffect(() => {
    if (casoId) fetchDatos()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [casoId])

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

  const frasesSituacion = useMemo(
    () => frasesSituacionDe(caso, etapas, tareas),
    [caso, etapas, tareas]
  )

  const gestiones = useMemo(
    () => candidatosGestion(actuaciones, tareas, etapas),
    [actuaciones, tareas, etapas]
  )

  const gestionSeleccionada = useMemo(() => {
    if (!gestiones.length) return null
    return gestiones.find((g) => g.id === opciones?.gestionId) || gestiones[0]
  }, [gestiones, opciones?.gestionId])

  const etapasInforme = useMemo(() => {
    if (!opciones?.etapas) return []
    return etapas.filter((e) => opciones.etapasIds?.[e.id])
  }, [etapas, opciones])

  const actuacionesVisibles = useMemo(() => {
    if (!opciones?.actuaciones) return []
    return actuaciones.filter((a) => opciones.actuacionesIds?.[a.id])
  }, [actuaciones, opciones])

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

  const descargarPdf = async () => {
    const fuente = document.getElementById('informe-cliente-contenido')
    if (!fuente || generandoPdf) return

    setGenerandoPdf(true)
    try {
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
          // Más margen inferior para que el contenido no invada el pie
          margin: [12, 12, 34, 12],
          filename: archivo,
          image: { type: 'jpeg', quality: 0.98 },
          html2canvas: { scale: 2, useCORS: true, logging: false, backgroundColor: '#ffffff' },
          jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
          pagebreak: { mode: ['css', 'legacy'], avoid: ['.timeline-item-print', '.bloque-print', '.act-row-print', '.aud-box-print', '.gestion-box-print'] },
        })
        .from(clone)

      const pdf = await worker.toPdf().get('pdf')
      const total = pdf.internal.getNumberOfPages()
      const pageW = pdf.internal.pageSize.getWidth()
      const pageH = pdf.internal.pageSize.getHeight()
      const pieAlto = 24

      for (let i = 1; i <= total; i++) {
        pdf.setPage(i)
        // Cubre cualquier texto que se haya colado en la zona del pie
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

      await worker.save()
      document.body.removeChild(wrap)
    } catch (e) {
      alert('No se pudo generar el PDF: ' + (e.message || e))
    } finally {
      setGenerandoPdf(false)
    }
  }

  const patchOpciones = (partial) => setOpciones((prev) => ({ ...prev, ...partial }))

  const toggleActuaciones = () => {
    setOpciones((prev) => {
      if (prev.actuaciones) return { ...prev, actuaciones: false }
      const alguna = Object.values(prev.actuacionesIds || {}).some(Boolean)
      if (alguna) return { ...prev, actuaciones: true }
      return {
        ...prev,
        actuaciones: true,
        actuacionesIds: Object.fromEntries(actuaciones.slice(0, 6).map((e) => [e.id, true])),
      }
    })
  }

  const toggleActuacion = (id) => {
    setOpciones((prev) => ({
      ...prev,
      actuacionesIds: { ...prev.actuacionesIds, [id]: !prev.actuacionesIds[id] },
    }))
  }

  const toggleEtapas = () => {
    setOpciones((prev) => {
      if (prev.etapas) return { ...prev, etapas: false }
      const alguna = Object.values(prev.etapasIds || {}).some(Boolean)
      if (alguna) return { ...prev, etapas: true }
      return { ...prev, etapas: true, etapasIds: seleccionInicialEtapas(etapas) }
    })
  }

  const toggleEtapa = (id) => {
    setOpciones((prev) => ({
      ...prev,
      etapasIds: { ...prev.etapasIds, [id]: !prev.etapasIds[id] },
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
          etapa: !!frasesSituacion.etapa,
          tarea: !!frasesSituacion.tarea,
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

  const bloqueEtapa = (etapa) => {
    const tareasEtapa = tareasPorEtapa[etapa.id] || []
    const fechaNotas = fechaNotasEtapa(etapa)
    const esActual = etapa.estado === 'en_proceso'
    const esCompletada = etapa.estado === 'completado'
    return (
      <div key={etapa.id} style={styles.timelineItem} className="timeline-item-print">
        <div style={esActual
          ? { ...styles.timelineIcon, backgroundColor: '#c9a84c18' }
          : esCompletada
            ? styles.timelineIcon
            : { ...styles.timelineIcon, backgroundColor: '#dfe6e9' }}>
          {esActual
            ? <div style={styles.puntoActual} />
            : esCompletada
              ? <CheckCircle size={18} color="#00b894" />
              : <div style={styles.puntoPendiente} />}
        </div>
        <div style={styles.timelineBody}>
          <p style={styles.timelineNombre}>{etapa.nombre}</p>
          {esActual && <p style={styles.badgeActual}>En curso</p>}
          {etapa.estado === 'pendiente' && <p style={styles.badgePendiente}>Pendiente</p>}
          {etapa.estado === 'omitido' && <p style={styles.badgePendiente}>Omitida</p>}
          {esCompletada && etapa.fecha_completado && (
            <p style={styles.timelineFecha}>Culminado el {formatearFecha(etapa.fecha_completado)}</p>
          )}
          {etapa.notas?.trim() && (
            <div style={styles.notaBox}>
              <p style={styles.subLabel}>Notas{fechaNotas ? ` · ${fechaNotas}` : ''}</p>
              <p style={styles.timelineNotas}>{etapa.notas.trim()}</p>
            </div>
          )}
          {tareasEtapa.length > 0 && (
            <>
              <p style={styles.subLabel}>Tareas</p>
              <ul style={styles.tareasLista}>
                {tareasEtapa.map((t) => {
                  const fecha = fechaTarea(t)
                  const esTareaActual = etapa.estado === 'en_proceso' && resumen.tareaActual?.id === t.id && !t.completado
                  return (
                    <li key={t.id} style={{ ...styles.tareaItem, fontWeight: esTareaActual ? 600 : 400 }}>
                      <span style={styles.tareaCheck}>{t.completado ? '✓' : '○'}</span>
                      <span style={{ color: t.completado ? '#8a94a6' : '#2d3436', flex: 1 }}>
                        {t.titulo}
                        {esTareaActual ? ' (actual)' : ''}
                      </span>
                      {fecha && <span style={styles.tareaFecha}>{fecha}</span>}
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </div>
      </div>
    )
  }

  const actuacionesMarcadas = Object.values(opciones.actuacionesIds || {}).filter(Boolean).length
  const etapasMarcadas = Object.values(opciones.etapasIds || {}).filter(Boolean).length
  const hayDescripcion = !!(caso.descripcion || '').trim()
  const textoSituacion = [
    opciones.situacionPartes?.estado ? frasesSituacion.estado : null,
    opciones.situacionPartes?.etapa ? frasesSituacion.etapa : null,
    opciones.situacionPartes?.tarea ? frasesSituacion.tarea : null,
  ].filter(Boolean).join(' ')

  return (
    <div style={styles.overlay}>
      <div style={styles.shell}>
        <div style={styles.shellHeader}>
          <div>
            <h2 style={styles.shellTitulo}>Armar informe</h2>
            <p style={styles.shellSub}>
              Elige qué verá el cliente. Los datos del caso siempre van.
            </p>
          </div>
          <div style={styles.headerBtns}>
            <button
              style={{
                ...styles.btnImprimir,
                backgroundColor: '#c9a84c',
                color: '#1a1a2e',
                opacity: generandoPdf ? 0.7 : 1,
              }}
              onClick={descargarPdf}
              disabled={generandoPdf}
              title="Descarga el informe en PDF sin encabezados del navegador."
            >
              <Download size={16} /> {generandoPdf ? 'Generando PDF...' : 'Descargar PDF'}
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
                  <span style={styles.checkHint}>Elige las frases del recuadro</span>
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
                  {frasesSituacion.etapa && (
                    <label style={styles.parteOpcion}>
                      <input
                        type="checkbox"
                        checked={!!opciones.situacionPartes.etapa}
                        onChange={() => toggleParteSituacion('etapa')}
                      />
                      <span style={{ minWidth: 0, flex: 1 }}>
                        <span style={styles.actCheckTexto}>Etapa</span>
                        <span style={styles.radioFecha}>{frasesSituacion.etapa}</span>
                      </span>
                    </label>
                  )}
                  {frasesSituacion.tarea && (
                    <label style={styles.parteOpcion}>
                      <input
                        type="checkbox"
                        checked={!!opciones.situacionPartes.tarea}
                        onChange={() => toggleParteSituacion('tarea')}
                      />
                      <span style={{ minWidth: 0, flex: 1 }}>
                        <span style={styles.actCheckTexto}>Tarea</span>
                        <span style={styles.radioFecha}>{frasesSituacion.tarea}</span>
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

            <div style={{ ...styles.grupo, opacity: etapas.length ? 1 : 0.55 }}>
              <label style={styles.grupoCabeza}>
                <input
                  type="checkbox"
                  checked={opciones.etapas && etapas.length > 0}
                  disabled={etapas.length === 0}
                  onChange={toggleEtapas}
                />
                <span>
                  <strong>Etapas y tareas</strong>
                  <span style={styles.checkHint}>
                    {etapas.length === 0
                      ? 'No hay etapas'
                      : `${etapasMarcadas} de ${etapas.length} en el informe`}
                  </span>
                </span>
              </label>
              {opciones.etapas && etapas.length > 0 && (
                <div style={styles.grupoCuerpo}>
                  {etapas.map((etapa) => (
                    <label key={etapa.id} style={styles.etapaOpcion}>
                      <input
                        type="checkbox"
                        checked={!!opciones.etapasIds[etapa.id]}
                        onChange={() => toggleEtapa(etapa.id)}
                      />
                      <span
                        style={{ ...styles.etapaMarca, backgroundColor: colorEstadoEtapa[etapa.estado] || '#b2bec3' }}
                      />
                      <span style={{ minWidth: 0, flex: 1 }}>
                        <span style={styles.actCheckTexto}>{etapa.nombre}</span>
                        <span style={styles.radioFecha}>{estadoEtapaLabel[etapa.estado] || etapa.estado}</span>
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            <label style={{ ...styles.checkRow, opacity: gestiones.length ? 1 : 0.55 }}>
              <input
                type="checkbox"
                checked={opciones.ultimaGestion && gestiones.length > 0}
                disabled={gestiones.length === 0}
                onChange={() => patchOpciones({ ultimaGestion: !opciones.ultimaGestion })}
              />
              <span>
                <strong>Última gestión</strong>
                {gestiones.length === 0 && <span style={styles.checkHint}>No hay gestiones registradas</span>}
              </span>
            </label>
            {opciones.ultimaGestion && gestiones.length > 0 && (
              <div style={styles.subOpciones}>
                {gestiones.map((g) => {
                  const activa = (opciones.gestionId || gestionSeleccionada?.id) === g.id
                  return (
                    <label key={g.id} style={{ ...styles.radioCard, ...(activa ? styles.radioCardOn : {}) }}>
                      <input
                        type="radio"
                        name="gestion"
                        checked={activa}
                        onChange={() => patchOpciones({ gestionId: g.id })}
                      />
                      <span style={{ minWidth: 0 }}>
                        <span style={styles.radioFecha}>{formatearFecha(g.fecha)} · {g.detalle}</span>
                        <span style={styles.radioTitulo}>{g.titulo}</span>
                      </span>
                    </label>
                  )
                })}
              </div>
            )}

            <label style={{ ...styles.checkRow, opacity: actuaciones.length ? 1 : 0.55 }}>
              <input
                type="checkbox"
                checked={opciones.actuaciones && actuaciones.length > 0}
                disabled={actuaciones.length === 0}
                onChange={toggleActuaciones}
              />
              <span>
                <strong>Actuaciones</strong>
                <span style={styles.checkHint}>
                  {actuaciones.length === 0
                    ? 'No hay actuaciones'
                    : `${actuacionesMarcadas} de ${actuaciones.length} en el informe`}
                </span>
              </span>
            </label>
            {opciones.actuaciones && actuaciones.length > 0 && (
              <button
                type="button"
                style={styles.btnLista}
                onClick={() => patchOpciones({ mostrarListaActuaciones: !opciones.mostrarListaActuaciones })}
              >
                {opciones.mostrarListaActuaciones ? 'Ocultar lista' : 'Elegir cuáles'}
              </button>
            )}
            {opciones.actuaciones && opciones.mostrarListaActuaciones && (
              <div style={styles.listaActuaciones}>
                {actuaciones.map((a) => (
                  <label key={a.id} style={styles.actCheck}>
                    <input
                      type="checkbox"
                      checked={!!opciones.actuacionesIds[a.id]}
                      onChange={() => toggleActuacion(a.id)}
                    />
                    <span style={{ minWidth: 0, flex: 1 }}>
                      <span style={styles.actCheckTexto}>{a.descripcion}</span>
                      <span style={styles.radioFecha}>{formatearFecha(a.creado_en)}</span>
                    </span>
                  </label>
                ))}
              </div>
            )}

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
          </aside>

          <div className="informe-preview-wrap" style={styles.previewWrap}>
            <p style={styles.previewLabel}>Vista previa</p>
            <div style={styles.preview} className="informe-cliente-print" id="informe-cliente-contenido">
        <div style={styles.printHeader}>
          <p style={styles.printBrand}>SAR Consultores Integrales</p>
          <h2 style={styles.titulo}>Informe de avance del proceso</h2>
          <p style={styles.subtitulo}>Documento confidencial para el cliente</p>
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

        {opciones.ultimaGestion && gestionSeleccionada && (
          <div style={styles.gestionBox} className="gestion-box-print bloque-print">
            <p style={styles.gestionLabel}>Última gestión</p>
            <p style={styles.gestionMeta}>
              {formatearFecha(gestionSeleccionada.fecha)} · {gestionSeleccionada.detalle}
            </p>
            <p style={styles.gestionTexto}>{gestionSeleccionada.titulo}</p>
          </div>
        )}

        {opciones.etapas && etapasInforme.length > 0 && (
          <>
            <h3 style={styles.sectionTitle}>Etapas del proceso</h3>
            <div style={styles.timeline}>
              {etapasInforme.map((etapa) => bloqueEtapa(etapa))}
            </div>
          </>
        )}
        {opciones.etapas && etapas.length === 0 && (
          <>
            <h3 style={styles.sectionTitle}>Etapas del proceso</h3>
            <p style={styles.empty}>
              El proceso fue aperturado. A medida que avancen las gestiones, aquí se reflejarán los hitos cumplidos.
            </p>
          </>
        )}

        {actuacionesVisibles.length > 0 && (
          <>
            <h3 style={styles.sectionTitle}>Actuaciones recientes</h3>
            <div style={styles.actList}>
              {actuacionesVisibles.map((a) => (
                <div key={a.id} style={styles.actRow} className="act-row-print">
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={styles.actDesc}>{a.descripcion}</p>
                    {a.tipo && a.tipo !== 'otro' && (
                      <p style={styles.actTipo}>{tipoActuacion[a.tipo] || a.tipo.replace(/_/g, ' ')}</p>
                    )}
                  </div>
                  <span style={styles.actFecha}>
                    {new Date(a.creado_en).toLocaleDateString('es-CO')}
                  </span>
                </div>
              ))}
            </div>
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
    marginBottom: '20px', paddingBottom: '14px', borderBottom: '2px solid #1a1a2e',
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
