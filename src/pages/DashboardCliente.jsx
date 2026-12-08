import { useState, useEffect, useRef } from 'react'
import { supabase } from '../supabase'
import logo from '../assets/LOGO_RUBY_RAMOS_SIMBOLO.svg'
import {
  LayoutDashboard, Briefcase, FileText, Calendar, User,
  LogOut, Menu, X, CheckCircle, Clock, Loader, XCircle, Download, TrendingUp,
  Phone, Mail, MapPin, Eye
} from 'lucide-react'
import NotificacionesCampana from '../components/NotificacionesCampana'
import FormularioPassword from '../components/FormularioPassword'

const STATUS_COLOR = {
  activo: '#0984e3', en_proceso: '#c9a84c', audiencia: '#6c5ce7',
  cerrado: '#636e72', ganado: '#00b894', perdido: '#d63031',
}

export default function DashboardCliente({ session, userProfile }) {
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [activePage, setActivePage] = useState(() => {
    const saved = sessionStorage.getItem('sar_cliente_page')
    return saved && saved !== 'mensajes' ? saved : 'inicio'
  })
  const [caso, setCaso] = useState(null)
  const [casos, setCasos] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    sessionStorage.setItem('sar_cliente_page', activePage)
  }, [activePage])

  useEffect(() => { fetchCaso() }, [userProfile?.client_id])

  const fetchCaso = async () => {
    const clientId = userProfile?.client_id
    if (!clientId) {
      setCaso(null)
      setCasos([])
      setLoading(false)
      return
    }

    const { data } = await supabase
      .from('cases')
      .select('*, clients(nombre, apellido)')
      .eq('client_id', clientId)
      .order('creado_en', { ascending: false })

    const lista = data || []
    const conFicha = await Promise.all(lista.map(async (item) => {
      const { data: ficha, error } = await supabase.rpc('ficha_proceso_cliente', { p_case_id: item.id })
      if (error) console.log('ficha proceso:', error.message)
      return { ...item, ficha: ficha || null }
    }))

    setCasos(conFicha)
    setCaso(conFicha[0] || null)
    setLoading(false)
  }

  const menuItems = [
    { id: 'inicio', label: 'Inicio', icon: LayoutDashboard },
    { id: 'caso', label: 'Mi Caso', icon: Briefcase },
    { id: 'documentos', label: 'Documentos', icon: FileText },
    { id: 'audiencias', label: 'Audiencias', icon: Calendar },
    { id: 'perfil', label: 'Mi perfil', icon: User },
  ]

  const hora = new Date().getHours()
  const saludo = hora < 12 ? 'Buenos días' : hora < 19 ? 'Buenas tardes' : 'Buenas noches'
  const nombreUsuario = userProfile?.nombre || 'Cliente'
  const iniciales = `${userProfile?.nombre?.[0] || ''}${userProfile?.apellido?.[0] || ''}`.toUpperCase()
  const isHome = activePage === 'inicio'
  const pageLabel = menuItems.find(m => m.id === activePage)?.label
  const pageSubtitles = {
    caso: 'Estado y etapas de tu proceso',
    documentos: 'Archivos compartidos contigo',
    audiencias: 'Citas y citaciones',
    perfil: 'Tus datos, tu proceso y tu contraseña',
  }

  const sinVinculo = !loading && !userProfile?.client_id
  const sinCaso = !loading && !!userProfile?.client_id && !caso

  return (
    <div style={styles.container}>
      <div style={{ ...styles.sidebar, width: sidebarOpen ? '260px' : '70px' }}>
        <div style={{
          ...styles.sidebarHeader,
          flexDirection: sidebarOpen ? 'row' : 'column',
          justifyContent: sidebarOpen ? 'space-between' : 'center',
          gap: sidebarOpen ? '12px' : '14px',
          padding: sidebarOpen ? '22px 16px' : '20px 10px',
        }}>
          <div style={{
            ...styles.logoWrap,
            justifyContent: sidebarOpen ? 'flex-start' : 'center',
            width: sidebarOpen ? 'auto' : '100%',
          }}>
            <img
              src={logo}
              alt="SAR Consultores Integrales"
              style={{ height: sidebarOpen ? '44px' : '36px', width: 'auto', display: 'block', objectFit: 'contain' }}
            />
            {sidebarOpen && (
              <div style={styles.logoText}>
                <span style={styles.logoSub}>Portal Cliente</span>
              </div>
            )}
          </div>
          <button style={styles.menuBtn} onClick={() => setSidebarOpen(!sidebarOpen)} title={sidebarOpen ? 'Ocultar menú' : 'Mostrar menú'}>
            {sidebarOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>

        <nav style={styles.nav}>
          {menuItems.map(item => {
            const Icon = item.icon
            const active = activePage === item.id
            return (
              <button
                key={item.id}
                style={{
                  ...styles.navItem,
                  backgroundColor: active ? 'rgba(201,168,76,0.15)' : 'transparent',
                  borderLeft: active ? '3px solid #c9a84c' : '3px solid transparent',
                }}
                onClick={() => setActivePage(item.id)}
              >
                <Icon size={20} color={active ? '#c9a84c' : '#a0aec0'} />
                {sidebarOpen && (
                  <span style={{ ...styles.navLabel, color: active ? '#c9a84c' : '#a0aec0' }}>{item.label}</span>
                )}
              </button>
            )
          })}
        </nav>

        <div style={styles.logoutWrap}>
          <button style={styles.logoutBtn} onClick={() => supabase.auth.signOut()}>
            <LogOut size={18} color="#fab1a0" />
            {sidebarOpen && <span style={styles.logoutLabel}>Cerrar sesión</span>}
          </button>
        </div>
      </div>

      <div style={{ ...styles.main, marginLeft: sidebarOpen ? '260px' : '70px' }}>
        <div style={styles.topbar}>
          <div>
            {isHome ? (
              <>
                <p style={styles.brandLine}>SAR Consultores Integrales</p>
                <h1 style={styles.pageTitleHome}>{saludo}, {nombreUsuario}</h1>
                <div style={styles.titleAccent} />
              </>
            ) : (
              <>
                <p style={styles.brandLine}>SAR Consultores Integrales</p>
                <h1 style={styles.pageTitle}>{pageLabel}</h1>
                <p style={styles.pageSubtitle}>{pageSubtitles[activePage] || 'Portal del Cliente'}</p>
                <div style={styles.titleAccent} />
              </>
            )}
          </div>
          <div style={styles.userInfo}>
            <NotificacionesCampana
              userProfile={userProfile}
              onIrAudiencias={() => setActivePage('audiencias')}
              onAbrirCaso={() => setActivePage('caso')}
            />
            <div>
              <p style={styles.userName}>{nombreUsuario}{userProfile?.apellido ? ` ${userProfile.apellido}` : ''}</p>
              <p style={styles.userEmail}>{session?.user?.email}</p>
              <p style={styles.userRol}>Cliente</p>
            </div>
            <div style={styles.avatar}>{iniciales || '?'}</div>
          </div>
        </div>

        <div style={styles.content}>
          {loading ? (
            <div style={styles.estadoCard}>
              <p style={{ color: '#b2bec3', margin: 0 }}>Cargando tu información...</p>
            </div>
          ) : activePage === 'perfil' ? (
            <PerfilCliente session={session} userProfile={userProfile} casos={casos} />
          ) : sinVinculo ? (
            <EstadoVacio
              titulo="Cuenta pendiente de vincular"
              texto="Tu acceso está activo, pero aún no está asociado a una ficha de cliente. El despacho completará este paso."
              extra={userProfile?.email || session?.user?.email}
            />
          ) : (
            <>
              {activePage === 'inicio' && (
                <InicioCliente
                  caso={caso}
                  sinCaso={sinCaso}
                  onIrCaso={() => setActivePage('caso')}
                />
              )}
              {activePage === 'caso' && (
                sinCaso
                  ? <EstadoVacio titulo="Sin caso asignado" texto="Cuando el despacho vincule un expediente, aquí verás el detalle y las etapas." />
                  : <CasoView caso={caso} casos={casos} />
              )}
              {activePage === 'documentos' && (
                sinCaso
                  ? <EstadoVacio titulo="Sin documentos" texto="Los documentos aparecerán cuando tengas un caso asignado." />
                  : <DocumentosTab casoId={caso.id} clientId={userProfile.client_id} />
              )}
              {activePage === 'audiencias' && (
                sinCaso
                  ? <EstadoVacio titulo="Sin audiencias" texto="Las citas de tu caso aparecerán aquí." />
                  : <AudienciasCliente casoId={caso.id} />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function PerfilCliente({ session, userProfile, casos }) {
  const [ficha, setFicha] = useState(null)
  const [cargandoFicha, setCargandoFicha] = useState(true)
  const correoAcceso = userProfile?.email || session?.user?.email || ''

  useEffect(() => {
    let vivo = true
    const cargar = async () => {
      if (!userProfile?.client_id) {
        if (vivo) setCargandoFicha(false)
        return
      }
      const { data } = await supabase
        .from('clients')
        .select('nombre, apellido, documento, correo, telefono, direccion, ciudad, tipo_persona')
        .eq('id', userProfile.client_id)
        .maybeSingle()
      if (!vivo) return
      setFicha(data)
      setCargandoFicha(false)
    }
    cargar()
    return () => { vivo = false }
  }, [userProfile?.client_id])

  const nombre = [ficha?.nombre || userProfile?.nombre, ficha?.apellido || userProfile?.apellido].filter(Boolean).join(' ')
  const iniciales = `${(ficha?.nombre || userProfile?.nombre || '')[0] || ''}${(ficha?.apellido || userProfile?.apellido || '')[0] || ''}`.toUpperCase()
  const tipo = ficha?.tipo_persona === 'juridica' ? 'Persona jurídica' : 'Persona natural'
  const datos = [
    { icono: FileText, etiqueta: 'Documento', valor: ficha?.documento },
    { icono: Mail, etiqueta: 'Correo', valor: ficha?.correo || correoAcceso },
    { icono: Phone, etiqueta: 'Teléfono', valor: ficha?.telefono },
    { icono: MapPin, etiqueta: 'Ciudad', valor: ficha?.ciudad },
    { icono: MapPin, etiqueta: 'Dirección', valor: ficha?.direccion },
  ]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {casos?.length ? casos.map((item) => (
        <DatosProceso key={item.id} caso={item} />
      )) : (
        <div style={styles.panel}>
          <p style={styles.perfilEtiqueta}>Tu proceso</p>
          <p style={{ margin: 0, fontSize: '14px', color: '#636e72' }}>Aún no tienes un proceso vinculado.</p>
        </div>
      )}
      <div style={styles.perfilGrid}>
      <div style={styles.panel}>
        <p style={styles.perfilEtiqueta}>Ficha del cliente</p>
        {cargandoFicha ? (
          <p style={{ color: '#b2bec3', margin: 0 }}>Cargando tus datos...</p>
        ) : (
          <>
            <div style={styles.perfilCabeza}>
              <div style={styles.perfilAvatar}>{iniciales || '?'}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={styles.perfilTope}>
                  <h2 style={styles.perfilNombre}>{nombre || 'Cliente'}</h2>
                  <span style={{
                    ...styles.badge,
                    backgroundColor: (ficha?.tipo_persona === 'juridica' ? '#0984e3' : '#00b894') + '18',
                    color: ficha?.tipo_persona === 'juridica' ? '#0984e3' : '#00b894',
                  }}>
                    {userProfile?.client_id ? tipo : 'Sin ficha'}
                  </span>
                </div>
                <p style={styles.perfilDoc}>Doc: {ficha?.documento?.trim() || 'Sin registrar'}</p>
                <div style={styles.perfilDetalles}>
                  {datos.filter((dato) => dato.etiqueta !== 'Documento').map((dato) => {
                    const Icono = dato.icono
                    return (
                      <div key={dato.etiqueta} style={styles.perfilDetalle}>
                        <Icono size={13} color="#8b949e" />
                        <span style={styles.perfilDetalleTexto}>{dato.valor?.trim() || 'Sin registrar'}</span>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
            <p style={styles.perfilNota}>
              Estos datos los lleva el despacho. Si alguno está mal, escríbeles para corregirlo.
            </p>
          </>
        )}
      </div>

      <div style={styles.panel}>
        <p style={styles.perfilEtiqueta}>Acceso al portal</p>
        <h2 style={styles.perfilNombre}>Actualizar contraseña</h2>
        <p style={styles.perfilNota}>
          Si entraste con Temporal123!, cámbiala aquí. La nueva queda en tu cuenta y sirve en el siguiente inicio de sesión.
        </p>
        <p style={{ margin: '0 0 16px', fontSize: '13px', color: '#8b949e' }}>Correo de acceso: {correoAcceso || 'Sin correo'}</p>
        <FormularioPassword email={correoAcceso} />
      </div>
      </div>
    </div>
  )
}

function DatosProceso({ caso }) {
  const ficha = caso?.ficha || {}
  const partes = Array.isArray(ficha.partes) ? ficha.partes : []
  const demandantes = partes.filter((p) => p.calidad === 'demandante')
  const demandados = partes.filter((p) => p.calidad === 'demandado')
  const ciudad = ficha.ciudad || caso.ciudad
  const apertura = caso.fecha_apertura
    ? new Date(caso.fecha_apertura).toLocaleDateString('es-CO')
    : null
  const meta = [
    { etiqueta: 'Abogado', valor: ficha.abogado },
    { etiqueta: 'Juzgado', valor: ficha.juzgado },
    { etiqueta: 'Ciudad', valor: ciudad },
    { etiqueta: 'Apertura', valor: apertura },
  ]

  return (
    <div style={styles.procesoBloque}>
      <div style={styles.procesoHeader}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={styles.procesoTope}>
            <span style={{
              ...styles.badge,
              backgroundColor: (STATUS_COLOR[caso.status] || '#636e72') + '18',
              color: STATUS_COLOR[caso.status] || '#636e72',
            }}>
              {caso.status?.replace('_', ' ')}
            </span>
            {caso.numero_radicado && <span style={styles.radicado}>{caso.numero_radicado}</span>}
          </div>
          <h2 style={styles.procesoTitulo}>{caso.titulo}</h2>
          {caso.descripcion && <p style={styles.casoDesc}>{caso.descripcion}</p>}
        </div>
        <div style={styles.procesoMeta}>
          {meta.map((item) => (
            <div key={item.etiqueta} style={styles.procesoMetaItem}>
              <span style={styles.procesoMetaLabel}>{item.etiqueta}</span>
              <span style={styles.procesoMetaValor}>{item.valor?.trim?.() ? item.valor : '—'}</span>
            </div>
          ))}
        </div>
      </div>

      <div style={styles.partesCaja}>
        <h3 style={styles.partesTitulo}>Partes del proceso</h3>
        <div style={styles.partesCols}>
          <ListaPartes titulo="Demandantes" color="#6c5ce7" lista={demandantes} />
          <ListaPartes titulo="Demandados" color="#e17055" lista={demandados} />
        </div>
      </div>
    </div>
  )
}

function ListaPartes({ titulo, color, lista }) {
  return (
    <div style={styles.partesCol}>
      <p style={{ ...styles.partesColTitulo, color }}>{titulo}</p>
      {lista.length === 0 ? (
        <p style={styles.partesVacio}>Ninguno</p>
      ) : lista.map((parte, i) => (
        <p key={`${parte.nombre}-${i}`} style={styles.parteNombre}>
          {parte.nombre}
          {parte.es_nuestro_cliente ? <span style={styles.parteTu}>Tú</span> : null}
        </p>
      ))}
    </div>
  )
}

function EstadoVacio({ titulo, texto, extra }) {
  return (
    <div style={styles.estadoCard}>
      <div style={styles.estadoIcon}>
        <Briefcase size={28} color="#c9a84c" />
      </div>
      <h2 style={styles.estadoTitulo}>{titulo}</h2>
      <p style={styles.estadoTexto}>{texto}</p>
      {extra && <p style={styles.estadoEmail}>{extra}</p>}
    </div>
  )
}

function InicioCliente({ caso, sinCaso, onIrCaso }) {
  if (sinCaso) {
    return (
      <EstadoVacio
        titulo="Aún no tienes casos asignados"
        texto="Cuando el despacho vincule un expediente a tu perfil, aquí verás un resumen de tu proceso."
      />
    )
  }

  return (
    <div>
      <div style={styles.welcomeCard}>
        <div>
          <p style={styles.welcomeEyebrow}>Tu expediente</p>
          <h2 style={styles.welcomeTitle}>{caso.titulo}</h2>
          <p style={styles.welcomeText}>
            Revisa el avance del proceso, documentos compartidos y próximas audiencias desde el menú.
          </p>
          <button style={styles.btnPrimario} onClick={onIrCaso}>Ver mi caso</button>
        </div>
        <span style={{
          ...styles.badge,
          backgroundColor: (STATUS_COLOR[caso.status] || '#636e72') + '25',
          color: STATUS_COLOR[caso.status] || '#636e72',
        }}>
          {caso.status?.replace('_', ' ')}
        </span>
      </div>

      <DatosProceso caso={caso} />
    </div>
  )
}

function CasoView({ caso, casos }) {
  const lista = casos?.length ? casos : [caso]
  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {lista.map((item) => <DatosProceso key={item.id} caso={item} />)}
      </div>
      <div style={{ marginTop: '16px' }}>
        {lista.length > 1 && (
          <p style={{ margin: '0 0 12px', fontSize: '13px', color: '#636e72' }}>
            Etapas de {caso.titulo}
          </p>
        )}
        <ProcesoTab casoId={caso.id} />
      </div>
    </>
  )
}

function fechaEtapa(fecha) {
  if (!fecha) return ''
  return new Date(`${String(fecha).slice(0, 10)}T12:00:00`).toLocaleDateString('es-CO')
}

function diasHastaTermino(fecha) {
  if (!fecha) return null
  const [y, m, d] = String(fecha).slice(0, 10).split('-').map(Number)
  const hoy = new Date()
  const hoyIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(hoy)
  const [hy, hm, hd] = hoyIso.split('-').map(Number)
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(hy, hm - 1, hd)) / 86400000)
}

function terminoAvisado(etapa) {
  const fecha = String(etapa?.fecha_termino || '').slice(0, 10)
  const alta = String(etapa?.aviso_alta_para || '').slice(0, 10)
  return !!fecha && alta === fecha
}

function textoTerminoCliente(fecha) {
  const dias = diasHastaTermino(fecha)
  if (dias == null) return { texto: '', color: '#636e72' }
  if (dias < 0) return { texto: 'Vencido', color: '#636e72' }
  if (dias === 0) return { texto: 'Vence hoy', color: '#d63031' }
  if (dias === 1) return { texto: 'Vence mañana', color: '#e17055' }
  return { texto: `Vence en ${dias} días`, color: '#9a7209' }
}

function ProcesoTab({ casoId }) {
  const [etapas, setEtapas] = useState([])
  const [docsPorEtapa, setDocsPorEtapa] = useState({})
  const [vista, setVista] = useState(null)
  const vistaRef = useRef(null)

  useEffect(() => { fetchEtapas() }, [casoId])
  useEffect(() => { vistaRef.current = vista }, [vista])
  useEffect(() => () => {
    if (vistaRef.current?.url) URL.revokeObjectURL(vistaRef.current.url)
  }, [])

  const fetchEtapas = async () => {
    const [{ data }, docsRes] = await Promise.all([
      supabase
        .from('case_stages')
        .select('*')
        .eq('case_id', casoId)
        .order('orden', { ascending: true }),
      supabase
        .from('documents')
        .select('id, nombre, url, tipo_documento, stage_id, visible_cliente')
        .eq('case_id', casoId)
        .not('stage_id', 'is', null)
        .order('creado_en', { ascending: true }),
    ])
    setEtapas(data || [])
    const grupos = {}
    for (const doc of docsRes.data || []) {
      if (doc.visible_cliente === false || !doc.stage_id) continue
      if (!grupos[doc.stage_id]) grupos[doc.stage_id] = []
      grupos[doc.stage_id].push(doc)
    }
    setDocsPorEtapa(grupos)
  }

  const visualizar = async (doc) => {
    if (vista?.url) URL.revokeObjectURL(vista.url)
    const { data, error } = await supabase.storage.from('documentos').download(doc.url)
    if (error || !data) {
      alert('No se pudo abrir el documento.')
      return
    }
    setVista({ ...doc, url: URL.createObjectURL(data) })
  }

  const cerrarVista = () => {
    if (vista?.url) URL.revokeObjectURL(vista.url)
    setVista(null)
  }

  const esImagen = (tipo) => tipo?.startsWith('image/')
  const esPdf = (tipo, nombre) => tipo?.includes('pdf') || nombre?.toLowerCase().endsWith('.pdf')

  const completadas = etapas.filter(e => e.estado === 'completado').length
  const progreso = etapas.length > 0 ? Math.round((completadas / etapas.length) * 100) : 0
  const estadoColor = { pendiente: '#b2bec3', en_proceso: '#c9a84c', completado: '#00b894', omitido: '#636e72' }
  const estadoIcono = {
    pendiente: <Clock size={16} color="#b2bec3" />,
    en_proceso: <Loader size={16} color="#c9a84c" />,
    completado: <CheckCircle size={16} color="#00b894" />,
    omitido: <XCircle size={16} color="#636e72" />,
  }
  const estadoLabel = { pendiente: 'Pendiente', en_proceso: 'En Proceso', completado: 'Completado', omitido: 'Omitido' }

  return (
    <div style={styles.panel}>
      {etapas.length > 0 && (
        <div style={styles.progresoBox}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
            <span style={{ fontSize: '14px', fontWeight: '600', color: '#1a1a2e' }}>Progreso de tu caso</span>
            <span style={{ fontSize: '14px', fontWeight: '700', color: '#00b894' }}>{progreso}%</span>
          </div>
          <div style={{ height: '10px', backgroundColor: '#dfe6e9', borderRadius: '5px', overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${progreso}%`, backgroundColor: '#00b894', borderRadius: '5px', transition: 'width 0.5s ease' }} />
          </div>
          <p style={{ fontSize: '12px', color: '#b2bec3', marginTop: '8px' }}>{completadas} de {etapas.length} etapas completadas</p>
        </div>
      )}

      {etapas.length === 0 ? (
        <div style={styles.empty}>
          <TrendingUp size={40} color="#dfe6e9" />
          <p style={{ color: '#b2bec3', marginTop: '12px' }}>Las etapas de tu caso aparecerán aquí</p>
        </div>
      ) : (
        etapas.map((etapa, i) => {
          const docs = docsPorEtapa[etapa.id] || []
          const termino = terminoAvisado(etapa) ? textoTerminoCliente(etapa.fecha_termino) : null
          return (
            <div key={etapa.id} style={styles.etapaRow}>
              <div style={{ ...styles.etapaNum, backgroundColor: etapa.estado === 'completado' ? '#00b894' : '#1a1a2e' }}>{i + 1}</div>
              <div style={styles.etapaInfo}>
                <div style={styles.etapaCabeza}>
                  <span style={{ fontSize: '14px', fontWeight: '600', color: '#1a1a2e' }}>{etapa.nombre}</span>
                  <span style={{ ...styles.estadoBadge, backgroundColor: estadoColor[etapa.estado] + '20', color: estadoColor[etapa.estado] }}>
                    {estadoIcono[etapa.estado]} {estadoLabel[etapa.estado]}
                  </span>
                </div>
                {(etapa.fecha || termino) && (
                  <p style={styles.etapaMeta}>
                    {etapa.fecha ? <span>Fecha {fechaEtapa(etapa.fecha)}</span> : null}
                    {termino ? (
                      <span style={{ color: termino.color, fontWeight: 700 }}>
                        Término {fechaEtapa(etapa.fecha_termino)} · {termino.texto}
                      </span>
                    ) : null}
                  </p>
                )}
                {etapa.notas && <p style={{ fontSize: '13px', color: '#636e72', margin: '6px 0 0' }}>{etapa.notas}</p>}
                {etapa.fecha_completado && (
                  <p style={{ fontSize: '12px', color: '#00b894', margin: '6px 0 0' }}>
                    Completado: {new Date(etapa.fecha_completado).toLocaleDateString('es-CO')}
                  </p>
                )}
                {docs.length > 0 && (
                  <div style={styles.etapaDocs}>
                    {docs.map((doc) => (
                      <div key={doc.id} style={styles.etapaDoc}>
                        <FileText size={14} color="#c9a84c" />
                        <span style={styles.etapaDocNombre}>{doc.nombre}</span>
                        <button style={styles.btnVer} onClick={() => visualizar(doc)}>
                          <Eye size={14} /> Ver
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )
        })
      )}

      {vista && (
        <div style={styles.viewerBox}>
          <div style={styles.viewerHeader}>
            <span style={styles.docNombre}>{vista.nombre}</span>
            <button style={styles.closeBtn} onClick={cerrarVista}><X size={18} /></button>
          </div>
          {esImagen(vista.tipo_documento) ? (
            <img src={vista.url} alt={vista.nombre} style={styles.viewerImg} />
          ) : esPdf(vista.tipo_documento, vista.nombre) ? (
            <iframe src={vista.url} title={vista.nombre} style={styles.viewerFrame} />
          ) : (
            <div style={styles.viewerFallback}>
              <p style={{ color: '#636e72', margin: 0 }}>Vista previa no disponible para este archivo. Está en Documentos para descargarlo.</p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function DocumentosTab({ casoId, clientId }) {
  const [documentos, setDocumentos] = useState([])
  const [casosTitulo, setCasosTitulo] = useState({})
  const [errorCarga, setErrorCarga] = useState('')
  const [vista, setVista] = useState(null)
  const vistaRef = useRef(null)

  useEffect(() => { fetchDocumentos() }, [casoId, clientId])
  useEffect(() => { vistaRef.current = vista }, [vista])
  useEffect(() => () => {
    if (vistaRef.current?.url) URL.revokeObjectURL(vistaRef.current.url)
  }, [])

  const fetchDocumentos = async () => {
    setErrorCarga('')
    let caseIds = casoId ? [casoId] : []
    const titulos = {}

    if (clientId) {
      const { data: casos } = await supabase
        .from('cases')
        .select('id, titulo')
        .eq('client_id', clientId)
      if (casos?.length) {
        caseIds = casos.map(c => c.id)
        casos.forEach(c => { titulos[c.id] = c.titulo })
      }
    }

    setCasosTitulo(titulos)
    if (!caseIds.length) {
      setDocumentos([])
      return
    }

    const { data, error } = await supabase
      .from('documents')
      .select('*')
      .in('case_id', caseIds)
      .order('creado_en', { ascending: false })

    if (error) {
      setDocumentos([])
      setErrorCarga('No se pudieron cargar los documentos. Avisa al despacho.')
      return
    }
    setDocumentos((data || []).filter((doc) => doc.visible_cliente !== false))
  }

  const abrirBlob = async (doc) => {
    const { data, error } = await supabase.storage.from('documentos').download(doc.url)
    if (error || !data) return null
    return URL.createObjectURL(data)
  }

  const descargar = async (doc) => {
    const url = await abrirBlob(doc)
    if (!url) {
      alert('No se pudo descargar el documento.')
      return
    }
    const a = document.createElement('a')
    a.href = url
    a.download = doc.nombre
    a.click()
    URL.revokeObjectURL(url)
  }

  const visualizar = async (doc) => {
    if (vista?.url) URL.revokeObjectURL(vista.url)
    const url = await abrirBlob(doc)
    if (!url) {
      alert('No se pudo abrir el documento.')
      return
    }
    setVista({ ...doc, url })
  }

  const cerrarVista = () => {
    if (vista?.url) URL.revokeObjectURL(vista.url)
    setVista(null)
  }

  const esImagen = (tipo) => tipo?.startsWith('image/')
  const esPdf = (tipo, nombre) => tipo?.includes('pdf') || nombre?.toLowerCase().endsWith('.pdf')

  return (
    <div style={styles.panel}>
      {errorCarga ? (
        <div style={styles.empty}>
          <FileText size={40} color="#dfe6e9" />
          <p style={{ color: '#b2bec3', marginTop: '12px' }}>{errorCarga}</p>
        </div>
      ) : documentos.length === 0 ? (
        <div style={styles.empty}>
          <FileText size={40} color="#dfe6e9" />
          <p style={{ color: '#b2bec3', marginTop: '12px' }}>No hay documentos disponibles aún</p>
        </div>
      ) : (
        documentos.map(doc => (
          <div key={doc.id} style={styles.docRow}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={styles.docNombre}>{doc.nombre}</p>
              <p style={styles.docFecha}>
                {doc.creado_en
                  ? new Date(doc.creado_en).toLocaleDateString('es-CO', { dateStyle: 'medium' })
                  : 'Sin fecha'}
                {Object.keys(casosTitulo).length > 1 && casosTitulo[doc.case_id]
                  ? ` · ${casosTitulo[doc.case_id]}`
                  : ''}
              </p>
            </div>
            <div style={styles.docAcciones}>
              <button style={styles.btnVer} onClick={() => visualizar(doc)}>
                <Eye size={14} /> Ver
              </button>
              <button style={styles.btnDescargar} onClick={() => descargar(doc)}>
                <Download size={14} /> Descargar
              </button>
            </div>
          </div>
        ))
      )}

      {vista && (
        <div style={styles.viewerBox}>
          <div style={styles.viewerHeader}>
            <span style={styles.docNombre}>{vista.nombre}</span>
            <button style={styles.closeBtn} onClick={cerrarVista}><X size={18} /></button>
          </div>
          {esImagen(vista.tipo_documento) ? (
            <img src={vista.url} alt={vista.nombre} style={styles.viewerImg} />
          ) : esPdf(vista.tipo_documento, vista.nombre) ? (
            <iframe src={vista.url} title={vista.nombre} style={styles.viewerFrame} />
          ) : (
            <div style={styles.viewerFallback}>
              <p style={{ color: '#636e72', margin: '0 0 12px' }}>Vista previa no disponible para este archivo. Puedes descargarlo.</p>
              <button style={styles.btnDescargar} onClick={() => descargar(vista)}>Descargar archivo</button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function AudienciasCliente({ casoId }) {
  const [audiencias, setAudiencias] = useState([])

  useEffect(() => { fetchAudiencias() }, [casoId])

  const fetchAudiencias = async () => {
    const { data } = await supabase
      .from('audiencias')
      .select('*')
      .eq('case_id', casoId)
      .order('fecha_hora', { ascending: true })
    setAudiencias(data || [])
  }

  return (
    <div style={styles.panel}>
      {audiencias.length === 0 ? (
        <div style={styles.empty}>
          <Calendar size={40} color="#dfe6e9" />
          <p style={{ color: '#b2bec3', marginTop: '12px' }}>No hay audiencias programadas</p>
        </div>
      ) : (
        audiencias.map(a => {
          const fecha = a.fecha_hora ? new Date(a.fecha_hora) : null
          return (
            <div key={a.id} style={styles.docRow}>
              <div>
                <p style={{ fontSize: '14px', fontWeight: '600', color: '#1a1a2e', margin: 0 }}>{a.titulo}</p>
                <p style={{ fontSize: '13px', color: '#636e72', margin: '4px 0 0' }}>
                  {fecha
                    ? fecha.toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })
                    : 'Sin fecha'}
                  {a.lugar ? ` · ${a.lugar}` : ''}
                </p>
              </div>
              <span style={{
                ...styles.badge,
                backgroundColor: '#0984e320',
                color: '#0984e3',
                textTransform: 'capitalize',
              }}>
                {a.estado || 'programada'}
              </span>
            </div>
          )
        })
      )}
    </div>
  )
}

const styles = {
  container: { display: 'flex', minHeight: '100vh', backgroundColor: '#f5f6fa' },
  sidebar: {
    backgroundColor: '#1a1a2e', display: 'flex', flexDirection: 'column',
    transition: 'width 0.3s ease', position: 'fixed', height: '100vh', zIndex: 100, overflow: 'hidden',
  },
  sidebarHeader: {
    display: 'flex', alignItems: 'center', borderBottom: '1px solid rgba(255,255,255,0.08)', minHeight: '88px',
  },
  logoWrap: { display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 },
  logoText: { display: 'flex', flexDirection: 'column', justifyContent: 'center', lineHeight: 1.1 },
  logoSub: {
    color: 'rgba(255,255,255,0.7)', fontSize: '11px', fontWeight: '600',
    letterSpacing: '0.06em', textTransform: 'uppercase', lineHeight: 1.2, maxWidth: '140px',
  },
  menuBtn: {
    background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.08)',
    borderRadius: '8px', cursor: 'pointer', color: '#a0aec0', padding: '8px',
    display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  nav: { flex: 1, padding: '16px 8px', display: 'flex', flexDirection: 'column', gap: '4px' },
  navItem: {
    display: 'flex', alignItems: 'center', gap: '12px', padding: '12px',
    borderRadius: '8px', border: 'none', cursor: 'pointer', transition: 'all 0.2s', width: '100%',
  },
  navLabel: { fontSize: '14px', fontWeight: '500', whiteSpace: 'nowrap' },
  logoutWrap: { padding: '12px', borderTop: '1px solid rgba(255,255,255,0.08)' },
  logoutBtn: {
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px',
    width: '100%', padding: '12px 14px', border: '1px solid rgba(214,48,49,0.35)',
    borderRadius: '10px', background: 'rgba(214,48,49,0.12)', cursor: 'pointer',
  },
  logoutLabel: { fontSize: '14px', fontWeight: '600', color: '#fab1a0', whiteSpace: 'nowrap' },
  main: { flex: 1, transition: 'margin 0.3s ease' },
  topbar: {
    background: 'linear-gradient(180deg, #22223a 0%, #1a1a2e 100%)',
    padding: '22px 32px', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
    boxShadow: '0 4px 16px rgba(26,26,46,0.25)', borderBottom: '1px solid rgba(201,168,76,0.15)',
  },
  brandLine: {
    fontSize: '12px', fontWeight: '700', letterSpacing: '0.12em',
    textTransform: 'uppercase', color: '#c9a84c', margin: '0 0 6px',
  },
  pageTitleHome: {
    fontSize: '30px', fontWeight: '700', color: '#ffffff', margin: 0,
    letterSpacing: '-0.02em', lineHeight: 1.15,
  },
  titleAccent: {
    width: '48px', height: '3px', backgroundColor: '#c9a84c', borderRadius: '2px', marginTop: '10px',
  },
  pageTitle: { fontSize: '26px', fontWeight: '700', color: '#ffffff', margin: 0, letterSpacing: '-0.02em' },
  pageSubtitle: { fontSize: '13px', color: 'rgba(255,255,255,0.45)', marginTop: '4px' },
  userInfo: { display: 'flex', alignItems: 'center', gap: '14px', textAlign: 'right' },
  avatar: {
    width: '56px', height: '56px', borderRadius: '50%', backgroundColor: 'rgba(201,168,76,0.12)',
    color: '#c9a84c', display: 'flex', alignItems: 'center', justifyContent: 'center',
    fontWeight: '700', fontSize: '18px', border: '2px solid #c9a84c',
    boxShadow: '0 4px 12px rgba(0,0,0,0.25)', flexShrink: 0,
  },
  userName: { fontSize: '16px', fontWeight: '700', color: '#ffffff', margin: 0 },
  userEmail: { fontSize: '13px', color: 'rgba(255,255,255,0.55)', margin: '3px 0 0' },
  userRol: {
    fontSize: '11px', fontWeight: '700', color: '#c9a84c', textTransform: 'capitalize',
    margin: '4px 0 0', letterSpacing: '0.04em',
  },
  content: { padding: '32px' },
  estadoCard: {
    backgroundColor: '#fff', borderRadius: '14px', padding: '40px 32px', textAlign: 'center',
    border: '1px solid #eef0f3', boxShadow: '0 2px 10px rgba(26,26,46,0.06)', maxWidth: '560px', margin: '0 auto',
  },
  estadoIcon: {
    width: '64px', height: '64px', borderRadius: '16px', backgroundColor: 'rgba(201,168,76,0.12)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 18px',
  },
  estadoTitulo: { fontSize: '20px', fontWeight: '700', color: '#1a1a2e', margin: '0 0 10px' },
  estadoTexto: { fontSize: '14px', color: '#636e72', margin: '0 auto', maxWidth: '440px', lineHeight: 1.5 },
  estadoEmail: { fontSize: '13px', color: '#b2bec3', margin: '16px 0 0' },
  welcomeCard: {
    background: 'linear-gradient(135deg, #1a1a2e 0%, #2d2d4a 100%)',
    borderRadius: '14px', padding: '28px 32px', marginBottom: '20px',
    display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '20px',
  },
  welcomeEyebrow: { fontSize: '12px', color: '#c9a84c', fontWeight: '700', letterSpacing: '0.08em', textTransform: 'uppercase', margin: 0 },
  welcomeTitle: { fontSize: '22px', fontWeight: '700', color: '#fff', margin: '8px 0' },
  welcomeText: { fontSize: '14px', color: 'rgba(255,255,255,0.65)', margin: '0 0 16px', maxWidth: '480px', lineHeight: 1.5 },
  btnPrimario: {
    backgroundColor: '#c9a84c', color: '#1a1a2e', border: 'none', padding: '10px 18px',
    borderRadius: '8px', cursor: 'pointer', fontWeight: '700', fontSize: '13px',
  },
  statsGrid: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px' },
  statCard: {
    backgroundColor: '#fff', borderRadius: '14px', padding: '20px',
    border: '1px solid #eef0f3', boxShadow: '0 2px 10px rgba(26,26,46,0.06)',
  },
  statLabel: { fontSize: '12px', color: '#8b949e', fontWeight: '600', textTransform: 'uppercase', margin: 0 },
  statValueSmall: { fontSize: '18px', fontWeight: '700', color: '#1a1a2e', margin: '8px 0 0' },
  casoCard: {
    backgroundColor: '#fff', borderRadius: '14px', padding: '24px', marginBottom: '20px',
    boxShadow: '0 2px 10px rgba(26,26,46,0.06)', border: '1px solid #eef0f3',
    display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '20px',
  },
  casoTop: { display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '8px' },
  badge: { padding: '4px 10px', borderRadius: '20px', fontSize: '12px', fontWeight: '600', textTransform: 'capitalize', display: 'inline-block' },
  radicado: { fontSize: '12px', color: '#b2bec3' },
  casoTitulo: { fontSize: '20px', fontWeight: '700', color: '#1a1a2e', marginBottom: '6px' },
  casoDesc: { fontSize: '14px', color: '#636e72', margin: 0 },
  casoMeta: { display: 'flex', gap: '20px', flexShrink: 0 },
  metaItem: { display: 'flex', flexDirection: 'column', gap: '4px' },
  metaLabel: { fontSize: '11px', color: '#b2bec3', textTransform: 'uppercase' },
  metaValor: { fontSize: '14px', fontWeight: '600', color: '#1a1a2e' },
  panel: {
    backgroundColor: '#fff', borderRadius: '14px', padding: '24px',
    boxShadow: '0 2px 10px rgba(26,26,46,0.06)', border: '1px solid #eef0f3',
  },
  perfilGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '16px', alignItems: 'start' },
  perfilEtiqueta: { margin: '0 0 14px', fontSize: '12px', color: '#c9a84c', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase' },
  perfilCabeza: { display: 'flex', alignItems: 'flex-start', gap: '14px' },
  perfilAvatar: {
    width: '48px', height: '48px', borderRadius: '50%', backgroundColor: '#1a1a2e',
    color: '#c9a84c', display: 'flex', alignItems: 'center', justifyContent: 'center',
    fontWeight: 700, fontSize: '15px', border: '2px solid rgba(201,168,76,0.35)', flexShrink: 0,
  },
  perfilTope: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' },
  perfilNombre: { margin: 0, fontSize: '18px', color: '#1a1a2e' },
  perfilDoc: { fontSize: '12px', color: '#8b949e', margin: '4px 0 8px', fontWeight: 500 },
  perfilDetalles: { display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' },
  perfilDetalle: { display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 },
  perfilDetalleTexto: { fontSize: '13px', color: '#636e72' },
  perfilNota: { margin: '16px 0 0', fontSize: '13px', color: '#636e72', lineHeight: 1.5 },
  procesoBloque: { display: 'flex', flexDirection: 'column', gap: '16px' },
  procesoHeader: {
    backgroundColor: '#fff', borderRadius: '14px', padding: '22px 24px',
    boxShadow: '0 2px 10px rgba(26,26,46,0.06)', border: '1px solid #eef0f3',
    display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '24px', flexWrap: 'wrap',
  },
  procesoTope: { display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px', flexWrap: 'wrap' },
  procesoTitulo: { fontSize: '24px', fontWeight: 700, color: '#1a1a2e', margin: '0 0 8px', letterSpacing: '-0.02em', lineHeight: 1.25 },
  procesoMeta: {
    display: 'grid', gridTemplateColumns: 'repeat(2, minmax(140px, 1fr))', gap: '14px 20px',
    backgroundColor: '#f8f9fb', borderRadius: '12px', padding: '14px 16px', border: '1px solid #eef0f3',
    flexShrink: 0, minWidth: '280px',
  },
  procesoMetaItem: { display: 'flex', flexDirection: 'column', gap: '4px' },
  procesoMetaLabel: { fontSize: '10px', color: '#8b949e', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.04em' },
  procesoMetaValor: { fontSize: '13px', fontWeight: 600, color: '#1a1a2e' },
  partesCaja: {
    backgroundColor: '#fff', borderRadius: '14px', padding: '20px',
    border: '1px solid #eef0f3', boxShadow: '0 2px 10px rgba(26,26,46,0.06)',
  },
  partesTitulo: { fontSize: '15px', fontWeight: 700, color: '#1a1a2e', margin: '0 0 14px' },
  partesCols: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' },
  partesCol: { backgroundColor: '#f8f9fa', borderRadius: '10px', padding: '12px' },
  partesColTitulo: { fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', margin: '0 0 10px', letterSpacing: '0.04em' },
  partesVacio: { fontSize: '13px', color: '#b2bec3', margin: 0 },
  parteNombre: { margin: '0 0 8px', fontSize: '13px', fontWeight: 600, color: '#1a1a2e', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' },
  parteTu: { fontSize: '10px', fontWeight: 700, color: '#c9a84c', backgroundColor: 'rgba(201,168,76,0.15)', borderRadius: '10px', padding: '2px 6px' },
  progresoBox: { backgroundColor: '#f8f9fa', borderRadius: '10px', padding: '16px', marginBottom: '20px' },
  empty: { display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '40px' },
  etapaRow: { display: 'flex', gap: '14px', alignItems: 'flex-start', marginBottom: '12px' },
  etapaNum: {
    width: '28px', height: '28px', borderRadius: '50%', color: '#c9a84c',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    fontSize: '12px', fontWeight: '700', flexShrink: 0,
  },
  etapaInfo: { flex: 1, backgroundColor: '#f8f9fa', borderRadius: '8px', padding: '12px 14px', minWidth: 0 },
  etapaCabeza: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' },
  etapaMeta: { display: 'flex', flexWrap: 'wrap', gap: '8px 16px', margin: '8px 0 0', fontSize: '12px', color: '#636e72' },
  etapaDocs: { display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '10px' },
  etapaDoc: {
    display: 'flex', alignItems: 'center', gap: '8px', backgroundColor: '#fff',
    border: '1px solid #eef0f3', borderRadius: '8px', padding: '8px 10px',
  },
  etapaDocNombre: { flex: 1, minWidth: 0, fontSize: '13px', color: '#1a1a2e', fontWeight: 600, wordBreak: 'break-word' },
  estadoBadge: {
    display: 'flex', alignItems: 'center', gap: '4px', padding: '3px 10px',
    borderRadius: '20px', fontSize: '12px', fontWeight: '600',
  },
  docRow: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap',
    backgroundColor: '#f8f9fb', borderRadius: '10px', padding: '14px 16px', marginBottom: '10px', gap: '12px',
    border: '1px solid #eef0f3',
  },
  docNombre: { fontSize: '14px', fontWeight: 600, color: '#1a1a2e', margin: 0, wordBreak: 'break-word' },
  docFecha: { fontSize: '12px', color: '#8b949e', margin: '4px 0 0' },
  docAcciones: { display: 'flex', gap: '8px', alignItems: 'center', flexShrink: 0 },
  btnVer: {
    display: 'flex', alignItems: 'center', gap: '6px', backgroundColor: '#c9a84c20',
    color: '#c9a84c', border: 'none', padding: '6px 14px', borderRadius: '6px',
    cursor: 'pointer', fontWeight: 600, fontSize: '13px',
  },
  btnDescargar: {
    display: 'flex', alignItems: 'center', gap: '6px', backgroundColor: '#0984e320',
    color: '#0984e3', border: 'none', padding: '6px 14px', borderRadius: '6px',
    cursor: 'pointer', fontWeight: '600', fontSize: '13px',
  },
  viewerBox: { marginTop: '16px', border: '1px solid #dfe6e9', borderRadius: '10px', overflow: 'hidden', backgroundColor: '#f8f9fa' },
  viewerHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', padding: '12px 16px', backgroundColor: '#fff', borderBottom: '1px solid #dfe6e9' },
  viewerImg: { display: 'block', maxWidth: '100%', maxHeight: '70vh', margin: '0 auto', padding: '16px' },
  viewerFrame: { width: '100%', height: '70vh', border: 'none', backgroundColor: '#fff' },
  viewerFallback: { padding: '40px', textAlign: 'center' },
  closeBtn: { background: 'none', border: 'none', cursor: 'pointer', color: '#636e72', flexShrink: 0 },
}
