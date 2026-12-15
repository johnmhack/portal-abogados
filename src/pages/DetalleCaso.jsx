import { useState, useEffect, useRef } from 'react'
import { supabase } from '../supabase'
import { ArrowLeft, FileText, MessageSquare, Plus, X, TrendingUp, CheckSquare, Pencil, Eye, Download, Trash2, Wallet, Mail, GripVertical } from 'lucide-react'
import { notificarDocumentoCliente, notificarActuacionCliente, notificarTerminoRegistrado } from '../lib/notifyDocument'
import InformeCliente from './InformeCliente'
import HonorariosTab from './HonorariosTab'
import PartesCaso from '../components/PartesCaso'
import { puedeEliminar, veContactoCliente, puedeEditarCaso, casoConCandado, veTodoElDespacho, puedeVerHonorarios } from '../lib/permisos'
import { insertarDocumento, insertarTarea } from '../lib/documentos'

function isoHoy() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function diasHastaTermino(fecha) {
  if (!fecha) return null
  const [y, m, d] = String(fecha).slice(0, 10).split('-').map(Number)
  const [hy, hm, hd] = isoHoy().split('-').map(Number)
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(hy, hm - 1, hd)) / 86400000)
}

function terminoYaEnviado(registro) {
  const fecha = String(registro?.fecha_termino || '').slice(0, 10)
  const alta = String(registro?.aviso_alta_para || '').slice(0, 10)
  return !!fecha && alta === fecha
}

function tabPedido(foco, tabInicial, veHonorarios) {
  const pedido = foco?.tab || tabInicial
  if (pedido === 'honorarios' && !veHonorarios) return 'eventos'
  if (['eventos', 'etapas', 'tareas', 'documentos', 'honorarios'].includes(pedido)) return pedido
  return 'eventos'
}

function marcaFoco(activo) {
  if (!activo) return {}
  return { outline: '2px solid #c9a84c', backgroundColor: '#c9a84c22', borderRadius: '10px' }
}

function idFoco(foco) {
  if (!foco) return null
  if (foco.docId) return `historial-doc-${foco.docId}`
  if (foco.taskId) return `historial-tarea-${foco.taskId}`
  if (foco.stageId) return `historial-etapa-${foco.stageId}`
  return null
}

function useIrAlFoco(foco, listo) {
  useEffect(() => {
    if (!foco || !listo) return undefined
    const id = idFoco(foco)
    if (!id) return undefined
    const timer = setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 160)
    return () => clearTimeout(timer)
  }, [foco, listo])
}

function textoTermino(fecha) {
  const dias = diasHastaTermino(fecha)
  if (dias == null) return null
  if (dias < 0) return { texto: dias === -1 ? 'Venció ayer' : `Venció hace ${-dias} días`, color: '#d63031' }
  if (dias === 0) return { texto: 'Vence hoy', color: '#d63031' }
  if (dias === 1) return { texto: 'Vence mañana', color: '#e17055' }
  if (dias <= 3) return { texto: `Vence en ${dias} días`, color: '#e17055' }
  return { texto: `Vence en ${dias} días`, color: '#636e72' }
}

function BotonAvisoTermino({ registro, enviando, onEnviar, puedeEditar = true }) {
  if (!registro?.fecha_termino) return null
  if (terminoYaEnviado(registro)) {
    return <span style={styles.avisoEnviado}>Enviado</span>
  }
  if (!puedeEditar) return <span style={styles.avisoPendiente}>Sin enviar</span>
  return (
    <button type="button" style={styles.btnAvisoTermino} disabled={enviando} onClick={onEnviar}>
      <Mail size={13} /> {enviando ? 'Enviando...' : 'Enviar aviso de término'}
    </button>
  )
}

async function pedirAvisoTermino({ casoId, registro, clase, tabla }) {
  const res = await notificarTerminoRegistrado({
    caseId: casoId,
    titulo: clase === 'Etapa' ? registro.nombre : registro.titulo,
    fecha: registro.fecha_termino,
    clase,
    registroId: registro.id,
    tabla,
  })
  if (res?.omitido) {
    alert(res.dias < 0 ? 'Esa fecha ya pasó. El aviso no se envía.' : 'Ese aviso ya se había enviado.')
    return
  }
  const n = res?.pdfs || 0
  alert(`Aviso enviado a ${res?.sent_to || 'los destinatarios'}${n ? ` con ${n} PDF` : ''}.`)
}

export default function DetalleCaso({ casoId, onBack, userProfile, tabInicial = null, foco = null }) {
  const [caso, setCaso] = useState(null)
  const veHonorarios = puedeVerHonorarios(userProfile?.rol)
  const [tab, setTab] = useState(() => tabPedido(foco, tabInicial, veHonorarios))
  const [mostrarInforme, setMostrarInforme] = useState(false)
  const [modalEditar, setModalEditar] = useState(false)
  const [clientes, setClientes] = useState([])
  const [editCaso, setEditCaso] = useState({})
  const [editCliente, setEditCliente] = useState({})
  const [juzgados, setJuzgados] = useState([])
  const [nuevoJuzgadoNombre, setNuevoJuzgadoNombre] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [confirmarEliminar, setConfirmarEliminar] = useState(false)
  const [eliminando, setEliminando] = useState(false)

  const [clientesLista, setClientesLista] = useState([])

  const veContacto = veContactoCliente(userProfile?.rol)
  const puedeBorrar = puedeEliminar(userProfile?.rol)

  useEffect(() => { fetchCaso() }, [casoId])

  useEffect(() => {
    setTab(tabPedido(foco, tabInicial, veHonorarios))
  }, [casoId, foco, tabInicial, veHonorarios])

  useEffect(() => {
    supabase.from('clients').select('id, nombre, apellido').order('nombre').order('apellido').then(({ data }) => {
      setClientesLista(data || [])
    })
  }, [])

  const fetchCaso = async () => {
    const clientFields = veContacto
      ? 'id, nombre, apellido, correo, telefono, documento, ciudad, direccion'
      : 'id, nombre, apellido, documento, ciudad'

    let { data, error } = await supabase
      .from('cases')
      .select(`*, clients(${clientFields}), juzgados(id, nombre, ciudad, especialidad)`)
      .eq('id', casoId)
      .single()

    if (error) {
      console.log('fetchCaso con juzgados:', error.message)
      const fallback = await supabase
        .from('cases')
        .select(`*, clients(${clientFields})`)
        .eq('id', casoId)
        .single()
      data = fallback.data
    }

    setCaso(data)
  }

  const abrirEditar = async () => {
    const [{ data: clientesData }, { data: juzgadosData }] = await Promise.all([
      supabase.from('clients').select('id, nombre, apellido').order('nombre').order('apellido'),
      supabase.from('juzgados').select('id, nombre, ciudad').order('nombre'),
    ])
    setClientes(clientesData || [])
    setJuzgados(juzgadosData || [])
    setEditCaso({
      titulo: caso.titulo || '',
      descripcion: caso.descripcion || '',
      numero_radicado: caso.numero_radicado || '',
      ciudad: caso.ciudad || '',
      status: caso.status || 'activo',
      client_id: caso.client_id || '',
      juzgado_id: caso.juzgado_id || '',
      abogado_id: caso.abogado_id || userProfile?.id || ''
    })
    setEditCliente({
      nombre: caso.clients?.nombre || '',
      apellido: caso.clients?.apellido || '',
      correo: caso.clients?.correo || '',
      telefono: caso.clients?.telefono || '',
      documento: caso.clients?.documento || '',
      ciudad: caso.clients?.ciudad || '',
      direccion: caso.clients?.direccion || ''
    })
    setNuevoJuzgadoNombre('')
    setConfirmarEliminar(false)
    setModalEditar(true)
  }

  const crearJuzgadoRapido = async () => {
    if (!nuevoJuzgadoNombre.trim()) return
    const { data, error } = await supabase
      .from('juzgados')
      .insert([{ nombre: nuevoJuzgadoNombre.trim(), ciudad: editCaso.ciudad || null }])
      .select()
      .single()
    if (error) {
      alert('Error al crear juzgado: ' + error.message)
      return
    }
    const { data: lista } = await supabase.from('juzgados').select('id, nombre, ciudad').order('nombre')
    setJuzgados(lista || [])
    setEditCaso({ ...editCaso, juzgado_id: data.id })
    setNuevoJuzgadoNombre('')
  }

  const guardarEdicion = async () => {
    if (!editCaso.titulo.trim()) return
    if (!puedeEditarCaso(userProfile?.rol, caso.status) && !veTodoElDespacho(userProfile?.rol)) {
      alert('Este caso está cerrado. Solo el despacho puede modificarlo.')
      return
    }
    setGuardando(true)
    const casoUpdate = { ...editCaso }
    if (!casoUpdate.client_id) casoUpdate.client_id = null
    if (!casoUpdate.juzgado_id) casoUpdate.juzgado_id = null
    if (!casoUpdate.abogado_id) casoUpdate.abogado_id = userProfile?.id || caso.abogado_id || null
    await supabase.from('cases').update(casoUpdate).eq('id', casoId)
    if (veTodoElDespacho(userProfile?.rol) && (caso.client_id || editCaso.client_id)) {
      const clientId = editCaso.client_id || caso.client_id
      if (clientId && editCliente.nombre.trim()) {
        const clienteUpdate = {
          nombre: editCliente.nombre,
          apellido: editCliente.apellido,
          documento: editCliente.documento,
          ciudad: editCliente.ciudad,
        }
        if (veContacto) {
          clienteUpdate.correo = editCliente.correo
          clienteUpdate.telefono = editCliente.telefono
          clienteUpdate.direccion = editCliente.direccion
        }
        await supabase.from('clients').update(clienteUpdate).eq('id', clientId)
      }
    }
    setGuardando(false)
    setModalEditar(false)
    setConfirmarEliminar(false)
    fetchCaso()
  }

  const eliminarCaso = async () => {
    setEliminando(true)
    try {
      const { data: docs, error: docsError } = await supabase
        .from('documents')
        .select('url')
        .eq('case_id', casoId)
      if (docsError) throw new Error(docsError.message)

      const rutas = (docs || []).map(d => d.url).filter(Boolean)
      for (let i = 0; i < rutas.length; i += 100) {
        const lote = rutas.slice(i, i + 100)
        await supabase.storage.from('documentos').remove(lote)
      }

      const { error } = await supabase.rpc('eliminar_caso', { p_case_id: casoId })
      if (error) throw new Error(error.message)

      setModalEditar(false)
      setConfirmarEliminar(false)
      onBack()
    } catch (err) {
      alert('No se pudo eliminar el caso: ' + (err.message || err))
    } finally {
      setEliminando(false)
    }
  }

  const cerrarEditar = () => {
    setModalEditar(false)
    setConfirmarEliminar(false)
  }

  const statusColor = {
    activo: '#0984e3', en_proceso: '#c9a84c', audiencia: '#6c5ce7',
    cerrado: '#636e72', ganado: '#00b894', perdido: '#d63031'
  }

  if (!caso) return <p style={{ color: '#b2bec3' }}>Cargando...</p>

  const puedeEditar = puedeEditarCaso(userProfile?.rol, caso.status)
  const conCandado = casoConCandado(caso.status)

  return (
    <div>
      {/* BACK + ACCIONES */}
      <div style={styles.topActions}>
        <button style={styles.backBtn} onClick={onBack}>
          <ArrowLeft size={18} /> Volver a casos
        </button>
        <div style={styles.accionesGrupo}>
          {puedeEditar ? (
            <button style={styles.btnEditar} onClick={abrirEditar}>
              <Pencil size={15} /> Editar caso
            </button>
          ) : (
            <span style={styles.candadoBadge}>Caso cerrado · solo lectura</span>
          )}
          <button style={styles.btnInforme} onClick={() => setMostrarInforme(true)}>
            Generar informe
          </button>
        </div>
      </div>

      {mostrarInforme && (
        <InformeCliente casoId={casoId} autorId={userProfile?.id} onClose={() => setMostrarInforme(false)} />
      )}

      {/* HEADER CASO */}
      <div style={styles.casoHeader}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={styles.headerTop}>
            <span style={{
              ...styles.badge,
              backgroundColor: (statusColor[caso.status] || '#636e72') + '18',
              color: statusColor[caso.status] || '#636e72',
            }}>
              {caso.status?.replace('_', ' ')}
            </span>
            {conCandado && (
              <span style={{ ...styles.badge, backgroundColor: '#636e7218', color: '#636e72' }}>
                Candado
              </span>
            )}
            {caso.numero_radicado && <span style={styles.radicado}>{caso.numero_radicado}</span>}
          </div>
          <h2 style={styles.casoTitulo}>{caso.titulo}</h2>
          {caso.descripcion && <p style={styles.casoDesc}>{caso.descripcion}</p>}
        </div>
        <div style={styles.casoMeta}>
          <div style={styles.metaItem}>
            <span style={styles.metaLabel}>Cliente</span>
            <span style={styles.metaValue}>
              {caso.clients
                ? `${caso.clients.nombre} ${caso.clients.apellido || ''}`
                : '—'}
            </span>
          </div>
          <div style={styles.metaItem}>
            <span style={styles.metaLabel}>Juzgado</span>
            <span style={styles.metaValue}>{caso.juzgados?.nombre || '—'}</span>
          </div>
          <div style={styles.metaItem}>
            <span style={styles.metaLabel}>Ciudad</span>
            <span style={styles.metaValue}>{caso.ciudad || caso.juzgados?.ciudad || '—'}</span>
          </div>
          <div style={styles.metaItem}>
            <span style={styles.metaLabel}>Apertura</span>
            <span style={styles.metaValue}>{caso.fecha_apertura ? new Date(caso.fecha_apertura).toLocaleDateString('es-CO') : '—'}</span>
          </div>
        </div>
      </div>

      <PartesCaso
        casoId={casoId}
        clientes={clientesLista}
        puedeEditar={puedeEditar}
        puedeBorrar={puedeBorrar && puedeEditar}
      />

      {modalEditar && (
        <div style={styles.overlay}>
          <div style={{ ...styles.modal, maxWidth: '560px', maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={styles.modalHeader}>
              <h3>Editar caso</h3>
              <button style={styles.closeBtn} onClick={cerrarEditar}><X size={20} /></button>
            </div>
            <div style={styles.form}>
              <p style={styles.sectionLabel}>Datos del caso</p>
              <input style={styles.input} placeholder="Título *" value={editCaso.titulo} onChange={e => setEditCaso({ ...editCaso, titulo: e.target.value })} />
              <textarea style={{ ...styles.input, height: '80px', resize: 'none' }} placeholder="Descripción" value={editCaso.descripcion} onChange={e => setEditCaso({ ...editCaso, descripcion: e.target.value })} />
              <select
                style={styles.input}
                value={editCaso.client_id}
                onChange={async e => {
                  const clientId = e.target.value
                  setEditCaso({ ...editCaso, client_id: clientId })
                  if (!clientId) {
                    setEditCliente({ nombre: '', apellido: '', correo: '', telefono: '', documento: '', ciudad: '', direccion: '' })
                    return
                  }
                  const { data } = await supabase.from('clients').select('*').eq('id', clientId).single()
                  if (data) {
                    setEditCliente({
                      nombre: data.nombre || '',
                      apellido: data.apellido || '',
                      correo: data.correo || '',
                      telefono: data.telefono || '',
                      documento: data.documento || '',
                      ciudad: data.ciudad || '',
                      direccion: data.direccion || ''
                    })
                  }
                }}
              >
                <option value="">Sin cliente</option>
                {clientes.map(c => (
                  <option key={c.id} value={c.id}>{c.nombre} {c.apellido || ''}</option>
                ))}
              </select>
              <input style={styles.input} placeholder="Número de radicado" value={editCaso.numero_radicado} onChange={e => setEditCaso({ ...editCaso, numero_radicado: e.target.value })} />
              <input style={styles.input} placeholder="Ciudad" value={editCaso.ciudad} onChange={e => setEditCaso({ ...editCaso, ciudad: e.target.value })} />
              <select style={styles.input} value={editCaso.juzgado_id || ''} onChange={e => setEditCaso({ ...editCaso, juzgado_id: e.target.value })}>
                <option value="">Sin juzgado</option>
                {juzgados.map(j => (
                  <option key={j.id} value={j.id}>{j.nombre}{j.ciudad ? ` (${j.ciudad})` : ''}</option>
                ))}
              </select>
              <div style={{ display: 'flex', gap: '8px' }}>
                <input
                  style={styles.input}
                  placeholder="O crear juzgado nuevo..."
                  value={nuevoJuzgadoNombre}
                  onChange={e => setNuevoJuzgadoNombre(e.target.value)}
                />
                <button
                  type="button"
                  style={styles.btnCrearJuzgado}
                  onClick={crearJuzgadoRapido}
                  disabled={!nuevoJuzgadoNombre.trim()}
                >
                  Crear
                </button>
              </div>
              <select style={styles.input} value={editCaso.status} onChange={e => setEditCaso({ ...editCaso, status: e.target.value })}>
                <option value="activo">Activo</option>
                <option value="en_proceso">En proceso</option>
                <option value="audiencia">Audiencia</option>
                <option value="cerrado">Cerrado</option>
                <option value="ganado">Ganado</option>
                <option value="perdido">Perdido</option>
              </select>

              {(editCaso.client_id || caso.client_id) && veTodoElDespacho(userProfile?.rol) && (
                <>
                  <p style={styles.sectionLabel}>Info del cliente</p>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                    <input style={styles.input} placeholder="Nombre" value={editCliente.nombre} onChange={e => setEditCliente({ ...editCliente, nombre: e.target.value })} />
                    <input style={styles.input} placeholder="Apellido" value={editCliente.apellido} onChange={e => setEditCliente({ ...editCliente, apellido: e.target.value })} />
                  </div>
                  <input style={styles.input} placeholder="Documento" value={editCliente.documento} onChange={e => setEditCliente({ ...editCliente, documento: e.target.value })} />
                  {veContacto && (
                    <>
                      <input style={styles.input} placeholder="Correo" value={editCliente.correo} onChange={e => setEditCliente({ ...editCliente, correo: e.target.value })} />
                      <input style={styles.input} placeholder="Teléfono" value={editCliente.telefono} onChange={e => setEditCliente({ ...editCliente, telefono: e.target.value })} />
                      <input style={styles.input} placeholder="Dirección" value={editCliente.direccion} onChange={e => setEditCliente({ ...editCliente, direccion: e.target.value })} />
                    </>
                  )}
                  <input style={styles.input} placeholder="Ciudad" value={editCliente.ciudad} onChange={e => setEditCliente({ ...editCliente, ciudad: e.target.value })} />
                </>
              )}

              <button style={styles.btnGuardar} onClick={guardarEdicion} disabled={guardando}>
                {guardando ? 'Guardando...' : 'Guardar cambios'}
              </button>

              {puedeBorrar && (!confirmarEliminar ? (
                <button style={styles.btnEliminar} onClick={() => setConfirmarEliminar(true)}>
                  Eliminar caso
                </button>
              ) : (
                <div style={styles.confirmBox}>
                  <p style={styles.confirmText}>
                    ¿Seguro que deseas eliminar el caso <strong>{caso.titulo}</strong>? Esta acción no se puede deshacer.
                  </p>
                  <div style={styles.confirmActions}>
                    <button style={styles.btnCancelar} onClick={() => setConfirmarEliminar(false)} disabled={eliminando}>
                      Cancelar
                    </button>
                    <button style={styles.btnConfirmarEliminar} onClick={eliminarCaso} disabled={eliminando}>
                      {eliminando ? 'Eliminando...' : 'Sí, eliminar definitivamente'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TABS */}
      <div style={styles.tabs}>
        {[
          { id: 'eventos', label: 'Actuaciones', icon: MessageSquare },
          { id: 'etapas', label: 'Proceso', icon: TrendingUp },
          { id: 'tareas', label: 'Tareas', icon: CheckSquare },
          { id: 'documentos', label: 'Documentos', icon: FileText },
          ...(veHonorarios ? [{ id: 'honorarios', label: 'Honorarios', icon: Wallet }] : []),
        ].map(t => {
          const Icon = t.icon
          const activo = tab === t.id
          return (
            <button
              key={t.id}
              style={{
                ...styles.tab,
                backgroundColor: activo ? '#1a1a2e' : 'transparent',
                color: activo ? '#c9a84c' : '#8b949e',
              }}
              onClick={() => setTab(t.id)}
            >
              <Icon size={15} /> {t.label}
            </button>
          )
        })}
      </div>

      {/* CONTENIDO */}
      {tab === 'eventos' && <EventosTab casoId={casoId} puedeEditar={puedeEditar} />}
      {tab === 'etapas' && <EtapasTab casoId={casoId} autorId={userProfile?.id} foco={foco} puedeBorrar={puedeBorrar && puedeEditar} puedeEditar={puedeEditar} />}
      {tab === 'tareas' && <TareasTab casoId={casoId} autorId={userProfile?.id} foco={foco} puedeBorrar={puedeBorrar && puedeEditar} puedeEditar={puedeEditar} />}
      {tab === 'documentos' && <DocumentosTab casoId={casoId} autorId={userProfile?.id} foco={foco} puedeBorrar={puedeBorrar && puedeEditar} puedeEditar={puedeEditar} />}
      {tab === 'honorarios' && veHonorarios && (
        <HonorariosTab
          casoId={casoId}
          puedeEditar={puedeEditar}
          puedeBorrar={puedeBorrar && puedeEditar}
        />
      )}
    </div>
  )
}

// ── EVENTOS ──
function EventosTab({ casoId, puedeEditar = true }) {
  const [eventos, setEventos] = useState([])
  const [nuevo, setNuevo] = useState('')
  const [tipo, setTipo] = useState('actuacion')

  useEffect(() => { fetchEventos() }, [casoId])

  const fetchEventos = async () => {
    const { data } = await supabase.from('events').select('*').eq('case_id', casoId).order('creado_en', { ascending: false })
    setEventos(data || [])
  }

  const agregar = async () => {
    if (!nuevo.trim()) return
    await supabase.from('events').insert([{
      case_id: casoId,
      descripcion: nuevo,
      tipo,
      creado_en: new Date().toISOString(),
    }])
    setNuevo('')
    fetchEventos()
  }

  const tipoColor = { actuacion: '#0984e3', audiencia: '#6c5ce7', notificacion: '#c9a84c', decision: '#00b894', otro: '#636e72' }

  return (
    <div style={styles.tabContent}>
      {puedeEditar && (
        <div style={styles.inputRow}>
          <select style={{ ...styles.input, maxWidth: '160px' }} value={tipo} onChange={e => setTipo(e.target.value)}>
            <option value="actuacion">Actuación</option>
            <option value="audiencia">Audiencia</option>
            <option value="notificacion">Notificación</option>
            <option value="decision">Decisión</option>
            <option value="otro">Otro</option>
          </select>
          <textarea style={{ ...styles.textarea, flex: 1 }} placeholder="Describe la actuación..." value={nuevo} onChange={e => setNuevo(e.target.value)} />
          <button style={styles.btnAgregar} onClick={agregar}><Plus size={18} /> Agregar</button>
        </div>
      )}
      {eventos.length === 0 ? (
        <p style={{ color: '#b2bec3', textAlign: 'center', padding: '40px' }}>No hay actuaciones</p>
      ) : (
        eventos.map(e => (
          <div key={e.id} style={styles.eventoCard}>
            <div style={{ ...styles.eventoBadge, backgroundColor: tipoColor[e.tipo] + '20', color: tipoColor[e.tipo] }}>{e.tipo}</div>
            <div style={{ flex: 1 }}>
              <p style={styles.eventoTexto}>{e.descripcion}</p>
              <span style={styles.eventoFecha}>{new Date(e.creado_en).toLocaleDateString('es-CO')}</span>
            </div>
          </div>
        ))
      )}
    </div>
  )
}

// ── ETAPAS ──
function EtapasTab({ casoId, autorId = null, foco = null, puedeBorrar = true, puedeEditar = true }) {
  const [etapas, setEtapas] = useState([])
  const [docsPorEtapa, setDocsPorEtapa] = useState({})
  const [docsPorTarea, setDocsPorTarea] = useState({})
  const [tareasPorEtapa, setTareasPorEtapa] = useState({})
  const [expandida, setExpandida] = useState(foco?.tab === 'etapas' ? foco.stageId || null : null)
  const [modalNueva, setModalNueva] = useState(false)
  const [nueva, setNueva] = useState({ nombre: '', notas: '' })
  const [nuevaTarea, setNuevaTarea] = useState({})
  const [fechaNuevaTarea, setFechaNuevaTarea] = useState({})
  const [terminoNuevaTarea, setTerminoNuevaTarea] = useState({})
  const [subiendoStage, setSubiendoStage] = useState(null)
  const [subiendoTarea, setSubiendoTarea] = useState(null)
  const [enviandoTermino, setEnviandoTermino] = useState(null)
  const [enviandoDoc, setEnviandoDoc] = useState(null)
  const [vistaDoc, setVistaDoc] = useState(null)
  const [modalEnviar, setModalEnviar] = useState(null)
  const [envioSel, setEnvioSel] = useState({ nota: false, tareas: {}, docs: {} })
  const [destino, setDestino] = useState('cliente')
  const [contactos, setContactos] = useState(null)
  const [arrastrandoId, setArrastrandoId] = useState(null)
  const [sobreId, setSobreId] = useState(null)
  const [etapaAEliminar, setEtapaAEliminar] = useState(null)
  const [eliminandoEtapa, setEliminandoEtapa] = useState(null)
  const arrastreRef = useRef(null)

  useEffect(() => { fetchTodo() }, [casoId])
  useEffect(() => {
    if (foco?.tab === 'etapas' && foco.stageId) setExpandida(foco.stageId)
  }, [foco])
  useIrAlFoco(foco?.tab === 'etapas' ? foco : null, etapas.length > 0 && (!foco?.stageId || expandida === foco.stageId))
  useEffect(() => () => { if (vistaDoc?.url) URL.revokeObjectURL(vistaDoc.url) }, [vistaDoc])

  const fetchTodo = async () => {
    const { data: etapasData } = await supabase
      .from('case_stages')
      .select('*')
      .eq('case_id', casoId)
      .order('orden', { ascending: true })
    setEtapas(etapasData || [])

    const { data: docs } = await supabase
      .from('documents')
      .select('*')
      .eq('case_id', casoId)
    const docsEtapaMap = {}
    const docsTareaMap = {}
    ;(docs || []).forEach(d => {
      if (d.task_id) {
        if (!docsTareaMap[d.task_id]) docsTareaMap[d.task_id] = []
        docsTareaMap[d.task_id].push(d)
      } else if (d.stage_id) {
        if (!docsEtapaMap[d.stage_id]) docsEtapaMap[d.stage_id] = []
        docsEtapaMap[d.stage_id].push(d)
      }
    })
    setDocsPorEtapa(docsEtapaMap)
    setDocsPorTarea(docsTareaMap)

    const { data: tareas } = await supabase
      .from('tasks')
      .select('*')
      .eq('case_id', casoId)
      .not('stage_id', 'is', null)
      .order('creado_en', { ascending: true })
    const tareasMap = {}
    ;(tareas || []).forEach(t => {
      if (!tareasMap[t.stage_id]) tareasMap[t.stage_id] = []
      tareasMap[t.stage_id].push(t)
    })
    setTareasPorEtapa(tareasMap)
  }

  const cambiarEstado = async (id, estado) => {
    const update = { estado }
    if (estado === 'completado') update.fecha_completado = new Date().toISOString()
    await supabase.from('case_stages').update(update).eq('id', id)
    fetchTodo()
  }

  const guardarCampo = async (id, campos) => {
    const payload = { ...campos }
    if (Object.prototype.hasOwnProperty.call(campos, 'notas')) {
      const texto = (campos.notas || '').trim()
      const actual = etapas.find((e) => e.id === id)
      if (!texto) payload.notas_en = null
      else if (!actual?.notas_en) payload.notas_en = new Date().toISOString()
    }
    await supabase.from('case_stages').update(payload).eq('id', id)
    fetchTodo()
  }

  const moverEtapa = async (origenId, destinoId) => {
    if (!puedeEditar || !origenId || !destinoId || origenId === destinoId) return
    const desde = etapas.findIndex(e => e.id === origenId)
    const hasta = etapas.findIndex(e => e.id === destinoId)
    if (desde < 0 || hasta < 0) return

    const siguiente = [...etapas]
    const [movida] = siguiente.splice(desde, 1)
    siguiente.splice(hasta, 0, movida)
    const ordenPrevio = new Map(etapas.map(e => [e.id, e.orden]))
    const reordenadas = siguiente.map((e, i) => ({ ...e, orden: i + 1 }))
    setEtapas(reordenadas)

    const cambios = reordenadas.filter(e => e.orden !== ordenPrevio.get(e.id))
    const resultados = await Promise.all(
      cambios.map(e => supabase.from('case_stages').update({ orden: e.orden }).eq('id', e.id))
    )
    const fallo = resultados.find(r => r.error)
    if (fallo) {
      alert('No se pudo guardar el nuevo orden: ' + fallo.error.message)
      fetchTodo()
    }
  }

  const eliminarEtapa = async (etapa) => {
    setEliminandoEtapa(etapa.id)
    try {
      const { data: tareasDb, error: tareasError } = await supabase
        .from('tasks')
        .select('id')
        .eq('stage_id', etapa.id)
      if (tareasError) throw new Error(tareasError.message)

      const tareaIds = (tareasDb || []).map(t => t.id)
      const { data: docsEtapa, error: docsError } = await supabase
        .from('documents')
        .select('id, url')
        .eq('stage_id', etapa.id)
      if (docsError) throw new Error(docsError.message)

      let docsTarea = []
      if (tareaIds.length) {
        const { data, error } = await supabase
          .from('documents')
          .select('id, url')
          .in('task_id', tareaIds)
        if (error) throw new Error(error.message)
        docsTarea = data || []
      }

      const docsMap = new Map()
      ;[...(docsEtapa || []), ...docsTarea].forEach(doc => {
        if (doc?.id) docsMap.set(doc.id, doc)
      })
      const docs = [...docsMap.values()]

      if (vistaDoc && docs.some(d => d.id === vistaDoc.id)) {
        if (vistaDoc.url) URL.revokeObjectURL(vistaDoc.url)
        setVistaDoc(null)
      }

      if (docs.length) {
        const rutas = docs.map(d => d.url).filter(Boolean)
        if (rutas.length) {
          const { error: storageError } = await supabase.storage.from('documentos').remove(rutas)
          if (storageError) throw new Error(storageError.message)
        }
        const { error } = await supabase.from('documents').delete().in('id', docs.map(d => d.id))
        if (error) throw new Error(error.message)
      }

      if (tareaIds.length) {
        const { error } = await supabase.from('tasks').delete().in('id', tareaIds)
        if (error) throw new Error(error.message)
      }

      const { error: eventosError } = await supabase
        .from('events')
        .update({ stage_id: null })
        .eq('stage_id', etapa.id)
      if (eventosError) throw new Error(eventosError.message)

      const { error } = await supabase.from('case_stages').delete().eq('id', etapa.id)
      if (error) throw new Error(error.message)

      if (expandida === etapa.id) setExpandida(null)
      setEtapaAEliminar(null)
      await fetchTodo()
    } catch (err) {
      alert('No se pudo eliminar la etapa: ' + (err.message || err))
      fetchTodo()
    } finally {
      setEliminandoEtapa(null)
    }
  }

  const agregarEtapa = async () => {
    if (!nueva.nombre.trim()) return
    const maxOrden = etapas.length > 0 ? Math.max(...etapas.map(e => e.orden)) : 0
    const textoNotas = (nueva.notas || '').trim()
    await supabase.from('case_stages').insert([{
      case_id: casoId,
      nombre: nueva.nombre,
      notas: nueva.notas,
      notas_en: textoNotas ? new Date().toISOString() : null,
      orden: maxOrden + 1,
      estado: 'pendiente'
    }])
    setModalNueva(false)
    setNueva({ nombre: '', notas: '' })
    fetchTodo()
  }

  const subirDocEtapa = async (stageId, e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setSubiendoStage(stageId)
    const path = `${casoId}/${stageId}/${Date.now()}_${file.name}`
    const { error: uploadError } = await supabase.storage.from('documentos').upload(path, file)
    if (!uploadError) {
      const { error: dbError } = await insertarDocumento({
        case_id: casoId,
        stage_id: stageId,
        nombre: file.name,
        tipo_documento: file.type,
        url: path,
        creado_por: autorId,
      })
      if (dbError) alert('No se pudo guardar el documento: ' + dbError.message)
      await fetchTodo()
    }
    setSubiendoStage(null)
    e.target.value = ''
  }

  const subirDocTarea = async (taskId, stageId, e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setSubiendoTarea(taskId)
    const path = `${casoId}/tareas/${taskId}/${Date.now()}_${file.name}`
    const { error: uploadError } = await supabase.storage.from('documentos').upload(path, file)
    if (!uploadError) {
      const { error: dbError } = await insertarDocumento({
        case_id: casoId,
        stage_id: stageId || null,
        task_id: taskId,
        nombre: file.name,
        tipo_documento: file.type,
        url: path,
        creado_por: autorId,
      })
      if (dbError) {
        alert('Ejecuta en Supabase el SQL documents_task_id.sql.\n' + dbError.message)
      } else {
        await fetchTodo()
      }
    } else {
      alert('Error al subir: ' + uploadError.message)
    }
    setSubiendoTarea(null)
    e.target.value = ''
  }

  const eliminarDocEtapa = async (doc) => {
    if (vistaDoc?.id === doc.id) {
      if (vistaDoc.url) URL.revokeObjectURL(vistaDoc.url)
      setVistaDoc(null)
    }
    await supabase.storage.from('documentos').remove([doc.url])
    await supabase.from('documents').delete().eq('id', doc.id)
    fetchTodo()
  }

  const visualizarDocEtapa = async (doc) => {
    if (vistaDoc?.url) URL.revokeObjectURL(vistaDoc.url)
    const { data } = await supabase.storage.from('documentos').download(doc.url)
    if (!data) return
    setVistaDoc({ ...doc, url: URL.createObjectURL(data) })
  }

  const enviarDocAlCliente = async (doc) => {
    if (!doc?.id) return
    setEnviandoDoc(doc.id)
    try {
      const res = await notificarDocumentoCliente(doc)
      alert(
        res.attached
          ? `Correo enviado a ${res.sent_to} con el archivo adjunto.`
          : `Correo enviado a ${res.sent_to}. El archivo era muy grande para adjuntarlo.`
      )
    } catch (err) {
      alert('No se pudo enviar el correo: ' + (err.message || err) + (doc.nombre ? `\n(${doc.nombre})` : ''))
    } finally {
      setEnviandoDoc(null)
    }
  }

  const abrirModalEnviar = async (etapa) => {
    setModalEnviar(etapa)
    setEnvioSel({ nota: false, tareas: {}, docs: {} })
    setDestino('cliente')
    setContactos(null)
    let { data, error } = await supabase
      .from('cases')
      .select('abogado_id, clients(nombre, apellido, correo), users!abogado_id(nombre, apellido, email)')
      .eq('id', casoId)
      .maybeSingle()
    if (error) {
      const fallback = await supabase
        .from('cases')
        .select('abogado_id, clients(nombre, apellido), users!abogado_id(nombre, apellido)')
        .eq('id', casoId)
        .maybeSingle()
      data = fallback.data
    }
    const cli = Array.isArray(data?.clients) ? data.clients[0] : data?.clients
    const abo = Array.isArray(data?.users) ? data.users[0] : data?.users
    setContactos({
      abogadoId: data?.abogado_id || null,
      clienteNombre: `${cli?.nombre || ''} ${cli?.apellido || ''}`.trim(),
      clienteCorreo: cli?.correo || '',
      abogadoNombre: `${abo?.nombre || ''} ${abo?.apellido || ''}`.trim(),
      abogadoCorreo: abo?.email || '',
    })
  }

  const toggleEnvioDoc = (docId) => {
    setEnvioSel((prev) => ({ ...prev, docs: { ...prev.docs, [docId]: !prev.docs[docId] } }))
  }

  const toggleEnvioTarea = (tareaId) => {
    setEnvioSel((prev) => ({ ...prev, tareas: { ...prev.tareas, [tareaId]: !prev.tareas[tareaId] } }))
  }

  const enviarSeleccionEtapa = async () => {
    if (!modalEnviar) return
    const docsEtapa = docsPorEtapa[modalEnviar.id] || []
    const tareas = tareasPorEtapa[modalEnviar.id] || []
    const docsElegidos = [
      ...docsEtapa.filter((d) => envioSel.docs[d.id]),
      ...tareas.flatMap((t) => (docsPorTarea[t.id] || []).filter((d) => envioSel.docs[d.id])),
    ]
    const eligioNota = envioSel.nota && !!(modalEnviar.notas || '').trim()
    const eligioTarea = tareas.some((t) => envioSel.tareas[t.id])

    if (!docsElegidos.length && !eligioNota && !eligioTarea) {
      alert('Selecciona al menos un documento, una nota o una tarea.')
      return
    }
    if (destino === 'abogado' && contactos && !contactos.abogadoId) {
      alert('Este proceso no tiene un abogado asignado.')
      return
    }

    setEnviandoDoc(modalEnviar.id)
    try {
      const res = await notificarActuacionCliente({
        caseId: casoId,
        stageId: modalEnviar.id,
        documentIds: docsElegidos.map((d) => d.id),
        nota: eligioNota ? modalEnviar.notas : null,
        tareas: tareas.filter((t) => envioSel.tareas[t.id]).map((t) => t.titulo),
        destinatario: destino,
      })
      const omitidos = res.omitted?.length ? `\nNo se adjuntaron por tamaño: ${res.omitted.join(', ')}.` : ''
      const nAdj = res.attached_count || 0
      alert(
        `Correo enviado a ${res.sent_to}` +
          (nAdj ? ` con ${nAdj} archivo${nAdj === 1 ? '' : 's'} adjunto${nAdj === 1 ? '' : 's'}.` : '.') +
          omitidos
      )
      setModalEnviar(null)
    } catch (err) {
      alert('No se pudo enviar el correo: ' + (err.message || err))
    } finally {
      setEnviandoDoc(null)
    }
  }

  const cerrarVistaDoc = () => {
    if (vistaDoc?.url) URL.revokeObjectURL(vistaDoc.url)
    setVistaDoc(null)
  }

  const esImagen = (tipo) => tipo?.startsWith('image/')
  const esPdf = (tipo, nombre) => tipo?.includes('pdf') || nombre?.toLowerCase().endsWith('.pdf')

  const agregarTareaEtapa = async (stageId) => {
    const titulo = (nuevaTarea[stageId] || '').trim()
    if (!titulo) return
    const fecha = fechaNuevaTarea[stageId] || null
    const termino = terminoNuevaTarea[stageId] || null
    const { error } = await insertarTarea({
      case_id: casoId,
      stage_id: stageId,
      titulo,
      fecha,
      fecha_termino: termino,
      creado_por: autorId,
    })
    if (error) {
      alert('No se pudo crear la tarea: ' + error.message)
      return
    }
    setNuevaTarea({ ...nuevaTarea, [stageId]: '' })
    setFechaNuevaTarea({ ...fechaNuevaTarea, [stageId]: '' })
    setTerminoNuevaTarea({ ...terminoNuevaTarea, [stageId]: '' })
    fetchTodo()
  }

  const guardarFechaTarea = async (tarea, fecha) => {
    const { error } = await supabase.from('tasks').update({ fecha: fecha || null }).eq('id', tarea.id)
    if (error) alert('No se pudo guardar la fecha: ' + error.message)
    else fetchTodo()
  }

  const guardarTerminoTarea = async (tarea, fecha) => {
    const { error } = await supabase.from('tasks').update({
      fecha_termino: fecha || null,
      aviso_3d_para: null,
      aviso_vence_para: null,
    }).eq('id', tarea.id)
    if (error) alert('No se pudo guardar el término: ' + error.message)
    else fetchTodo()
  }

  const guardarTerminoEtapa = async (etapa, fecha) => {
    const { error } = await supabase.from('case_stages').update({
      fecha_termino: fecha || null,
      aviso_3d_para: null,
      aviso_vence_para: null,
    }).eq('id', etapa.id)
    if (error) alert('No se pudo guardar el término: ' + error.message)
    else fetchTodo()
  }

  const enviarAviso = async (registro, clase, tabla) => {
    const clave = `${tabla}:${registro.id}`
    setEnviandoTermino(clave)
    try {
      await pedirAvisoTermino({ casoId, registro, clase, tabla })
      fetchTodo()
    } catch (err) {
      alert('No se pudo enviar el aviso: ' + (err.message || err))
    } finally {
      setEnviandoTermino(null)
    }
  }

  const toggleTareaEtapa = async (id, completado) => {
    await supabase.from('tasks').update({
      completado: !completado,
      fecha_completado: !completado ? new Date().toISOString() : null
    }).eq('id', id)
    fetchTodo()
  }

  const eliminarTareaEtapa = async (id) => {
    const docs = docsPorTarea[id] || []
    if (docs.length > 0) {
      await supabase.storage.from('documentos').remove(docs.map(d => d.url))
      await supabase.from('documents').delete().in('id', docs.map(d => d.id))
    }
    await supabase.from('tasks').delete().eq('id', id)
    fetchTodo()
  }

  const completadas = etapas.filter(e => e.estado === 'completado').length
  const progreso = etapas.length > 0 ? Math.round((completadas / etapas.length) * 100) : 0
  const estadoColor = { pendiente: '#b2bec3', en_proceso: '#c9a84c', completado: '#00b894', omitido: '#636e72' }

  return (
    <div style={styles.tabContent}>
      {puedeEditar && (
        <button style={styles.btnNuevo} onClick={() => setModalNueva(true)}><Plus size={16} /> Agregar etapa</button>
      )}

      {etapas.length > 0 && (
        <div style={styles.progresoBox}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
            <span style={{ fontSize: '13px', color: '#636e72' }}>Progreso</span>
            <span style={{ fontSize: '13px', fontWeight: '700' }}>{progreso}%</span>
          </div>
          <div style={{ height: '8px', backgroundColor: '#dfe6e9', borderRadius: '4px', overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${progreso}%`, backgroundColor: '#00b894', borderRadius: '4px' }} />
          </div>
          <p style={{ fontSize: '12px', color: '#b2bec3', marginTop: '6px' }}>{completadas} de {etapas.length} etapas completadas</p>
        </div>
      )}

      {etapas.length === 0 ? (
        <p style={{ color: '#b2bec3', textAlign: 'center', padding: '40px' }}>No hay etapas</p>
      ) : (
        etapas.map(etapa => {
          const abierta = expandida === etapa.id
          const docs = docsPorEtapa[etapa.id] || []
          const tareas = tareasPorEtapa[etapa.id] || []
          const docsTareasCount = tareas.reduce((n, t) => n + (docsPorTarea[t.id]?.length || 0), 0)
          const esArrastre = arrastrandoId === etapa.id
          const esDestino = sobreId === etapa.id && arrastrandoId && arrastrandoId !== etapa.id
          return (
            <div
              key={etapa.id}
              id={`historial-etapa-${etapa.id}`}
              style={{
                ...styles.etapaCard,
                ...marcaFoco(foco?.tab === 'etapas' && !foco.taskId && !foco.docId && foco.stageId === etapa.id),
                opacity: esArrastre ? 0.45 : 1,
                border: esDestino ? '1px solid #c9a84c' : '1px solid #eef0f3',
              }}
              onDragOver={ev => {
                if (!puedeEditar || !arrastreRef.current) return
                ev.preventDefault()
                ev.dataTransfer.dropEffect = 'move'
                if (sobreId !== etapa.id) setSobreId(etapa.id)
              }}
              onDrop={ev => {
                ev.preventDefault()
                const origen = ev.dataTransfer.getData('text/plain') || arrastreRef.current
                moverEtapa(origen, etapa.id)
                arrastreRef.current = null
                setArrastrandoId(null)
                setSobreId(null)
              }}
            >
              {puedeEditar && (
                <div
                  draggable
                  title="Arrastrar para cambiar el orden"
                  style={styles.etapaMover}
                  onDragStart={ev => {
                    arrastreRef.current = etapa.id
                    ev.dataTransfer.effectAllowed = 'move'
                    ev.dataTransfer.setData('text/plain', etapa.id)
                    setArrastrandoId(etapa.id)
                  }}
                  onDragEnd={() => {
                    arrastreRef.current = null
                    setArrastrandoId(null)
                    setSobreId(null)
                  }}
                >
                  <GripVertical size={16} />
                </div>
              )}
              <div style={{ ...styles.etapaCirculo, borderColor: estadoColor[etapa.estado] }}>
                <div style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: estadoColor[etapa.estado] }} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <button
                    style={styles.etapaNombreBtn}
                    onClick={() => setExpandida(abierta ? null : etapa.id)}
                  >
                    <span style={{ fontSize: '14px', fontWeight: '600', color: '#1a1a2e' }}>{etapa.nombre}</span>
                    <span style={{ fontSize: '11px', color: '#b2bec3' }}>
                      {docs.length + docsTareasCount} docs · {tareas.length} tareas {abierta ? '▲' : '▼'}
                      {etapa.fecha_termino && textoTermino(etapa.fecha_termino) && (
                        <span style={{ fontWeight: 700 }}>
                          <span style={{ color: textoTermino(etapa.fecha_termino).color }}>
                            {' '}· Término: {textoTermino(etapa.fecha_termino).texto}
                          </span>
                          <span style={{ color: terminoYaEnviado(etapa) ? '#00b894' : '#e17055' }}>
                            {' '}· {terminoYaEnviado(etapa) ? 'Aviso enviado' : 'Aviso sin enviar'}
                          </span>
                        </span>
                      )}
                    </span>
                  </button>
                  <div style={styles.etapaAcciones}>
                    <select
                      style={{ ...styles.selectEstado, color: estadoColor[etapa.estado] }}
                      value={etapa.estado}
                      onChange={e => cambiarEstado(etapa.id, e.target.value)}
                    >
                      <option value="pendiente">Pendiente</option>
                      <option value="en_proceso">En proceso</option>
                      <option value="completado">Completado</option>
                      <option value="omitido">Omitido</option>
                    </select>
                    {puedeEditar && (
                      <button
                        style={styles.btnMail}
                        onClick={() => abrirModalEnviar(etapa)}
                        disabled={enviandoDoc === etapa.id}
                        title="Notificar al cliente lo de esta etapa"
                      >
                        <Mail size={14} /> {enviandoDoc === etapa.id ? 'Enviando...' : 'Enviar'}
                      </button>
                    )}
                    {puedeBorrar && (
                      <button
                        style={styles.btnEtapaEliminar}
                        onClick={() => setEtapaAEliminar(etapaAEliminar?.id === etapa.id ? null : etapa)}
                        disabled={eliminandoEtapa === etapa.id}
                        title="Eliminar etapa"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>

                {puedeBorrar && etapaAEliminar?.id === etapa.id && (
                  <div style={{ ...styles.confirmBox, marginTop: '10px' }}>
                    <p style={styles.confirmText}>
                      ¿Eliminar la etapa <strong>{etapa.nombre}</strong>? Se borran sus notas, tareas y documentos. No se puede deshacer. Si hay una cuota de honorarios ligada a esta etapa, la cuota se conserva en el caso.
                    </p>
                    <div style={styles.confirmActions}>
                      <button style={styles.btnCancelar} onClick={() => setEtapaAEliminar(null)} disabled={!!eliminandoEtapa}>
                        Cancelar
                      </button>
                      <button style={styles.btnConfirmarEliminar} onClick={() => eliminarEtapa(etapa)} disabled={!!eliminandoEtapa}>
                        {eliminandoEtapa === etapa.id ? 'Eliminando...' : 'Sí, eliminar'}
                      </button>
                    </div>
                  </div>
                )}

                {etapa.fecha_termino && (
                  <div style={styles.terminoFila}>
                    <BotonAvisoTermino
                      registro={etapa}
                      puedeEditar={puedeEditar}
                      enviando={enviandoTermino === `case_stages:${etapa.id}`}
                      onEnviar={() => enviarAviso(etapa, 'Etapa', 'case_stages')}
                    />
                  </div>
                )}
                {etapa.fecha && (
                  <p style={{ fontSize: '12px', color: '#636e72', marginTop: '4px' }}>
                    📅 {new Date(etapa.fecha + 'T12:00:00').toLocaleDateString('es-CO')}
                  </p>
                )}
                {etapa.notas && !abierta && (
                  <p style={{ fontSize: '13px', color: '#636e72', marginTop: '4px' }}>{etapa.notas}</p>
                )}

                {abierta && (
                  <div style={styles.etapaDetalle}>
                    <label style={styles.etapaLabel}>Fecha</label>
                    <input
                      type="date"
                      style={styles.input}
                      value={etapa.fecha || ''}
                      onChange={e => guardarCampo(etapa.id, { fecha: e.target.value || null })}
                    />

                    <label style={styles.etapaLabel}>Término</label>
                    <div style={styles.terminoFila}>
                      <input
                        type="date"
                        style={{ ...styles.input, width: '160px' }}
                        value={etapa.fecha_termino || ''}
                        disabled={!puedeEditar}
                        onChange={e => guardarTerminoEtapa(etapa, e.target.value)}
                      />
                      <BotonAvisoTermino
                        registro={etapa}
                        puedeEditar={puedeEditar}
                        enviando={enviandoTermino === `case_stages:${etapa.id}`}
                        onEnviar={() => enviarAviso(etapa, 'Etapa', 'case_stages')}
                      />
                    </div>
                    <p style={{ margin: '-4px 0 8px', fontSize: '11px', color: '#8a94a6' }}>
                      La fecha solo guarda el término. El correo sale al pulsar Enviar aviso, con el PDF si ya está cargado. Cuando ya se envió, el botón queda en Enviado. Si cambias la fecha, vuelve a quedar pendiente. Los avisos de 3 días y de un día antes salen solos después de ese envío, sin el archivo.
                    </p>

                    <label style={styles.etapaLabel}>Notas</label>
                    <textarea
                      style={{ ...styles.input, height: '70px', resize: 'none' }}
                      defaultValue={etapa.notas || ''}
                      placeholder="Notas de esta etapa..."
                      onBlur={e => {
                        if (e.target.value !== (etapa.notas || '')) {
                          guardarCampo(etapa.id, { notas: e.target.value })
                        }
                      }}
                    />

                    <label style={styles.etapaLabel}>Documentos de la etapa</label>
                    {docs.map(doc => (
                      <div key={doc.id} style={styles.etapaDocRow}>
                        <span style={{ fontSize: '13px', color: '#2d3436', flex: 1 }}>📄 {doc.nombre}</span>
                        <button style={styles.btnVer} onClick={() => visualizarDocEtapa(doc)} title="Ver">
                          <Eye size={14} /> Ver
                        </button>
                        {puedeBorrar && (
                          <button style={styles.btnTareaEliminar} onClick={() => eliminarDocEtapa(doc)} title="Eliminar">
                            <X size={14} />
                          </button>
                        )}
                      </div>
                    ))}

                    {vistaDoc && !vistaDoc.task_id && vistaDoc.stage_id === etapa.id && (
                      <div style={styles.viewerBox}>
                        <div style={styles.viewerHeader}>
                          <span style={{ fontSize: '13px', fontWeight: '600', color: '#1a1a2e' }}>{vistaDoc.nombre}</span>
                          <button style={styles.closeBtn} onClick={cerrarVistaDoc}><X size={16} /></button>
                        </div>
                        {esImagen(vistaDoc.tipo_documento) ? (
                          <img src={vistaDoc.url} alt={vistaDoc.nombre} style={styles.viewerImg} />
                        ) : esPdf(vistaDoc.tipo_documento, vistaDoc.nombre) ? (
                          <iframe src={vistaDoc.url} title={vistaDoc.nombre} style={{ ...styles.viewerFrame, height: '50vh' }} />
                        ) : (
                          <div style={styles.viewerFallback}>
                            <p style={{ color: '#636e72', fontSize: '13px' }}>Vista previa no disponible para este tipo de archivo.</p>
                          </div>
                        )}
                      </div>
                    )}

                    {puedeEditar && (
                      <label style={styles.btnSubirMini}>
                        {subiendoStage === etapa.id ? 'Subiendo...' : '+ Subir documento a la etapa'}
                        <input
                          type="file"
                          style={{ display: 'none' }}
                          disabled={subiendoStage === etapa.id}
                          onChange={e => subirDocEtapa(etapa.id, e)}
                        />
                      </label>
                    )}

                    <label style={styles.etapaLabel}>Tareas</label>
                    {tareas.map(t => {
                      const docsTarea = docsPorTarea[t.id] || []
                      return (
                        <div
                          key={t.id}
                          id={`historial-tarea-${t.id}`}
                          style={{ ...styles.tareaBloque, ...marcaFoco(foco?.taskId === t.id && !foco.docId) }}
                        >
                          <div style={{ ...styles.tareaCard, marginBottom: 0, padding: '8px 12px', border: 'none', backgroundColor: 'transparent' }}>
                            <input
                              type="checkbox"
                              checked={!!t.completado}
                              onChange={() => puedeEditar && toggleTareaEtapa(t.id, t.completado)}
                              disabled={!puedeEditar}
                              style={{ cursor: puedeEditar ? 'pointer' : 'default', width: '16px', height: '16px' }}
                            />
                            <span style={{ flex: 1, minWidth: 0 }}>
                              <span style={{
                                fontSize: '13px',
                                color: t.completado ? '#8a94a6' : '#2d3436',
                              }}>{t.titulo}</span>
                              {t.fecha_termino && textoTermino(t.fecha_termino) && (
                                <span style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: textoTermino(t.fecha_termino).color }}>
                                  Término: {textoTermino(t.fecha_termino).texto}
                                  {' '}· {terminoYaEnviado(t) ? 'Aviso enviado' : 'Aviso sin enviar'}
                                </span>
                              )}
                            </span>
                            {puedeBorrar && (
                              <button style={styles.btnTareaEliminar} onClick={() => eliminarTareaEtapa(t.id)}>
                                <X size={14} />
                              </button>
                            )}
                          </div>
                          <div style={styles.terminoFila}>
                            {puedeEditar && (
                              <label style={styles.fechaMini}>
                                Fecha judicial
                                <input
                                  type="date"
                                  title="Fecha judicial mencionada. No cambia el día en que se registró la tarea."
                                  value={t.fecha || ''}
                                  onChange={e => guardarFechaTarea(t, e.target.value)}
                                  style={{ ...styles.input, width: '142px', padding: '4px 8px', fontSize: '12px' }}
                                />
                              </label>
                            )}
                            {puedeEditar && (
                              <label style={styles.fechaMini}>
                                Término
                                <input
                                  type="date"
                                  title="Término de la tarea"
                                  value={t.fecha_termino || ''}
                                  onChange={e => guardarTerminoTarea(t, e.target.value)}
                                  style={{ ...styles.input, width: '142px', padding: '4px 8px', fontSize: '12px' }}
                                />
                              </label>
                            )}
                            <BotonAvisoTermino
                              registro={t}
                              puedeEditar={puedeEditar}
                              enviando={enviandoTermino === `tasks:${t.id}`}
                              onEnviar={() => enviarAviso(t, 'Tarea', 'tasks')}
                            />
                          </div>

                          {docsTarea.length > 0 && (
                            <div style={styles.tareaDocsBox}>
                              {docsTarea.map(doc => (
                                <div
                                  key={doc.id}
                                  id={`historial-doc-${doc.id}`}
                                  style={{ ...styles.etapaDocRow, ...marcaFoco(foco?.docId === doc.id) }}
                                >
                                  <span style={{ fontSize: '12px', color: '#2d3436', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                    📄 {doc.nombre}
                                  </span>
                                  <button style={styles.btnVer} onClick={() => visualizarDocEtapa(doc)} title="Ver">
                                    <Eye size={14} /> Ver
                                  </button>
                                  {puedeBorrar && (
                                    <button style={styles.btnTareaEliminar} onClick={() => eliminarDocEtapa(doc)} title="Eliminar">
                                      <X size={14} />
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}

                          {vistaDoc?.task_id === t.id && (
                            <div style={styles.viewerBox}>
                              <div style={styles.viewerHeader}>
                                <span style={{ fontSize: '13px', fontWeight: '600', color: '#1a1a2e' }}>{vistaDoc.nombre}</span>
                                <button style={styles.closeBtn} onClick={cerrarVistaDoc}><X size={16} /></button>
                              </div>
                              {esImagen(vistaDoc.tipo_documento) ? (
                                <img src={vistaDoc.url} alt={vistaDoc.nombre} style={styles.viewerImg} />
                              ) : esPdf(vistaDoc.tipo_documento, vistaDoc.nombre) ? (
                                <iframe src={vistaDoc.url} title={vistaDoc.nombre} style={{ ...styles.viewerFrame, height: '50vh' }} />
                              ) : (
                                <div style={styles.viewerFallback}>
                                  <p style={{ color: '#636e72', fontSize: '13px' }}>Vista previa no disponible para este tipo de archivo.</p>
                                </div>
                              )}
                            </div>
                          )}

                          {puedeEditar && (
                            <label style={{ ...styles.btnSubirMini, marginTop: '4px', fontSize: '11px', padding: '6px 10px' }}>
                              {subiendoTarea === t.id ? 'Subiendo...' : '+ Documento a esta tarea'}
                              <input
                                type="file"
                                style={{ display: 'none' }}
                                disabled={subiendoTarea === t.id}
                                onChange={e => subirDocTarea(t.id, etapa.id, e)}
                              />
                            </label>
                          )}
                        </div>
                      )
                    })}
                    {puedeEditar && (
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        <input
                          style={{ ...styles.input, flex: 1, minWidth: '160px' }}
                          placeholder="Nueva tarea, ej. Subsanar inadmisión..."
                          value={nuevaTarea[etapa.id] || ''}
                          onChange={e => setNuevaTarea({ ...nuevaTarea, [etapa.id]: e.target.value })}
                          onKeyDown={e => e.key === 'Enter' && agregarTareaEtapa(etapa.id)}
                        />
                        <label style={styles.fechaMini}>
                          Fecha judicial
                          <input
                            type="date"
                            title="Fecha judicial mencionada. No cambia el día en que se registró la tarea."
                            style={{ ...styles.input, width: '150px' }}
                            value={fechaNuevaTarea[etapa.id] || ''}
                            onChange={e => setFechaNuevaTarea({ ...fechaNuevaTarea, [etapa.id]: e.target.value })}
                          />
                        </label>
                        <label style={styles.fechaMini}>
                          Término
                          <input
                            type="date"
                            title="Término"
                            style={{ ...styles.input, width: '150px' }}
                            value={terminoNuevaTarea[etapa.id] || ''}
                            onChange={e => setTerminoNuevaTarea({ ...terminoNuevaTarea, [etapa.id]: e.target.value })}
                          />
                        </label>
                        <button style={styles.btnAgregarMini} onClick={() => agregarTareaEtapa(etapa.id)}>
                          <Plus size={16} />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )
        })
      )}

      {modalEnviar && (
        <div style={styles.overlay} onClick={() => enviandoDoc ? null : setModalEnviar(null)}>
          <div style={styles.modalEnviar} onClick={e => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <h3 style={{ margin: 0, fontSize: '16px' }}>Notificar etapa</h3>
              <button style={styles.closeBtn} onClick={() => !enviandoDoc && setModalEnviar(null)}><X size={20} /></button>
            </div>
            <p style={{ margin: '0 0 14px', fontSize: '13px', color: '#636e72' }}>
              {modalEnviar.nombre}. Elige qué incluir y a quién enviarlo.
            </p>
            <div style={styles.destinoBox}>
              <label style={{ ...styles.destinoOpcion, ...(destino === 'cliente' ? styles.destinoOpcionActiva : {}) }}>
                <input type="radio" name="destino-envio" checked={destino === 'cliente'} onChange={() => setDestino('cliente')} />
                <span>
                  <strong>Cliente</strong>
                  <span style={styles.destinoMeta}>
                    {contactos
                      ? `${contactos.clienteNombre || 'Sin nombre'}${contactos.clienteCorreo ? ` · ${contactos.clienteCorreo}` : ' · sin correo'}`
                      : 'Cargando...'}
                  </span>
                </span>
              </label>
              <label style={{ ...styles.destinoOpcion, ...(destino === 'abogado' ? styles.destinoOpcionActiva : {}) }}>
                <input type="radio" name="destino-envio" checked={destino === 'abogado'} onChange={() => setDestino('abogado')} />
                <span>
                  <strong>Abogado asignado</strong>
                  <span style={styles.destinoMeta}>
                    {contactos
                      ? (contactos.abogadoId
                        ? `${contactos.abogadoNombre || 'Sin nombre'}${contactos.abogadoCorreo ? ` · ${contactos.abogadoCorreo}` : ' · sin correo'}`
                        : 'Este proceso no tiene abogado asignado')
                      : 'Cargando...'}
                  </span>
                </span>
              </label>
            </div>
            <div style={styles.envioLista}>
              {(modalEnviar.notas || '').trim() ? (
                <label style={styles.envioItem}>
                  <input
                    type="checkbox"
                    checked={!!envioSel.nota}
                    onChange={() => setEnvioSel((prev) => ({ ...prev, nota: !prev.nota }))}
                  />
                  <span>
                    <strong>Nota de la etapa</strong>
                    <span style={styles.envioHint}>{modalEnviar.notas}</span>
                  </span>
                </label>
              ) : (
                <p style={styles.envioVacio}>No hay nota en esta etapa.</p>
              )}

              <p style={styles.envioGrupo}>Documentos de la etapa</p>
              {(docsPorEtapa[modalEnviar.id] || []).length === 0 && (
                <p style={styles.envioVacio}>No hay documentos en la etapa.</p>
              )}
              {(docsPorEtapa[modalEnviar.id] || []).map((doc) => (
                <label key={doc.id} style={styles.envioItem}>
                  <input
                    type="checkbox"
                    checked={!!envioSel.docs[doc.id]}
                    onChange={() => toggleEnvioDoc(doc.id)}
                  />
                  <span>{doc.nombre}</span>
                </label>
              ))}

              <p style={styles.envioGrupo}>Actuación registrada</p>
              {(tareasPorEtapa[modalEnviar.id] || []).length === 0 && (
                <p style={styles.envioVacio}>No hay actuaciones (tareas) en esta etapa.</p>
              )}
              {(tareasPorEtapa[modalEnviar.id] || []).map((t) => {
                const docsTarea = docsPorTarea[t.id] || []
                return (
                  <div key={t.id} style={styles.envioTarea}>
                    <label style={styles.envioItem}>
                      <input
                        type="checkbox"
                        checked={!!envioSel.tareas[t.id]}
                        onChange={() => toggleEnvioTarea(t.id)}
                      />
                      <span>{t.titulo}</span>
                    </label>
                    {docsTarea.map((doc) => (
                      <label key={doc.id} style={{ ...styles.envioItem, paddingLeft: '28px' }}>
                        <input
                          type="checkbox"
                          checked={!!envioSel.docs[doc.id]}
                          onChange={() => toggleEnvioDoc(doc.id)}
                        />
                        <span>{doc.nombre}</span>
                      </label>
                    ))}
                  </div>
                )
              })}
            </div>
            <button
              style={{ ...styles.btnGuardar, opacity: enviandoDoc ? 0.7 : 1 }}
              onClick={enviarSeleccionEtapa}
              disabled={!!enviandoDoc}
            >
              {enviandoDoc ? 'Enviando...' : (destino === 'abogado' ? 'Enviar al abogado' : 'Enviar al cliente')}
            </button>
          </div>
        </div>
      )}

      {modalNueva && puedeEditar && (
        <div style={styles.overlay}>
          <div style={styles.modal}>
            <div style={styles.modalHeader}>
              <h3>Nueva Etapa</h3>
              <button style={styles.closeBtn} onClick={() => setModalNueva(false)}><X size={20} /></button>
            </div>
            <div style={styles.form}>
              <input style={styles.input} placeholder="Nombre de la etapa *" value={nueva.nombre} onChange={e => setNueva({ ...nueva, nombre: e.target.value })} />
              <textarea style={{ ...styles.input, height: '80px', resize: 'none' }} placeholder="Notas (opcional)" value={nueva.notas} onChange={e => setNueva({ ...nueva, notas: e.target.value })} />
              <button style={styles.btnGuardar} onClick={agregarEtapa}>Guardar Etapa</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ── TAREAS ──
function TareasTab({ casoId, autorId = null, foco = null, puedeBorrar = true, puedeEditar = true }) {
  const [tareas, setTareas] = useState([])
  const [docsPorTarea, setDocsPorTarea] = useState({})
  const [nueva, setNueva] = useState('')
  const [fechaNueva, setFechaNueva] = useState('')
  const [terminoNueva, setTerminoNueva] = useState('')
  const [subiendoTarea, setSubiendoTarea] = useState(null)
  const [enviandoTermino, setEnviandoTermino] = useState(null)
  const [vistaDoc, setVistaDoc] = useState(null)

  useEffect(() => { fetchTareas() }, [casoId])
  useIrAlFoco(foco?.tab === 'tareas' ? foco : null, tareas.length > 0)
  useEffect(() => () => { if (vistaDoc?.url) URL.revokeObjectURL(vistaDoc.url) }, [vistaDoc])

  const fetchTareas = async () => {
    const [{ data }, { data: docs }] = await Promise.all([
      supabase
        .from('tasks')
        .select('*, case_stages(nombre)')
        .eq('case_id', casoId)
        .order('creado_en', { ascending: true }),
      supabase
        .from('documents')
        .select('*')
        .eq('case_id', casoId),
    ])
    setTareas(data || [])
    const map = {}
    ;(docs || []).forEach(d => {
      if (!d.task_id) return
      if (!map[d.task_id]) map[d.task_id] = []
      map[d.task_id].push(d)
    })
    setDocsPorTarea(map)
  }

  const agregar = async () => {
    if (!nueva.trim()) return
    const { error } = await insertarTarea({
      case_id: casoId,
      titulo: nueva,
      fecha: fechaNueva || null,
      fecha_termino: terminoNueva || null,
      creado_por: autorId,
    })
    if (error) {
      alert('No se pudo crear la tarea: ' + error.message)
      return
    }
    setNueva('')
    setFechaNueva('')
    setTerminoNueva('')
    fetchTareas()
  }

  const guardarFecha = async (tarea, fecha) => {
    const { error } = await supabase.from('tasks').update({ fecha: fecha || null }).eq('id', tarea.id)
    if (error) alert('No se pudo guardar la fecha: ' + error.message)
    else fetchTareas()
  }

  const guardarTermino = async (tarea, fecha) => {
    const { error } = await supabase.from('tasks').update({
      fecha_termino: fecha || null,
      aviso_3d_para: null,
      aviso_vence_para: null,
    }).eq('id', tarea.id)
    if (error) alert('No se pudo guardar el término: ' + error.message)
    else fetchTareas()
  }

  const enviarAviso = async (tarea) => {
    setEnviandoTermino(tarea.id)
    try {
      await pedirAvisoTermino({ casoId, registro: tarea, clase: 'Tarea', tabla: 'tasks' })
      fetchTareas()
    } catch (err) {
      alert('No se pudo enviar el aviso: ' + (err.message || err))
    } finally {
      setEnviandoTermino(null)
    }
  }

  const toggleTarea = async (id, completado) => {
    await supabase.from('tasks').update({ completado: !completado, fecha_completado: !completado ? new Date().toISOString() : null }).eq('id', id)
    fetchTareas()
  }

  const eliminarTarea = async (id) => {
    const docs = docsPorTarea[id] || []
    if (docs.length > 0) {
      await supabase.storage.from('documentos').remove(docs.map(d => d.url))
      await supabase.from('documents').delete().in('id', docs.map(d => d.id))
    }
    await supabase.from('tasks').delete().eq('id', id)
    fetchTareas()
  }

  const subirDocTarea = async (task, e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setSubiendoTarea(task.id)
    const path = `${casoId}/tareas/${task.id}/${Date.now()}_${file.name}`
    const { error: uploadError } = await supabase.storage.from('documentos').upload(path, file)
    if (!uploadError) {
      const { error: dbError } = await insertarDocumento({
        case_id: casoId,
        stage_id: task.stage_id || null,
        task_id: task.id,
        nombre: file.name,
        tipo_documento: file.type,
        url: path,
        creado_por: autorId,
      })
      if (dbError) {
        alert('Ejecuta en Supabase el SQL documents_task_id.sql.\n' + dbError.message)
      } else {
        await fetchTareas()
      }
    } else {
      alert('Error al subir: ' + uploadError.message)
    }
    setSubiendoTarea(null)
    e.target.value = ''
  }

  const eliminarDoc = async (doc) => {
    if (vistaDoc?.id === doc.id) {
      if (vistaDoc.url) URL.revokeObjectURL(vistaDoc.url)
      setVistaDoc(null)
    }
    await supabase.storage.from('documentos').remove([doc.url])
    await supabase.from('documents').delete().eq('id', doc.id)
    fetchTareas()
  }

  const visualizarDoc = async (doc) => {
    if (vistaDoc?.url) URL.revokeObjectURL(vistaDoc.url)
    const { data } = await supabase.storage.from('documentos').download(doc.url)
    if (!data) return
    setVistaDoc({ ...doc, url: URL.createObjectURL(data) })
  }

  const esImagen = (tipo) => tipo?.startsWith('image/')
  const esPdf = (tipo, nombre) => tipo?.includes('pdf') || nombre?.toLowerCase().endsWith('.pdf')

  return (
    <div style={styles.tabContent}>
      {puedeEditar && (
        <div style={styles.inputRow}>
          <input style={{ ...styles.input, flex: 1 }} placeholder="Nueva tarea general del caso..." value={nueva} onChange={e => setNueva(e.target.value)} onKeyDown={e => e.key === 'Enter' && agregar()} />
          <label style={styles.fechaMini}>
            Fecha judicial
            <input type="date" title="Fecha judicial mencionada. No cambia el día en que se registró la tarea." style={{ ...styles.input, width: '150px' }} value={fechaNueva} onChange={e => setFechaNueva(e.target.value)} />
          </label>
          <label style={styles.fechaMini}>
            Término
            <input type="date" title="Término" style={{ ...styles.input, width: '150px' }} value={terminoNueva} onChange={e => setTerminoNueva(e.target.value)} />
          </label>
          <button style={styles.btnAgregar} onClick={agregar}><Plus size={18} /> Agregar</button>
        </div>
      )}
      {tareas.length === 0 ? (
        <p style={{ color: '#b2bec3', textAlign: 'center', padding: '40px' }}>No hay tareas</p>
      ) : (
        tareas.map(t => {
          const docs = docsPorTarea[t.id] || []
          return (
            <div
              key={t.id}
              id={`historial-tarea-${t.id}`}
              style={{ ...styles.tareaBloque, opacity: t.completado ? 0.75 : 1, ...marcaFoco(foco?.taskId === t.id && !foco.docId) }}
            >
              <div style={{ ...styles.tareaCard, marginBottom: 0, border: 'none', backgroundColor: 'transparent' }}>
                <input type="checkbox" checked={t.completado} onChange={() => puedeEditar && toggleTarea(t.id, t.completado)} disabled={!puedeEditar} style={{ cursor: puedeEditar ? 'pointer' : 'default', width: '18px', height: '18px' }} />
                <div style={{ flex: 1 }}>
                  <span style={{ fontSize: '14px', color: t.completado ? '#8a94a6' : '#2d3436' }}>{t.titulo}</span>
                  {t.case_stages?.nombre && (
                    <span style={{ display: 'block', fontSize: '11px', color: '#c9a84c', marginTop: '2px' }}>Etapa: {t.case_stages.nombre}</span>
                  )}
                  {t.fecha_termino && textoTermino(t.fecha_termino) && (
                    <span style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: textoTermino(t.fecha_termino).color, marginTop: '2px' }}>
                      Término: {textoTermino(t.fecha_termino).texto}
                      {' '}· {terminoYaEnviado(t) ? 'Aviso enviado' : 'Aviso sin enviar'}
                    </span>
                  )}
                </div>
                {t.fecha_completado && <span style={{ fontSize: '12px', color: '#b2bec3' }}>{new Date(t.fecha_completado).toLocaleDateString('es-CO')}</span>}
                {puedeBorrar && (
                  <button style={styles.btnTareaEliminar} onClick={() => eliminarTarea(t.id)} title="Eliminar tarea">
                    <X size={16} />
                  </button>
                )}
              </div>
              <div style={styles.terminoFila}>
                {puedeEditar && (
                  <label style={styles.fechaMini}>
                    Fecha judicial
                    <input
                      type="date"
                      title="Fecha judicial mencionada. No cambia el día en que se registró la tarea."
                      value={t.fecha || ''}
                      onChange={e => guardarFecha(t, e.target.value)}
                      style={{ ...styles.input, width: '142px', padding: '4px 8px', fontSize: '12px' }}
                    />
                  </label>
                )}
                {puedeEditar && (
                  <label style={styles.fechaMini}>
                    Término
                    <input
                      type="date"
                      title="Término de la tarea"
                      value={t.fecha_termino || ''}
                      onChange={e => guardarTermino(t, e.target.value)}
                      style={{ ...styles.input, width: '142px', padding: '4px 8px', fontSize: '12px' }}
                    />
                  </label>
                )}
                <BotonAvisoTermino
                  registro={t}
                  puedeEditar={puedeEditar}
                  enviando={enviandoTermino === t.id}
                  onEnviar={() => enviarAviso(t)}
                />
              </div>

              {docs.length > 0 && (
                <div style={styles.tareaDocsBox}>
                  {docs.map(doc => (
                    <div
                      key={doc.id}
                      id={`historial-doc-${doc.id}`}
                      style={{ ...styles.etapaDocRow, ...marcaFoco(foco?.docId === doc.id) }}
                    >
                      <span style={{ fontSize: '12px', color: '#2d3436', flex: 1 }}>📄 {doc.nombre}</span>
                      <button style={styles.btnVer} onClick={() => visualizarDoc(doc)}><Eye size={14} /> Ver</button>
                      {puedeBorrar && (
                        <button style={styles.btnTareaEliminar} onClick={() => eliminarDoc(doc)}><X size={14} /></button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {vistaDoc?.task_id === t.id && (
                <div style={styles.viewerBox}>
                  <div style={styles.viewerHeader}>
                    <span style={{ fontSize: '13px', fontWeight: '600', color: '#1a1a2e' }}>{vistaDoc.nombre}</span>
                    <button style={styles.closeBtn} onClick={() => { if (vistaDoc?.url) URL.revokeObjectURL(vistaDoc.url); setVistaDoc(null) }}><X size={16} /></button>
                  </div>
                  {esImagen(vistaDoc.tipo_documento) ? (
                    <img src={vistaDoc.url} alt={vistaDoc.nombre} style={styles.viewerImg} />
                  ) : esPdf(vistaDoc.tipo_documento, vistaDoc.nombre) ? (
                    <iframe src={vistaDoc.url} title={vistaDoc.nombre} style={{ ...styles.viewerFrame, height: '50vh' }} />
                  ) : (
                    <div style={styles.viewerFallback}>
                      <p style={{ color: '#636e72', fontSize: '13px' }}>Vista previa no disponible.</p>
                    </div>
                  )}
                </div>
              )}

              {puedeEditar && (
                <label style={{ ...styles.btnSubirMini, marginTop: '6px', fontSize: '11px', padding: '6px 10px', alignSelf: 'flex-start' }}>
                  {subiendoTarea === t.id ? 'Subiendo...' : '+ Documento a esta tarea'}
                  <input
                    type="file"
                    style={{ display: 'none' }}
                    disabled={subiendoTarea === t.id}
                    onChange={e => subirDocTarea(t, e)}
                  />
                </label>
              )}
            </div>
          )
        })
      )}
    </div>
  )
}

// ── DOCUMENTOS ──
function DocumentosTab({ casoId, autorId = null, foco = null, puedeBorrar = true, puedeEditar = true }) {
  const [documentos, setDocumentos] = useState([])
  const [subiendo, setSubiendo] = useState(false)
  const [vista, setVista] = useState(null)
  const [docEliminar, setDocEliminar] = useState(null)
  const [eliminando, setEliminando] = useState(false)

  useEffect(() => { fetchDocumentos() }, [casoId])
  useIrAlFoco(foco?.tab === 'documentos' ? foco : null, documentos.length > 0)
  useEffect(() => () => { if (vista?.url) URL.revokeObjectURL(vista.url) }, [vista])

  const fetchDocumentos = async () => {
    const { data } = await supabase.from('documents').select('*').eq('case_id', casoId)
    setDocumentos(data || [])
  }

  const subirArchivo = async (e) => {
    const file = e.target.files[0]
    if (!file) return
    setSubiendo(true)
    const path = `${casoId}/${Date.now()}_${file.name}`
    const { error: uploadError } = await supabase.storage.from('documentos').upload(path, file)
    if (!uploadError) {
      const { error: dbError } = await insertarDocumento({
        case_id: casoId,
        nombre: file.name,
        tipo_documento: file.type,
        url: path,
        creado_por: autorId,
      })
      if (dbError) alert('No se pudo guardar el documento: ' + dbError.message)
      fetchDocumentos()
    }
    setSubiendo(false)
  }

  const obtenerBlobUrl = async (doc) => {
    const { data } = await supabase.storage.from('documentos').download(doc.url)
    if (!data) return null
    return URL.createObjectURL(data)
  }

  const descargar = async (doc) => {
    const url = await obtenerBlobUrl(doc)
    if (url) {
      const a = document.createElement('a')
      a.href = url
      a.download = doc.nombre
      a.click()
      URL.revokeObjectURL(url)
    }
  }

  const visualizar = async (doc) => {
    if (vista?.url) URL.revokeObjectURL(vista.url)
    const url = await obtenerBlobUrl(doc)
    if (url) setVista({ ...doc, url })
  }

  const cerrarVista = () => {
    if (vista?.url) URL.revokeObjectURL(vista.url)
    setVista(null)
  }

  const eliminarDocumento = async () => {
    if (!docEliminar) return
    setEliminando(true)
    await supabase.storage.from('documentos').remove([docEliminar.url])
    const { error } = await supabase.from('documents').delete().eq('id', docEliminar.id)
    setEliminando(false)
    if (error) {
      alert('No se pudo eliminar el documento.')
      return
    }
    if (vista?.id === docEliminar.id) cerrarVista()
    setDocEliminar(null)
    fetchDocumentos()
  }

  const esImagen = (tipo) => tipo?.startsWith('image/')
  const esPdf = (tipo, nombre) => tipo?.includes('pdf') || nombre?.toLowerCase().endsWith('.pdf')

  return (
    <div style={styles.tabContent}>
      {puedeEditar && (
        <label style={styles.btnSubir}>
          {subiendo ? 'Subiendo...' : '📎 Subir documento'}
          <input type="file" style={{ display: 'none' }} onChange={subirArchivo} disabled={subiendo} />
        </label>
      )}
      {documentos.length === 0 ? (
        <p style={{ color: '#b2bec3', textAlign: 'center', padding: '40px' }}>No hay documentos</p>
      ) : (
        documentos.map(doc => (
          <div
            key={doc.id}
            id={`historial-doc-${doc.id}`}
            style={{ ...styles.docCard, ...marcaFoco(foco?.docId === doc.id) }}
          >
            <span style={{ fontSize: '14px', color: '#2d3436' }}>📄 {doc.nombre}</span>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button style={styles.btnVer} onClick={() => visualizar(doc)}><Eye size={14} /> Ver</button>
              <button style={styles.btnDescargar} onClick={() => descargar(doc)}><Download size={14} /> Descargar</button>
              {puedeBorrar && (
              <button style={styles.btnDocEliminar} onClick={() => setDocEliminar(doc)}><Trash2 size={14} /></button>
              )}
            </div>
          </div>
        ))
      )}

      {docEliminar && (
        <div style={styles.confirmBox}>
          <p style={styles.confirmText}>
            ¿Eliminar <strong>{docEliminar.nombre}</strong>? Esta acción no se puede deshacer.
          </p>
          <div style={styles.confirmActions}>
            <button style={styles.btnCancelar} onClick={() => setDocEliminar(null)} disabled={eliminando}>Cancelar</button>
            <button style={styles.btnConfirmarEliminar} onClick={eliminarDocumento} disabled={eliminando}>
              {eliminando ? 'Eliminando...' : 'Sí, eliminar definitivamente'}
            </button>
          </div>
        </div>
      )}

      {vista && (
        <div style={styles.viewerBox}>
          <div style={styles.viewerHeader}>
            <span style={{ fontSize: '14px', fontWeight: '600', color: '#1a1a2e' }}>{vista.nombre}</span>
            <button style={styles.closeBtn} onClick={cerrarVista}><X size={18} /></button>
          </div>
          {esImagen(vista.tipo_documento) ? (
            <img src={vista.url} alt={vista.nombre} style={styles.viewerImg} />
          ) : esPdf(vista.tipo_documento, vista.nombre) ? (
            <iframe src={vista.url} title={vista.nombre} style={styles.viewerFrame} />
          ) : (
            <div style={styles.viewerFallback}>
              <p style={{ color: '#636e72', marginBottom: '12px' }}>Vista previa no disponible para este tipo de archivo.</p>
              <button style={styles.btnDescargar} onClick={() => descargar(vista)}>Descargar archivo</button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

const styles = {
  topActions: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '16px',
    gap: '12px',
    flexWrap: 'wrap',
  },
  backBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    color: '#8b949e',
    fontSize: '14px',
    fontWeight: '500',
    padding: '6px 0',
  },
  accionesGrupo: { display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' },
  candadoBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    padding: '10px 14px',
    borderRadius: '10px',
    backgroundColor: '#636e7214',
    color: '#636e72',
    fontSize: '13px',
    fontWeight: '600',
    border: '1px solid #dfe6e9',
  },
  btnEditar: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    backgroundColor: '#fff',
    color: '#1a1a2e',
    border: '1px solid #e1e4e8',
    padding: '10px 14px',
    borderRadius: '10px',
    cursor: 'pointer',
    fontWeight: '600',
    fontSize: '13px',
  },
  btnInforme: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    backgroundColor: '#c9a84c',
    color: '#1a1a2e',
    border: 'none',
    padding: '10px 14px',
    borderRadius: '10px',
    cursor: 'pointer',
    fontWeight: '700',
    fontSize: '13px',
  },
  casoHeader: {
    backgroundColor: '#fff',
    borderRadius: '14px',
    padding: '22px 24px',
    marginBottom: '16px',
    boxShadow: '0 2px 10px rgba(26,26,46,0.06)',
    border: '1px solid #eef0f3',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: '24px',
    flexWrap: 'wrap',
  },
  headerTop: { display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px', flexWrap: 'wrap' },
  badge: { padding: '5px 10px', borderRadius: '20px', fontSize: '11px', fontWeight: '700', textTransform: 'capitalize' },
  radicado: { fontSize: '12px', color: '#8b949e', fontWeight: '600' },
  casoTitulo: {
    fontSize: '24px',
    fontWeight: '700',
    color: '#1a1a2e',
    margin: '0 0 8px',
    letterSpacing: '-0.02em',
    lineHeight: 1.25,
  },
  casoDesc: { fontSize: '14px', color: '#636e72', margin: 0, lineHeight: 1.5, maxWidth: '640px' },
  casoMeta: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(120px, 1fr))',
    gap: '14px 20px',
    flexShrink: 0,
    backgroundColor: '#f8f9fb',
    borderRadius: '12px',
    padding: '14px 16px',
    border: '1px solid #eef0f3',
  },
  metaItem: { display: 'flex', flexDirection: 'column', gap: '4px' },
  metaLabel: { fontSize: '10px', color: '#8b949e', textTransform: 'uppercase', fontWeight: '700', letterSpacing: '0.04em' },
  metaValue: { fontSize: '13px', fontWeight: '600', color: '#1a1a2e' },
  sectionLabel: { fontSize: '12px', fontWeight: '700', color: '#b2bec3', textTransform: 'uppercase', margin: '8px 0 0' },
  tabs: {
    display: 'flex',
    gap: '6px',
    backgroundColor: '#fff',
    borderRadius: '12px',
    padding: '6px',
    marginBottom: '14px',
    boxShadow: '0 2px 10px rgba(26,26,46,0.05)',
    border: '1px solid #eef0f3',
    flexWrap: 'wrap',
  },
  tab: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    padding: '10px 16px',
    background: 'none',
    border: 'none',
    borderRadius: '8px',
    cursor: 'pointer',
    fontSize: '13px',
    fontWeight: '600',
  },
  tabContent: {
    backgroundColor: '#fff',
    borderRadius: '14px',
    padding: '22px',
    boxShadow: '0 2px 10px rgba(26,26,46,0.05)',
    border: '1px solid #eef0f3',
  },
  inputRow: { display: 'flex', gap: '12px', marginBottom: '20px', alignItems: 'flex-start' },
  textarea: { padding: '10px 14px', borderRadius: '8px', border: '1px solid #dfe6e9', fontSize: '14px', outline: 'none', resize: 'none', height: '60px' },
  btnAgregar: { display: 'flex', alignItems: 'center', gap: '6px', backgroundColor: '#1a1a2e', color: '#c9a84c', border: 'none', padding: '10px 16px', borderRadius: '10px', cursor: 'pointer', fontWeight: '600', whiteSpace: 'nowrap' },
  eventoCard: { display: 'flex', gap: '12px', alignItems: 'flex-start', backgroundColor: '#f8f9fb', borderRadius: '10px', padding: '14px', marginBottom: '10px', border: '1px solid #eef0f3' },
  eventoBadge: { padding: '3px 10px', borderRadius: '20px', fontSize: '11px', fontWeight: '600', textTransform: 'capitalize', whiteSpace: 'nowrap' },
  eventoTexto: { fontSize: '14px', color: '#2d3436', marginBottom: '4px' },
  eventoFecha: { fontSize: '12px', color: '#b2bec3' },
  btnNuevo: { display: 'flex', alignItems: 'center', gap: '6px', backgroundColor: '#1a1a2e', color: '#c9a84c', border: 'none', padding: '8px 16px', borderRadius: '10px', cursor: 'pointer', fontWeight: '600', fontSize: '13px', marginBottom: '16px' },
  progresoBox: { backgroundColor: '#f8f9fb', borderRadius: '10px', padding: '16px', marginBottom: '16px', border: '1px solid #eef0f3' },
  etapaCard: { display: 'flex', gap: '14px', alignItems: 'flex-start', backgroundColor: '#f8f9fb', borderRadius: '10px', padding: '14px', marginBottom: '10px', border: '1px solid #eef0f3' },
  etapaMover: { display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#b2bec3', cursor: 'grab', flexShrink: 0, marginTop: '4px', userSelect: 'none' },
  etapaCirculo: { width: '28px', height: '28px', borderRadius: '50%', border: '2px solid', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: '2px' },
  etapaNombreBtn: { background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', padding: 0, display: 'flex', flexDirection: 'column', gap: '2px', flex: 1 },
  etapaDetalle: { marginTop: '12px', paddingTop: '12px', borderTop: '1px solid #e9ecef', display: 'flex', flexDirection: 'column', gap: '8px' },
  etapaLabel: { fontSize: '11px', fontWeight: '700', color: '#b2bec3', textTransform: 'uppercase', marginTop: '4px' },
  terminoFila: { display: 'flex', alignItems: 'flex-end', gap: '8px', flexWrap: 'wrap' },
  fechaMini: { display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '10px', fontWeight: 700, color: '#8a94a6' },
  btnAvisoTermino: { display: 'inline-flex', alignItems: 'center', gap: '6px', backgroundColor: '#1a1a2e', color: '#c9a84c', border: 'none', padding: '6px 12px', borderRadius: '8px', cursor: 'pointer', fontWeight: '700', fontSize: '12px', whiteSpace: 'nowrap' },
  avisoEnviado: { display: 'inline-flex', alignItems: 'center', fontSize: '12px', fontWeight: 700, color: '#00b894', backgroundColor: '#00b89418', padding: '6px 10px', borderRadius: '8px', whiteSpace: 'nowrap' },
  avisoPendiente: { display: 'inline-flex', alignItems: 'center', fontSize: '12px', fontWeight: 700, color: '#e17055', whiteSpace: 'nowrap' },
  etapaDocRow: { display: 'flex', alignItems: 'center', gap: '8px', backgroundColor: '#fff', borderRadius: '6px', padding: '8px 10px' },
  tareaBloque: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
    backgroundColor: '#fff',
    borderRadius: '8px',
    padding: '8px 10px',
    marginBottom: '8px',
    border: '1px solid #eef0f3',
  },
  tareaDocsBox: { display: 'flex', flexDirection: 'column', gap: '4px', paddingLeft: '28px' },
  btnSubirMini: { display: 'inline-block', backgroundColor: '#fff', color: '#1a1a2e', border: '1px dashed #dfe6e9', padding: '8px 12px', borderRadius: '6px', cursor: 'pointer', fontWeight: '600', fontSize: '12px', textAlign: 'center' },
  btnAgregarMini: { display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#1a1a2e', color: '#c9a84c', border: 'none', padding: '0 12px', borderRadius: '8px', cursor: 'pointer' },
  etapaAcciones: { display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 },
  selectEstado: { border: '1px solid #dfe6e9', borderRadius: '6px', padding: '4px 8px', fontSize: '12px', outline: 'none', cursor: 'pointer', backgroundColor: '#fff', fontWeight: '600' },
  modalEnviar: { backgroundColor: '#fff', borderRadius: '16px', padding: '24px', width: '100%', maxWidth: '520px', maxHeight: '85vh', display: 'flex', flexDirection: 'column' },
  destinoBox: { display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '14px' },
  destinoOpcion: { display: 'flex', alignItems: 'flex-start', gap: '10px', padding: '10px 12px', borderRadius: '8px', border: '1px solid #eef0f3', cursor: 'pointer', background: '#fff', fontSize: '13px', color: '#1a1a2e' },
  destinoOpcionActiva: { border: '1px solid #0984e3', background: '#0984e310' },
  destinoMeta: { display: 'block', fontSize: '12px', color: '#636e72', marginTop: '2px', fontWeight: 400 },
  envioLista: { display: 'flex', flexDirection: 'column', gap: '6px', overflowY: 'auto', maxHeight: '50vh', marginBottom: '16px' },
  envioGrupo: { margin: '10px 0 4px', fontSize: '11px', fontWeight: '700', color: '#b2bec3', textTransform: 'uppercase' },
  envioItem: { display: 'flex', alignItems: 'flex-start', gap: '10px', fontSize: '13px', color: '#2d3436', backgroundColor: '#f8f9fb', borderRadius: '8px', padding: '8px 10px', cursor: 'pointer' },
  envioHint: { display: 'block', fontSize: '12px', color: '#636e72', marginTop: '4px', whiteSpace: 'pre-wrap' },
  envioVacio: { margin: 0, fontSize: '12px', color: '#b2bec3' },
  envioTarea: { display: 'flex', flexDirection: 'column', gap: '4px' },
  tareaCard: { display: 'flex', alignItems: 'center', gap: '12px', backgroundColor: '#f8f9fb', borderRadius: '10px', padding: '12px 16px', marginBottom: '8px', border: '1px solid #eef0f3' },
  btnTareaEliminar: { display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'none', border: 'none', cursor: 'pointer', color: '#b2bec3', padding: '4px', borderRadius: '4px' },
  btnSubir: { display: 'inline-block', backgroundColor: '#1a1a2e', color: '#c9a84c', border: 'none', padding: '10px 20px', borderRadius: '10px', cursor: 'pointer', fontWeight: '600', marginBottom: '16px' },
  docCard: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#f8f9fb', borderRadius: '10px', padding: '14px 16px', marginBottom: '10px', border: '1px solid #eef0f3' },
  btnVer: { display: 'flex', alignItems: 'center', gap: '6px', backgroundColor: '#c9a84c20', color: '#c9a84c', border: 'none', padding: '6px 14px', borderRadius: '6px', cursor: 'pointer', fontWeight: '600', fontSize: '13px' },
  btnMail: { display: 'flex', alignItems: 'center', gap: '6px', backgroundColor: '#0984e318', color: '#0984e3', border: 'none', padding: '6px 10px', borderRadius: '6px', cursor: 'pointer', fontWeight: '600', fontSize: '12px' },
  btnEtapaEliminar: { display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#d6303120', color: '#d63031', border: 'none', padding: '6px 8px', borderRadius: '6px', cursor: 'pointer' },
  btnDescargar: { display: 'flex', alignItems: 'center', gap: '6px', backgroundColor: '#0984e320', color: '#0984e3', border: 'none', padding: '6px 14px', borderRadius: '6px', cursor: 'pointer', fontWeight: '600', fontSize: '13px' },
  btnDocEliminar: { display: 'flex', alignItems: 'center', backgroundColor: '#d6303120', color: '#d63031', border: 'none', padding: '6px 10px', borderRadius: '6px', cursor: 'pointer' },
  viewerBox: { marginTop: '16px', border: '1px solid #dfe6e9', borderRadius: '10px', overflow: 'hidden', backgroundColor: '#f8f9fa' },
  viewerHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', backgroundColor: '#fff', borderBottom: '1px solid #dfe6e9' },
  viewerImg: { display: 'block', maxWidth: '100%', maxHeight: '70vh', margin: '0 auto', padding: '16px' },
  viewerFrame: { width: '100%', height: '70vh', border: 'none', backgroundColor: '#fff' },
  viewerFallback: { padding: '40px', textAlign: 'center' },
  overlay: { position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 200 },
  modal: { backgroundColor: '#fff', borderRadius: '16px', padding: '28px', width: '100%', maxWidth: '480px' },
  modalHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' },
  closeBtn: { background: 'none', border: 'none', cursor: 'pointer' },
  form: { display: 'flex', flexDirection: 'column', gap: '12px' },
  input: { padding: '10px 14px', borderRadius: '8px', border: '1px solid #dfe6e9', fontSize: '14px', outline: 'none', width: '100%', boxSizing: 'border-box' },
  btnCrearJuzgado: { backgroundColor: '#c9a84c', color: '#1a1a2e', border: 'none', padding: '10px 14px', borderRadius: '8px', cursor: 'pointer', fontWeight: '600', whiteSpace: 'nowrap' },
  btnGuardar: { backgroundColor: '#1a1a2e', color: '#c9a84c', border: 'none', padding: '12px', borderRadius: '8px', cursor: 'pointer', fontWeight: '600', fontSize: '15px' },
  btnEliminar: { backgroundColor: '#fff', color: '#d63031', border: '1px solid #d63031', padding: '12px', borderRadius: '8px', cursor: 'pointer', fontWeight: '600', fontSize: '15px' },
  confirmBox: { backgroundColor: '#fff5f5', border: '1px solid #fab1a0', borderRadius: '8px', padding: '14px' },
  confirmText: { fontSize: '13px', color: '#636e72', marginBottom: '12px', lineHeight: 1.4 },
  confirmActions: { display: 'flex', gap: '8px' },
  btnCancelar: { flex: 1, backgroundColor: '#fff', color: '#636e72', border: '1px solid #dfe6e9', padding: '10px', borderRadius: '8px', cursor: 'pointer', fontWeight: '600', fontSize: '13px' },
  btnConfirmarEliminar: { flex: 1, backgroundColor: '#d63031', color: '#fff', border: 'none', padding: '10px', borderRadius: '8px', cursor: 'pointer', fontWeight: '600', fontSize: '13px' },
}