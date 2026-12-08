import { useState, useEffect } from 'react'
import { supabase } from '../supabase'
import logo from '../assets/LOGO_RUBY_RAMOS_SIMBOLO.svg'
import {
  LayoutDashboard, Briefcase, Users, UserCheck,
  LogOut, Menu, X, Plus, CheckCircle, Settings, AlertCircle, FileText, Download,
  Calendar, Landmark, Eye, Trash2, ClipboardList, ChartColumn, Wallet
} from 'lucide-react'
import Casos from './Casos'
import Clientes from './Clientes'
import Documentos from './Documentos'
import Audiencias from './Audiencias'
import Honorarios from './Honorarios'
import Juzgados from './Juzgados'
import Estadisticas from './Estadisticas'
import Historial from './Historial'
import NotificacionesCampana from '../components/NotificacionesCampana'
import InformeAbogado from './InformeAbogado'
import { veEstadisticas, ROLES_ASIGNABLES_CASO, etiquetaRolAsignacion } from '../lib/permisos'
import { esDocx, esDocAntiguo, htmlDeDocx } from '../lib/vistaWord'

const STAFF_ROLES = ['abogado', 'socio', 'asistente', 'contador']
const OPS_ROLES = [...STAFF_ROLES, 'cliente']
const ALL_ROLES = [...OPS_ROLES, 'admin', 'superadmin']

const rolColor = {
  abogado: '#0984e3',
  socio: '#6c5ce7',
  asistente: '#c9a84c',
  contador: '#2d6a4f',
  cliente: '#00b894',
  admin: '#d63031',
  superadmin: '#e17055',
}

const statusColor = {
  activo: '#0984e3', en_proceso: '#c9a84c', audiencia: '#6c5ce7',
  cerrado: '#636e72', ganado: '#00b894', perdido: '#d63031',
}

const ARCHIVOS_EQUIPO = [
  { clave: 'contrato', titulo: 'Contrato SAR', urlKey: 'contrato_url', nombreKey: 'contrato_nombre', ocultarEnAdmin: true },
  { clave: 'hoja-vida', titulo: 'Hoja de vida', urlKey: 'hoja_vida_url', nombreKey: 'hoja_vida_nombre' },
  { clave: 'tarjeta', titulo: 'Tarjeta profesional', urlKey: 'tarjeta_url', nombreKey: 'tarjeta_nombre' },
]

export default function DashboardAdmin({ session, userProfile }) {
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [casoInicialId, setCasoInicialId] = useState(null)
  const [tabCasoInicial, setTabCasoInicial] = useState(null)
  const [focoCaso, setFocoCaso] = useState(null)
  const [activePage, setActivePage] = useState(() => {
    const guardada = sessionStorage.getItem('sar_admin_page') || 'dashboard'
    if (guardada === 'estadisticas' && !veEstadisticas(userProfile?.rol)) return 'dashboard'
    return guardada
  })
  const esSuperadmin = userProfile?.rol === 'superadmin'
  const esAsistente = userProfile?.rol === 'asistente'
  const puedeVerEstadisticas = veEstadisticas(userProfile?.rol)

  useEffect(() => {
    sessionStorage.setItem('sar_admin_page', activePage)
  }, [activePage])

  const menuItems = [
    { id: 'dashboard', label: 'Inicio', icon: LayoutDashboard },
    ...(puedeVerEstadisticas ? [{ id: 'estadisticas', label: 'Estadísticas', icon: ChartColumn }] : []),
    { id: 'casos', label: 'Casos', icon: Briefcase },
    { id: 'historial', label: 'Historial', icon: ClipboardList },
    { id: 'asignar', label: 'Asignar casos', icon: UserCheck },
    { id: 'abogados', label: 'Equipo', icon: UserCheck },
    { id: 'clientes', label: 'Clientes', icon: Users },
    { id: 'juzgados', label: 'Juzgados', icon: Landmark },
    { id: 'documentos', label: 'Documentos', icon: FileText },
    { id: 'audiencias', label: 'Audiencias', icon: Calendar },
    { id: 'honorarios', label: 'Honorarios', icon: Wallet },
    ...(esSuperadmin ? [{ id: 'sistema', label: 'Sistema', icon: Settings }] : []),
  ]

  const hora = new Date().getHours()
  const saludo = hora < 12 ? 'Buenos días' : hora < 19 ? 'Buenas tardes' : 'Buenas noches'
  const nombreUsuario = userProfile?.nombre || session.user.email?.split('@')[0] || ''
  const isHome = activePage === 'dashboard'
  const pageLabel = menuItems.find(m => m.id === activePage)?.label
  const pageSubtitles = {
    estadisticas: 'Indicadores y gráficas del despacho',
    casos: 'Expedientes y seguimiento',
    historial: 'Quién cargó tareas y archivos, y quién no',
    asignar: 'Asignar abogados a cada caso',
    abogados: 'Equipo del despacho y contratos SAR',
    clientes: 'Directorio del despacho',
    juzgados: 'Catálogo de despachos judiciales',
    documentos: 'Archivos de los expedientes',
    audiencias: 'Agenda de audiencias',
    honorarios: 'Acuerdos, abonos y vencimientos',
    sistema: 'Usuarios, roles y mantenimiento',
  }
  const pageSubtitle = pageSubtitles[activePage] || 'Panel del despacho'
  const iniciales = `${userProfile?.nombre?.[0] || ''}${userProfile?.apellido?.[0] || ''}`.toUpperCase()
  const rolLabel = esSuperadmin ? 'Superadmin' : esAsistente ? 'Asistente' : 'Administración'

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
              style={{
                height: sidebarOpen ? '44px' : '36px',
                width: 'auto',
                display: 'block',
                objectFit: 'contain',
              }}
            />
            {sidebarOpen && (
              <div style={styles.logoText}>
                <span style={styles.logoSub}>Consultores Integrales</span>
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
                <p style={styles.pageSubtitle}>{pageSubtitle}</p>
                <div style={styles.titleAccent} />
              </>
            )}
          </div>
          <div style={styles.userInfo}>
            <NotificacionesCampana
              userProfile={userProfile}
              onIrAudiencias={() => setActivePage('audiencias')}
              onIrHonorarios={() => setActivePage('honorarios')}
              onAbrirCaso={(id) => {
                setFocoCaso(null)
                setCasoInicialId(id)
                setTabCasoInicial(null)
                setActivePage('casos')
              }}
            />
            <div>
              <p style={styles.userName}>{nombreUsuario}{userProfile?.apellido ? ` ${userProfile.apellido}` : ''}</p>
              <p style={styles.userEmail}>{session.user.email}</p>
              <p style={styles.userRol}>{rolLabel}</p>
            </div>
            <div style={styles.avatar}>{iniciales || '?'}</div>
          </div>
        </div>

        <div style={styles.content}>
          {activePage === 'dashboard' && <AdminDashboard />}
          {activePage === 'estadisticas' && (
            <Estadisticas
              onAbrirCaso={(id) => {
                setFocoCaso(null)
                setCasoInicialId(id)
                setTabCasoInicial(null)
                setActivePage('casos')
              }}
            />
          )}
          {activePage === 'casos' && (
            <Casos
              session={session}
              userProfile={userProfile}
              casoInicialId={casoInicialId}
              tabInicial={tabCasoInicial}
              focoInicial={focoCaso}
              onLimpiarCasoInicial={() => {
                setCasoInicialId(null)
                setTabCasoInicial(null)
                setFocoCaso(null)
              }}
            />
          )}
          {activePage === 'historial' && (
            <Historial
              onAbrirCaso={(destino) => {
                const foco = destino?.casoId ? destino : { casoId: destino }
                setFocoCaso(foco.tab ? foco : null)
                setCasoInicialId(foco.casoId)
                setTabCasoInicial(foco.tab || null)
                setActivePage('casos')
              }}
            />
          )}
          {activePage === 'asignar' && <AdminCasos />}
          {activePage === 'abogados' && (
            <AdminAbogados
              esSuperadmin={esSuperadmin}
              esAsistente={esAsistente}
              userProfile={userProfile}
            />
          )}
          {activePage === 'clientes' && <Clientes session={session} userProfile={userProfile} />}
          {activePage === 'juzgados' && <Juzgados userProfile={userProfile} />}
          {activePage === 'documentos' && <Documentos userProfile={userProfile} />}
          {activePage === 'audiencias' && <Audiencias userProfile={userProfile} />}
          {activePage === 'honorarios' && (
            <Honorarios
              onAbrirCaso={(id) => {
                setFocoCaso(null)
                setCasoInicialId(id)
                setTabCasoInicial('honorarios')
                setActivePage('casos')
              }}
            />
          )}
          {activePage === 'sistema' && esSuperadmin && <AdminSistema />}
        </div>
      </div>
    </div>
  )
}

function AdminDashboard() {
  const [stats, setStats] = useState({ casos: 0, clientes: 0, abogados: 0, ganados: 0 })
  const [casosRecientes, setCasosRecientes] = useState([])

  useEffect(() => {
    fetchStats()
    fetchCasosRecientes()
  }, [])

  const fetchStats = async () => {
    const [{ count: casos }, { count: clientes }, { count: abogados }, { count: ganados }] = await Promise.all([
      supabase.from('cases').select('*', { count: 'exact', head: true }),
      supabase.from('clients').select('*', { count: 'exact', head: true }),
      supabase.from('users').select('*', { count: 'exact', head: true }).in('rol', STAFF_ROLES),
      supabase.from('cases').select('*', { count: 'exact', head: true }).eq('status', 'ganado'),
    ])
    setStats({ casos, clientes, abogados, ganados })
  }

  const fetchCasosRecientes = async () => {
    const { data } = await supabase
      .from('cases')
      .select('*, clients(nombre, apellido), users!abogado_id(nombre, apellido)')
      .order('creado_en', { ascending: false })
      .limit(8)
    setCasosRecientes(data || [])
  }

  const statsData = [
    { label: 'Total Casos', value: stats.casos, icon: Briefcase, color: '#0984e3' },
    { label: 'Clientes', value: stats.clientes, icon: Users, color: '#c9a84c' },
    { label: 'Equipo', value: stats.abogados, icon: UserCheck, color: '#6c5ce7' },
    { label: 'Casos Ganados', value: stats.ganados, icon: CheckCircle, color: '#00b894' },
  ]

  return (
    <>
      <div style={styles.statsGrid}>
        {statsData.map((stat, i) => {
          const Icon = stat.icon
          return (
            <div key={i} style={styles.statCard}>
              <div>
                <p style={styles.statLabel}>{stat.label}</p>
                <h2 style={styles.statValue}>{stat.value ?? 0}</h2>
              </div>
              <div style={{ ...styles.statIcon, backgroundColor: stat.color + '18' }}>
                <Icon size={24} color={stat.color} />
              </div>
            </div>
          )
        })}
      </div>

      <div style={styles.card}>
        <h3 style={styles.cardTitle}>Casos recientes</h3>
        <div style={styles.tabla}>
          <div style={styles.tablaHeader}>
            <span>Caso</span>
            <span>Cliente</span>
            <span>Abogado</span>
            <span>Estado</span>
          </div>
          {casosRecientes.length === 0 ? (
            <div style={styles.emptyRow}>No hay casos aún</div>
          ) : (
            casosRecientes.map(caso => (
              <div key={caso.id} style={styles.tablaFila}>
                <span style={{ fontSize: '14px', fontWeight: '600', color: '#1a1a2e' }}>{caso.titulo}</span>
                <span style={{ fontSize: '13px', color: '#636e72' }}>
                  {caso.clients ? `${caso.clients.nombre} ${caso.clients.apellido || ''}` : '—'}
                </span>
                <span style={{ fontSize: '13px', color: '#636e72' }}>
                  {caso.users ? `${caso.users.nombre} ${caso.users.apellido || ''}` : 'Sin asignar'}
                </span>
                <span style={{ ...styles.badge, backgroundColor: (statusColor[caso.status] || '#636e72') + '20', color: statusColor[caso.status] || '#636e72' }}>
                  {caso.status?.replace('_', ' ')}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </>
  )
}

function AdminCasos() {
  const [casos, setCasos] = useState([])
  const [abogados, setAbogados] = useState([])
  const [busqueda, setBusqueda] = useState('')
  const [filtroStatus, setFiltroStatus] = useState('')
  const [guardandoId, setGuardandoId] = useState(null)

  useEffect(() => {
    fetchCasos()
    fetchAbogados()
  }, [])

  const fetchCasos = async () => {
    const { data } = await supabase
      .from('cases')
      .select('*, clients(nombre, apellido, documento, telefono), users!abogado_id(nombre, apellido)')
      .order('creado_en', { ascending: false })
    setCasos(data || [])
  }

  const fetchAbogados = async () => {
    const { data } = await supabase
      .from('users')
      .select('id, nombre, apellido, rol, activo')
      .in('rol', ROLES_ASIGNABLES_CASO)
      .eq('activo', true)
      .order('nombre')
    setAbogados(data || [])
  }

  const asignarAbogado = async (casoId, abogadoId) => {
    setGuardandoId(casoId)
    const { error } = await supabase
      .from('cases')
      .update({ abogado_id: abogadoId || null })
      .eq('id', casoId)
    setGuardandoId(null)
    if (error) {
      alert('No se pudo asignar: ' + error.message)
      return
    }
    fetchCasos()
  }

  const casosFiltrados = casos.filter(c => {
    const busLower = busqueda.toLowerCase()
    const matchBusqueda =
      c.titulo?.toLowerCase().includes(busLower) ||
      c.numero_radicado?.toLowerCase().includes(busLower) ||
      c.clients?.nombre?.toLowerCase().includes(busLower) ||
      c.clients?.apellido?.toLowerCase().includes(busLower) ||
      c.clients?.documento?.toLowerCase().includes(busLower) ||
      c.clients?.telefono?.toLowerCase().includes(busLower) ||
      c.users?.nombre?.toLowerCase().includes(busLower) ||
      c.users?.apellido?.toLowerCase().includes(busLower)
    const matchStatus = filtroStatus ? c.status === filtroStatus : true
    return matchBusqueda && matchStatus
  })

  return (
    <div style={styles.card}>
      <div style={{ display: 'flex', gap: '12px', marginBottom: '20px', flexWrap: 'wrap' }}>
        <input
          style={{ ...styles.input, flex: 1, minWidth: '220px' }}
          placeholder="Buscar por caso, radicado, cédula, cliente o abogado..."
          value={busqueda}
          onChange={e => setBusqueda(e.target.value)}
        />
        <select style={{ ...styles.input, maxWidth: '200px' }} value={filtroStatus} onChange={e => setFiltroStatus(e.target.value)}>
          <option value="">Todos los estados</option>
          <option value="activo">Activo</option>
          <option value="en_proceso">En proceso</option>
          <option value="audiencia">Audiencia</option>
          <option value="ganado">Ganado</option>
          <option value="perdido">Perdido</option>
          <option value="cerrado">Cerrado</option>
        </select>
      </div>

      <p style={{ fontSize: '13px', color: '#b2bec3', marginBottom: '12px' }}>
        {casosFiltrados.length} resultado{casosFiltrados.length !== 1 ? 's' : ''}
      </p>

      <div style={styles.tabla}>
        <div style={{ ...styles.tablaHeader, gridTemplateColumns: '2fr 1.4fr 1fr 1.6fr 110px' }}>
          <span>Caso</span>
          <span>Cliente</span>
          <span>Documento</span>
          <span>Asignar abogado</span>
          <span>Estado</span>
        </div>
        {casosFiltrados.length === 0 ? (
          <div style={styles.emptyRow}>No se encontraron casos</div>
        ) : (
          casosFiltrados.map(caso => (
            <div key={caso.id} style={{ ...styles.tablaFila, gridTemplateColumns: '2fr 1.4fr 1fr 1.6fr 110px' }}>
              <div>
                <p style={{ fontSize: '14px', fontWeight: '600', color: '#1a1a2e', margin: 0 }}>{caso.titulo}</p>
                {caso.numero_radicado && <p style={{ fontSize: '12px', color: '#b2bec3', margin: '4px 0 0' }}>{caso.numero_radicado}</p>}
              </div>
              <div>
                <p style={{ fontSize: '13px', color: '#636e72', margin: 0 }}>
                  {caso.clients ? `${caso.clients.nombre} ${caso.clients.apellido || ''}` : '—'}
                </p>
                {caso.clients?.telefono && <p style={{ fontSize: '12px', color: '#b2bec3', margin: '4px 0 0' }}>{caso.clients.telefono}</p>}
              </div>
              <span style={{ fontSize: '13px', color: '#636e72' }}>{caso.clients?.documento || '—'}</span>
              <select
                style={{ ...styles.input, margin: 0, fontSize: '13px', padding: '8px 10px' }}
                value={caso.abogado_id || ''}
                disabled={guardandoId === caso.id}
                onChange={e => asignarAbogado(caso.id, e.target.value)}
              >
                <option value="">Sin asignar</option>
                {abogados.map(a => (
                  <option key={a.id} value={a.id}>
                    {a.nombre} {a.apellido || ''} ({etiquetaRolAsignacion(a.rol)})
                  </option>
                ))}
              </select>
              <span style={{ ...styles.badge, backgroundColor: (statusColor[caso.status] || '#636e72') + '20', color: statusColor[caso.status] || '#636e72' }}>
                {caso.status?.replace('_', ' ')}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  )
}

function AdminAbogados({ esSuperadmin, esAsistente = false, userProfile }) {
  const [abogados, setAbogados] = useState([])
  const [modalOpen, setModalOpen] = useState(false)
  const [nuevo, setNuevo] = useState({ nombre: '', apellido: '', email: '', telefono: '', rol: 'abogado' })
  const [contratoFile, setContratoFile] = useState(null)
  const [creando, setCreando] = useState(false)
  const [subiendoId, setSubiendoId] = useState(null)
  const [vistaContrato, setVistaContrato] = useState(null)
  const [togglingId, setTogglingId] = useState(null)
  const [borrandoId, setBorrandoId] = useState(null)
  const [informeAbogado, setInformeAbogado] = useState(null)

  useEffect(() => { fetchAbogados() }, [])

  const fetchAbogados = async () => {
    const { data } = await supabase
      .from('users')
      .select('*')
      .in('rol', [...STAFF_ROLES, 'admin'])
      .order('nombre')
    setAbogados(data || [])
  }

  const puedeToggleAcceso = (a) => {
    if (['admin', 'superadmin'].includes(a.rol)) return false
    if (a.id === userProfile?.id) return false
    return ['abogado', 'socio', 'asistente', 'contador'].includes(a.rol)
  }

  const toggleActivo = async (abogado) => {
    if (!puedeToggleAcceso(abogado)) return
    const nuevoEstado = !(abogado.activo !== false)
    setTogglingId(abogado.id)
    const { error } = await supabase
      .from('users')
      .update({ activo: nuevoEstado })
      .eq('id', abogado.id)
    setTogglingId(null)
    if (error) {
      alert('No se pudo cambiar el acceso: ' + error.message)
      return
    }
    setAbogados(prev => prev.map(a => a.id === abogado.id ? { ...a, activo: nuevoEstado } : a))
  }

  const eliminarAbogado = async (abogado) => {
    if (!esSuperadmin) return
    if (abogado.rol === 'superadmin') {
      alert('No se puede eliminar un superadmin.')
      return
    }
    if (abogado.id === userProfile?.id) {
      alert('No puedes eliminarte a ti mismo.')
      return
    }
    const nombre = `${abogado.nombre || ''} ${abogado.apellido || ''}`.trim()
    if (!window.confirm(`¿Eliminar permanentemente a ${nombre} (${abogado.email})?\n\nEsta acción no se puede deshacer. Sus casos quedarán sin abogado asignado.`)) {
      return
    }
    setBorrandoId(abogado.id)
    // Liberar casos antes de borrar
    await supabase.from('cases').update({ abogado_id: null }).eq('abogado_id', abogado.id)
    const rutas = ARCHIVOS_EQUIPO.map(spec => abogado[spec.urlKey]).filter(Boolean)
    if (rutas.length) {
      await supabase.storage.from('contratos').remove(rutas)
    }
    const { error } = await supabase.from('users').delete().eq('id', abogado.id)
    setBorrandoId(null)
    if (error) {
      alert('No se pudo eliminar: ' + error.message)
      return
    }
    fetchAbogados()
  }

  const esPdfNombre = (nombre = '') => /\.pdf$/i.test(nombre)
  const esImagenNombre = (nombre = '') => /\.(jpe?g|png|gif|webp)$/i.test(nombre)

  const abrirArchivoEquipo = async (abogado, spec) => {
    const ruta = abogado?.[spec.urlKey]
    if (!ruta) return null
    const { data, error } = await supabase.storage.from('contratos').download(ruta)
    if (error || !data) {
      alert('No se pudo abrir el archivo: ' + (error?.message || 'archivo no encontrado'))
      return null
    }
    return URL.createObjectURL(data)
  }

  const subirArchivoEquipo = async (userId, file, spec, anteriorUrl) => {
    if (!userId || !file) return null
    const safeName = file.name.replace(/[^\w.\-áéíóúñÁÉÍÓÚÑ ]+/g, '_')
    const path = `${userId}/${spec.clave}/${Date.now()}_${safeName}`
    const { error: uploadError } = await supabase.storage.from('contratos').upload(path, file)
    if (uploadError) throw uploadError
    const { error: updateError } = await supabase
      .from('users')
      .update({ [spec.urlKey]: path, [spec.nombreKey]: file.name })
      .eq('id', userId)
    if (updateError) {
      await supabase.storage.from('contratos').remove([path])
      throw updateError
    }
    if (anteriorUrl && anteriorUrl !== path) {
      await supabase.storage.from('contratos').remove([anteriorUrl])
    }
    return path
  }

  const verArchivoEquipo = async (abogado, spec) => {
    if (vistaContrato?.url) URL.revokeObjectURL(vistaContrato.url)
    const ruta = abogado?.[spec.urlKey]
    if (!ruta) return
    const { data, error } = await supabase.storage.from('contratos').download(ruta)
    if (error || !data) {
      alert('No se pudo abrir el archivo: ' + (error?.message || 'archivo no encontrado'))
      return
    }
    const nombre = abogado[spec.nombreKey] || spec.titulo
    const tipo = data.type || ''
    let html = null
    if (esDocx(nombre, tipo)) {
      try {
        html = await htmlDeDocx(data)
      } catch {
        html = ''
      }
    }
    setVistaContrato({
      url: URL.createObjectURL(data),
      nombre,
      abogado: `${abogado.nombre || ''} ${abogado.apellido || ''}`.trim(),
      html,
      tipo,
    })
  }

  const cerrarVistaContrato = () => {
    if (vistaContrato?.url) URL.revokeObjectURL(vistaContrato.url)
    setVistaContrato(null)
  }

  const descargarArchivoEquipo = async (abogado, spec) => {
    const url = await abrirArchivoEquipo(abogado, spec)
    if (!url) return
    const a = document.createElement('a')
    a.href = url
    a.download = abogado[spec.nombreKey] || spec.titulo
    a.click()
    URL.revokeObjectURL(url)
  }

  const reemplazarArchivoEquipo = async (abogado, file, spec) => {
    if (!file) return
    const marca = `${abogado.id}:${spec.clave}`
    setSubiendoId(marca)
    try {
      await subirArchivoEquipo(abogado.id, file, spec, abogado[spec.urlKey])
      fetchAbogados()
    } catch (e) {
      alert(`No se pudo subir ${spec.titulo.toLowerCase()}: ` + e.message)
    } finally {
      setSubiendoId(null)
    }
  }

  const crearAbogado = async () => {
    if (!nuevo.nombre || !nuevo.email) return
    if (nuevo.rol === 'admin' && !esSuperadmin) {
      alert('Solo el superadmin puede crear administradores.')
      return
    }
    setCreando(true)
    try {
      const response = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/create-user`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
          },
          body: JSON.stringify(nuevo),
        }
      )
      const data = await response.json()
      if (!response.ok || data.error) {
        const msg = data.error || 'Error desconocido'
        if (msg.includes('already')) alert('Ya existe un usuario con ese correo electrónico.')
        else if (msg.includes('invalid')) alert('El correo electrónico no es válido.')
        else alert('Error: ' + msg)
        return
      }

      if (contratoFile && data.profile_id) {
        try {
          await subirArchivoEquipo(data.profile_id, contratoFile, ARCHIVOS_EQUIPO[0], null)
        } catch (e) {
          alert('Usuario creado, pero falló el contrato: ' + e.message)
        }
      }

      alert(
        data.email_sent
          ? `Usuario creado y correo de bienvenida enviado a ${nuevo.email}.\nContraseña inicial: Temporal123!`
          : `Usuario creado. Contraseña inicial: Temporal123!\nEl correo no se envió${data.email_error ? `: ${data.email_error}` : ''}.`
      )
      setModalOpen(false)
      setNuevo({ nombre: '', apellido: '', email: '', telefono: '', rol: 'abogado' })
      setContratoFile(null)
      fetchAbogados()
    } catch (e) {
      alert('Error de conexión: ' + e.message)
    } finally {
      setCreando(false)
    }
  }

  const cerrarModal = () => {
    setModalOpen(false)
    setContratoFile(null)
  }

  const gruposEquipo = [
    {
      id: 'abogados',
      titulo: 'Abogados',
      color: '#0984e3',
      roles: ['abogado', 'socio'],
    },
    {
      id: 'contadores',
      titulo: 'Contadores',
      color: '#2d6a4f',
      roles: ['contador'],
    },
    {
      id: 'asistentes',
      titulo: 'Asistentes',
      color: '#c9a84c',
      roles: ['asistente'],
    },
    {
      id: 'admins',
      titulo: 'Administración',
      color: '#d63031',
      roles: ['admin'],
    },
  ]

  const renderMiembro = (a) => {
    const estaActivo = a.activo !== false
    const esAdminDespacho = a.rol === 'admin'
    const rolEtiqueta = esAdminDespacho ? etiquetaRolAsignacion(a.rol) : a.rol
    const archivos = ARCHIVOS_EQUIPO.filter(spec => !(spec.ocultarEnAdmin && esAdminDespacho))
    return (
      <div key={a.id} style={{ ...styles.userRow, opacity: estaActivo ? 1 : 0.72 }}>
        <div style={styles.miembroCabeza}>
          <div style={styles.userAvatar}>{a.nombre?.[0]}{a.apellido?.[0]}</div>
          <div style={styles.miembroInfo}>
            <div style={styles.miembroInfoTop}>
              <p style={styles.miembroNombre}>{a.nombre} {a.apellido}</p>
              <span style={{ ...styles.badge, backgroundColor: (rolColor[a.rol] || '#636e72') + '20', color: rolColor[a.rol] || '#636e72' }}>
                {rolEtiqueta}
              </span>
            </div>
            <p style={styles.miembroEmail}>{a.email}</p>
            {esAdminDespacho && (
              <p style={styles.userContratoOk}>Administración del despacho · puede asignarse casos</p>
            )}
            {!estaActivo && (
              <p style={styles.userInactivo}>Acceso desactivado</p>
            )}
          </div>
          <div style={styles.userActions}>
            {['abogado', 'socio', 'contador', 'admin'].includes(a.rol) && (
              <button
                style={styles.btnInforme}
                title="Generar informe de gestión"
                onClick={() => setInformeAbogado(a)}
              >
                <ClipboardList size={14} /> Informe
              </button>
            )}
            {esSuperadmin && a.rol !== 'superadmin' && a.id !== userProfile?.id && (
              <button
                style={styles.btnBorrarUser}
                title="Eliminar usuario"
                disabled={borrandoId === a.id}
                onClick={() => eliminarAbogado(a)}
              >
                <Trash2 size={14} />
              </button>
            )}
            {puedeToggleAcceso(a) && (
              <div style={styles.accesoInline} title={estaActivo ? 'Desactivar acceso' : 'Activar acceso'}>
                <span style={{ ...styles.accesoEstado, color: estaActivo ? '#00b894' : '#b2bec3' }}>
                  {estaActivo ? 'Activo' : 'Inactivo'}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={estaActivo}
                  aria-label={estaActivo ? 'Activo' : 'Inactivo'}
                  disabled={togglingId === a.id}
                  onClick={() => toggleActivo(a)}
                  style={{
                    ...styles.toggleTrack,
                    backgroundColor: estaActivo ? '#00b894' : '#dfe6e9',
                    opacity: togglingId === a.id ? 0.6 : 1,
                  }}
                >
                  <span style={{
                    ...styles.toggleThumb,
                    transform: estaActivo ? 'translateX(18px)' : 'translateX(2px)',
                  }} />
                </button>
              </div>
            )}
          </div>
        </div>

        <div style={styles.docLista}>
          {archivos.map(spec => {
            const tiene = !!a[spec.urlKey]
            const marca = `${a.id}:${spec.clave}`
            const ocupado = subiendoId === marca
            return (
              <div key={spec.clave} style={styles.docFila}>
                <div style={styles.docTexto}>
                  <p style={styles.docTitulo}>{spec.titulo}</p>
                  <p style={{ ...styles.docNombre, color: tiene ? '#2d6a4f' : '#8a94a6' }}>
                    {tiene ? (a[spec.nombreKey] || 'Archivo cargado') : 'Sin archivo'}
                  </p>
                </div>
                <div style={styles.docAcciones}>
                  {tiene && (
                    <>
                      <button style={styles.btnDoc} onClick={() => verArchivoEquipo(a, spec)} title="Ver">
                        <Eye size={14} /> Ver
                      </button>
                      <button style={styles.btnDoc} onClick={() => descargarArchivoEquipo(a, spec)} title="Descargar">
                        <Download size={14} /> Descargar
                      </button>
                    </>
                  )}
                  <label style={{ ...styles.btnDoc, ...styles.btnDocPrimary, opacity: ocupado ? 0.65 : 1, cursor: ocupado ? 'wait' : 'pointer' }}>
                    <FileText size={14} /> {ocupado ? 'Cargando...' : tiene ? 'Reemplazar' : 'Subir'}
                    <input
                      type="file"
                      accept=".pdf,.doc,.docx,image/jpeg,image/png"
                      style={{ display: 'none' }}
                      disabled={ocupado}
                      onChange={e => {
                        const file = e.target.files?.[0]
                        e.target.value = ''
                        if (file) reemplazarArchivoEquipo(a, file, spec)
                      }}
                    />
                  </label>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  return (
    <div style={styles.card}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
        <h3 style={{ ...styles.cardTitle, marginBottom: 0 }}>Equipo</h3>
        <button style={styles.btnNuevo} onClick={() => setModalOpen(true)}>
          <Plus size={16} /> Nuevo
        </button>
      </div>

      {gruposEquipo.map(grupo => {
        const miembros = abogados
          .filter(a => grupo.roles.includes(a.rol))
          .sort((a, b) => `${a.nombre} ${a.apellido || ''}`.localeCompare(`${b.nombre} ${b.apellido || ''}`, 'es'))
        if (miembros.length === 0) return null
        return (
          <div key={grupo.id} style={styles.equipoGrupo}>
            <div style={styles.equipoGrupoHeader}>
              <span style={{ ...styles.equipoGrupoTitulo, color: grupo.color }}>{grupo.titulo}</span>
              <span style={styles.equipoGrupoCount}>{miembros.length}</span>
            </div>
            {miembros.map(renderMiembro)}
          </div>
        )
      })}

      {abogados.length === 0 && (
        <p style={{ color: '#b2bec3', fontSize: '14px', textAlign: 'center', padding: '24px 0' }}>
          Aún no hay miembros en el equipo
        </p>
      )}

      {informeAbogado && (
        <InformeAbogado
          abogado={informeAbogado}
          generadoPor={userProfile}
          onClose={() => setInformeAbogado(null)}
        />
      )}

      {vistaContrato && (
        <div style={styles.overlay} onClick={cerrarVistaContrato}>
          <div style={{ ...styles.modal, maxWidth: '900px', width: '95%', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }} onClick={e => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <div>
                <h3 style={{ margin: 0 }}>{vistaContrato.nombre}</h3>
                {vistaContrato.abogado && (
                  <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#636e72' }}>{vistaContrato.abogado}</p>
                )}
              </div>
              <button style={styles.closeBtn} onClick={cerrarVistaContrato}><X size={20} /></button>
            </div>
            {esImagenNombre(vistaContrato.nombre) ? (
              <img src={vistaContrato.url} alt={vistaContrato.nombre} style={{ width: '100%', maxHeight: '70vh', objectFit: 'contain', background: '#f8f9fa', borderRadius: '8px' }} />
            ) : esPdfNombre(vistaContrato.nombre) && !esDocx(vistaContrato.nombre, vistaContrato.tipo) ? (
              <iframe src={vistaContrato.url} title={vistaContrato.nombre} style={{ width: '100%', height: '70vh', border: 'none', borderRadius: '8px', background: '#f8f9fa' }} />
            ) : vistaContrato.html ? (
              <div className="vista-word" style={{ overflow: 'auto', maxHeight: '70vh', padding: '8px 18px 18px', background: '#fff', border: '1px solid #eef0f3', borderRadius: '8px' }} dangerouslySetInnerHTML={{ __html: vistaContrato.html }} />
            ) : (
              <div style={{ padding: '40px 20px', textAlign: 'center' }}>
                <p style={{ color: '#636e72', marginBottom: '12px' }}>
                  {esDocAntiguo(vistaContrato.nombre, vistaContrato.tipo)
                    ? 'Este Word es .doc, el formato antiguo. El portal muestra los .docx. Descárgalo para abrirlo.'
                    : 'Vista previa no disponible para este archivo. Puedes descargarlo.'}
                </p>
                <a href={vistaContrato.url} download={vistaContrato.nombre} style={{ ...styles.btnAcceso, display: 'inline-flex', textDecoration: 'none' }}>
                  <Download size={14} /> Descargar
                </a>
              </div>
            )}
          </div>
        </div>
      )}

      {modalOpen && (
        <div style={styles.overlay}>
          <div style={styles.modal}>
            <div style={styles.modalHeader}>
              <h3 style={{ margin: 0 }}>Nuevo usuario del equipo</h3>
              <button style={styles.closeBtn} onClick={cerrarModal}><X size={20} /></button>
            </div>
            <div style={styles.form}>
              <div style={{ display: 'flex', gap: '12px' }}>
                <input style={styles.input} placeholder="Nombre *" value={nuevo.nombre} onChange={e => setNuevo({ ...nuevo, nombre: e.target.value })} />
                <input style={styles.input} placeholder="Apellido" value={nuevo.apellido} onChange={e => setNuevo({ ...nuevo, apellido: e.target.value })} />
              </div>
              <input style={styles.input} placeholder="Email *" type="email" value={nuevo.email} onChange={e => setNuevo({ ...nuevo, email: e.target.value })} />
              <input style={styles.input} placeholder="Teléfono" value={nuevo.telefono} onChange={e => setNuevo({ ...nuevo, telefono: e.target.value })} />
              <select style={styles.input} value={nuevo.rol} onChange={e => setNuevo({ ...nuevo, rol: e.target.value })}>
                <option value="abogado">Abogado</option>
                <option value="socio">Socio</option>
                <option value="asistente">Asistente</option>
                <option value="contador">Contador</option>
                {esSuperadmin && <option value="admin">Admin (despacho)</option>}
              </select>

              {['abogado', 'socio', 'contador'].includes(nuevo.rol) && (
                <div style={{
                  border: '1px dashed #dfe6e9',
                  borderRadius: '10px',
                  padding: '14px',
                  background: '#f8f9fa',
                }}>
                  <p style={{ margin: '0 0 8px', fontSize: '13px', fontWeight: 600, color: '#1a1a2e' }}>
                    Contrato con SAR Abogados
                  </p>
                  <p style={{ margin: '0 0 10px', fontSize: '12px', color: '#636e72' }}>
                    PDF, Word o imagen (máx. 10 MB). Opcional al crear; puedes subirlo después.
                  </p>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,image/jpeg,image/png"
                    onChange={e => setContratoFile(e.target.files?.[0] || null)}
                  />
                  {contratoFile && (
                    <p style={{ margin: '8px 0 0', fontSize: '12px', color: '#00b894' }}>
                      Archivo: {contratoFile.name}
                    </p>
                  )}
                </div>
              )}

              <p style={{ fontSize: '12px', color: '#b2bec3', margin: 0 }}>
                Contraseña inicial: <strong>Temporal123!</strong>
              </p>
              <button style={{ ...styles.btnGuardar, opacity: creando ? 0.7 : 1 }} onClick={crearAbogado} disabled={creando}>
                {creando ? 'Creando...' : 'Crear'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function AdminClientes() {
  const [clientes, setClientes] = useState([])
  const [clientesConAcceso, setClientesConAcceso] = useState(new Set())
  const [creandoId, setCreandoId] = useState(null)
  const [busqueda, setBusqueda] = useState('')

  useEffect(() => {
    fetchClientes()
    fetchClientesConAcceso()
  }, [])

  const fetchClientes = async () => {
    const { data } = await supabase.from('clients').select('*').order('nombre')
    setClientes(data || [])
  }

  const fetchClientesConAcceso = async () => {
    const { data } = await supabase
      .from('users')
      .select('client_id')
      .eq('rol', 'cliente')
      .not('client_id', 'is', null)
    const ids = new Set((data || []).map(u => u.client_id))
    setClientesConAcceso(ids)
  }

  const crearAccesoCliente = async (cliente) => {
    if (!cliente.correo) { alert('El cliente no tiene correo registrado.'); return }
    if (!window.confirm(`¿Crear acceso para ${cliente.nombre} ${cliente.apellido || ''}?`)) return
    setCreandoId(cliente.id)
    try {
      const response = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/create-user`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}` },
          body: JSON.stringify({
            nombre: cliente.nombre,
            apellido: cliente.apellido || '',
            email: cliente.correo,
            telefono: cliente.telefono || '',
            rol: 'cliente',
            client_id: cliente.id,
          }),
        }
      )
      const data = await response.json()
      if (!response.ok || data.error) {
        alert(data.error?.includes('already') ? 'Este cliente ya tiene acceso.' : 'Error: ' + data.error)
        return
      }
      alert(
        `Acceso creado.\n\nCorreo: ${cliente.correo}\nContraseña: Temporal123!\n\nEl correo de bienvenida se envía desde Clientes → Bienvenida.`
      )
      setClientesConAcceso(prev => new Set([...prev, cliente.id]))
    } catch (e) {
      alert('Error: ' + e.message)
    } finally {
      setCreandoId(null)
    }
  }

  const q = busqueda.trim().toLowerCase()
  const clientesFiltrados = clientes.filter(c => {
    if (!q) return true
    return (
      `${c.nombre} ${c.apellido || ''}`.toLowerCase().includes(q) ||
      c.correo?.toLowerCase().includes(q) ||
      c.documento?.toLowerCase().includes(q) ||
      c.telefono?.toLowerCase().includes(q)
    )
  })

  return (
    <div style={styles.card}>
      <input
        style={{ ...styles.input, marginBottom: '20px' }}
        placeholder="Buscar por nombre, cédula/NIT o correo..."
        value={busqueda}
        onChange={e => setBusqueda(e.target.value)}
      />
      {clientesFiltrados.map(c => {
        const tieneAcceso = clientesConAcceso.has(c.id)
        const creando = creandoId === c.id
        return (
          <div key={c.id} style={styles.userRow}>
            <div style={styles.userAvatar}>{c.nombre?.[0]}{c.apellido?.[0]}</div>
            <div style={{ flex: 1 }}>
              <p style={{ fontSize: '15px', fontWeight: '600', color: '#1a1a2e', margin: 0 }}>{c.nombre} {c.apellido}</p>
              <p style={{ fontSize: '13px', color: '#b2bec3', margin: '4px 0 0' }}>
                {c.documento ? `Doc: ${c.documento} · ` : ''}{c.correo || 'Sin correo'}{c.telefono ? ` · ${c.telefono}` : ''}
              </p>
            </div>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <span style={{ ...styles.badge, backgroundColor: '#f0f2f5', color: '#636e72' }}>{c.tipo_persona || '—'}</span>
              {tieneAcceso ? (
                <span style={{ ...styles.badge, backgroundColor: '#00b89418', color: '#00b894', fontSize: '12px', padding: '4px 10px' }}>
                  ✓ Con acceso
                </span>
              ) : (
                <button
                  style={{ ...styles.btnAcceso, opacity: creando ? 0.6 : 1 }}
                  disabled={creando}
                  onClick={() => crearAccesoCliente(c)}
                >
                  {creando ? 'Creando...' : 'Crear acceso'}
                </button>
              )}
            </div>
          </div>
        )
      })}
      {clientesFiltrados.length === 0 && <div style={styles.emptyRow}>No hay clientes</div>}
    </div>
  )
}

function AdminSistema() {
  const [usuarios, setUsuarios] = useState([])
  const [casosSinAbogado, setCasosSinAbogado] = useState(0)
  const [clientesPortalSinLink, setClientesPortalSinLink] = useState(0)
  const [guardandoId, setGuardandoId] = useState(null)

  useEffect(() => {
    fetchUsuarios()
    fetchAlertas()
  }, [])

  const fetchUsuarios = async () => {
    const { data } = await supabase.from('users').select('*').order('nombre')
    setUsuarios(data || [])
  }

  const fetchAlertas = async () => {
    const [{ count: sinAbogado }, { data: clientesPortal }] = await Promise.all([
      supabase.from('cases').select('*', { count: 'exact', head: true }).is('abogado_id', null),
      supabase.from('users').select('id, client_id').eq('rol', 'cliente'),
    ])
    setCasosSinAbogado(sinAbogado || 0)
    setClientesPortalSinLink((clientesPortal || []).filter(u => !u.client_id).length)
  }

  const cambiarRol = async (userId, nuevoRol) => {
    setGuardandoId(userId)
    const { error } = await supabase.from('users').update({ rol: nuevoRol }).eq('id', userId)
    setGuardandoId(null)
    if (error) {
      alert('No se pudo cambiar el rol: ' + error.message)
      return
    }
    fetchUsuarios()
  }

  return (
    <div>
      <div style={styles.alertasGrid}>
        <div style={styles.alertaCard}>
          <AlertCircle size={20} color="#e17055" />
          <div>
            <p style={styles.alertaValor}>{casosSinAbogado}</p>
            <p style={styles.alertaLabel}>Casos sin abogado asignado</p>
          </div>
        </div>
        <div style={styles.alertaCard}>
          <AlertCircle size={20} color="#c9a84c" />
          <div>
            <p style={styles.alertaValor}>{clientesPortalSinLink}</p>
            <p style={styles.alertaLabel}>Usuarios cliente sin client_id</p>
          </div>
        </div>
      </div>

      <div style={styles.card}>
        <h3 style={styles.cardTitle}>Usuarios del sistema</h3>
        <div style={styles.tabla}>
          <div style={{ ...styles.tablaHeader, gridTemplateColumns: '1.5fr 2fr 1.4fr' }}>
            <span>Nombre</span>
            <span>Email</span>
            <span>Rol</span>
          </div>
          {usuarios.map(u => (
            <div key={u.id} style={{ ...styles.tablaFila, gridTemplateColumns: '1.5fr 2fr 1.4fr' }}>
              <span style={{ fontSize: '14px', fontWeight: '600', color: '#1a1a2e' }}>
                {u.nombre} {u.apellido || ''}
              </span>
              <span style={{ fontSize: '13px', color: '#636e72' }}>{u.email}</span>
              <select
                style={{ ...styles.input, margin: 0, fontSize: '13px', padding: '8px 10px' }}
                value={u.rol || ''}
                disabled={guardandoId === u.id}
                onChange={e => cambiarRol(u.id, e.target.value)}
              >
                {ALL_ROLES.map(r => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

const styles = {
  container: { display: 'flex', minHeight: '100vh', backgroundColor: '#f5f6fa' },
  sidebar: {
    backgroundColor: '#1a1a2e',
    display: 'flex',
    flexDirection: 'column',
    transition: 'width 0.3s ease',
    position: 'fixed',
    height: '100vh',
    zIndex: 100,
    overflow: 'hidden',
  },
  sidebarHeader: {
    display: 'flex',
    alignItems: 'center',
    borderBottom: '1px solid rgba(255,255,255,0.08)',
    minHeight: '88px',
  },
  logoWrap: { display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 },
  logoText: { display: 'flex', flexDirection: 'column', justifyContent: 'center', lineHeight: 1.1 },
  logoSub: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: '11px',
    fontWeight: '600',
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    lineHeight: 1.2,
    maxWidth: '140px',
  },
  menuBtn: {
    background: 'rgba(255,255,255,0.06)',
    border: '1px solid rgba(255,255,255,0.08)',
    borderRadius: '8px',
    cursor: 'pointer',
    color: '#a0aec0',
    padding: '8px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  nav: { flex: 1, padding: '16px 8px', display: 'flex', flexDirection: 'column', gap: '4px' },
  navItem: {
    display: 'flex', alignItems: 'center', gap: '12px',
    padding: '12px', borderRadius: '8px', border: 'none',
    cursor: 'pointer', transition: 'all 0.2s', width: '100%',
  },
  navLabel: { fontSize: '14px', fontWeight: '500', whiteSpace: 'nowrap' },
  logoutWrap: { padding: '12px', borderTop: '1px solid rgba(255,255,255,0.08)' },
  logoutBtn: {
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px',
    width: '100%', padding: '12px 14px',
    border: '1px solid rgba(214,48,49,0.35)', borderRadius: '10px',
    background: 'rgba(214,48,49,0.12)', cursor: 'pointer',
  },
  logoutLabel: { fontSize: '14px', fontWeight: '600', color: '#fab1a0', whiteSpace: 'nowrap' },
  main: { flex: 1, transition: 'margin 0.3s ease' },
  topbar: {
    background: 'linear-gradient(180deg, #22223a 0%, #1a1a2e 100%)',
    padding: '22px 32px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    boxShadow: '0 4px 16px rgba(26,26,46,0.25)',
    borderBottom: '1px solid rgba(201,168,76,0.15)',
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
    width: '48px', height: '3px', backgroundColor: '#c9a84c',
    borderRadius: '2px', marginTop: '10px',
  },
  pageTitle: { fontSize: '26px', fontWeight: '700', color: '#ffffff', margin: 0, letterSpacing: '-0.02em' },
  pageSubtitle: { fontSize: '13px', color: 'rgba(255,255,255,0.45)', marginTop: '4px' },
  userInfo: { display: 'flex', alignItems: 'center', gap: '14px', textAlign: 'right' },
  avatar: {
    width: '56px', height: '56px', borderRadius: '50%',
    backgroundColor: 'rgba(201,168,76,0.12)', color: '#c9a84c',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    fontWeight: '700', fontSize: '18px', border: '2px solid #c9a84c',
    boxShadow: '0 4px 12px rgba(0,0,0,0.25)', flexShrink: 0,
  },
  userName: { fontSize: '16px', fontWeight: '700', color: '#ffffff', margin: 0 },
  userEmail: { fontSize: '13px', color: 'rgba(255,255,255,0.55)', margin: '3px 0 0' },
  userRol: {
    fontSize: '11px', fontWeight: '700', color: '#c9a84c',
    textTransform: 'capitalize', margin: '4px 0 0', letterSpacing: '0.04em',
  },
  content: { padding: '32px' },
  statsGrid: { display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '16px', marginBottom: '24px' },
  statCard: {
    backgroundColor: '#ffffff', borderRadius: '14px', padding: '22px 20px',
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
    boxShadow: '0 2px 10px rgba(26,26,46,0.06)', border: '1px solid #eef0f3',
  },
  statLabel: {
    fontSize: '12px', color: '#8b949e', margin: 0, fontWeight: '600',
    letterSpacing: '0.03em', textTransform: 'uppercase',
  },
  statValue: { fontSize: '32px', fontWeight: '700', color: '#1a1a2e', margin: '6px 0 0', letterSpacing: '-0.03em', lineHeight: 1 },
  statIcon: {
    width: '48px', height: '48px', borderRadius: '12px',
    display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  card: {
    backgroundColor: '#fff', borderRadius: '14px', padding: '24px',
    boxShadow: '0 2px 10px rgba(26,26,46,0.06)', border: '1px solid #eef0f3', marginBottom: '20px',
  },
  cardTitle: { fontSize: '16px', fontWeight: '600', color: '#1a1a2e', marginBottom: '16px' },
  tabla: { overflow: 'hidden', borderRadius: '8px', border: '1px solid #f0f2f5' },
  tablaHeader: {
    display: 'grid', gridTemplateColumns: '2fr 1.5fr 1.5fr 120px',
    padding: '12px 16px', backgroundColor: '#f8f9fa', fontSize: '12px',
    fontWeight: '600', color: '#b2bec3', textTransform: 'uppercase',
  },
  tablaFila: {
    display: 'grid', gridTemplateColumns: '2fr 1.5fr 1.5fr 120px',
    padding: '14px 16px', borderTop: '1px solid #f0f2f5', alignItems: 'center', gap: '8px',
  },
  emptyRow: { padding: '40px', textAlign: 'center', color: '#b2bec3' },
  badge: {
    padding: '4px 10px', borderRadius: '20px', fontSize: '12px',
    fontWeight: '600', textTransform: 'capitalize', display: 'inline-block',
  },
  userRow: {
    display: 'flex', flexDirection: 'column', gap: '12px',
    padding: '14px', margin: '10px 0',
    border: '1px solid #e6e9ee', borderRadius: '12px', background: '#fff',
  },
  miembroCabeza: { display: 'flex', alignItems: 'flex-start', gap: '14px', flexWrap: 'wrap' },
  miembroInfo: { flex: 1, minWidth: 0 },
  miembroInfoTop: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '4px' },
  miembroNombre: { fontSize: '15px', fontWeight: '600', color: '#1a1a2e', margin: 0 },
  miembroEmail: { fontSize: '13px', color: '#b2bec3', margin: '0 0 4px' },
  userContratoOk: { fontSize: '12px', color: '#00b894', margin: 0 },
  userContratoNo: { fontSize: '12px', color: '#d63031', margin: 0 },
  userInactivo: { fontSize: '12px', color: '#d63031', margin: '4px 0 0', fontWeight: 600 },
  userActions: {
    display: 'flex', alignItems: 'center', justifyContent: 'flex-end',
    gap: '8px', flexShrink: 0, marginLeft: 'auto', flexWrap: 'wrap',
  },
  docLista: { display: 'flex', flexDirection: 'column', gap: '8px' },
  docFila: {
    display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap',
    padding: '10px 12px', background: '#f7f8fa', borderRadius: '10px',
  },
  docTexto: { minWidth: '180px', flex: '1 1 180px' },
  docTitulo: { margin: 0, fontSize: '12px', fontWeight: 700, color: '#1a1a2e' },
  docNombre: {
    margin: '2px 0 0', fontSize: '12px',
    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
  },
  docAcciones: { display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', marginLeft: 'auto' },
  btnDoc: {
    display: 'inline-flex', alignItems: 'center', gap: '5px',
    background: '#fff', color: '#1a1a2e', border: '1px solid #d5dbe3',
    padding: '6px 10px', borderRadius: '8px', cursor: 'pointer',
    fontSize: '12px', fontWeight: 600, lineHeight: 1,
  },
  btnDocPrimary: { background: '#1a1a2e', color: '#c9a84c', border: '1px solid #1a1a2e' },
  btnInforme: {
    display: 'inline-flex', alignItems: 'center', gap: '5px',
    background: '#fff', color: '#1a1a2e', border: '1px solid #c9a84c',
    padding: '6px 12px', borderRadius: '8px', cursor: 'pointer',
    fontSize: '12px', fontWeight: 700,
  },
  accesoInline: {
    display: 'inline-flex', alignItems: 'center', gap: '8px',
    marginLeft: '4px', paddingLeft: '10px',
    borderLeft: '1px solid #eef0f3',
  },
  accesoEstado: { fontSize: '12px', fontWeight: 700, whiteSpace: 'nowrap' },
  equipoGrupo: {
    marginBottom: '22px',
  },
  equipoGrupoHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    marginBottom: '4px',
    paddingBottom: '8px',
    borderBottom: '1px solid #eef0f3',
  },
  equipoGrupoTitulo: {
    fontSize: '13px',
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
  },
  equipoGrupoCount: {
    fontSize: '12px',
    fontWeight: '700',
    color: '#8b949e',
    background: '#f0f2f5',
    borderRadius: '999px',
    padding: '2px 8px',
  },
  userAvatar: {
    width: '40px', height: '40px', borderRadius: '50%',
    backgroundColor: '#1a1a2e', color: '#c9a84c',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    fontWeight: '700', fontSize: '15px', flexShrink: 0,
  },
  btnNuevo: {
    display: 'flex', alignItems: 'center', gap: '8px',
    backgroundColor: '#1a1a2e', color: '#c9a84c', border: 'none',
    padding: '10px 20px', borderRadius: '8px', cursor: 'pointer', fontWeight: '600',
  },
  btnAcceso: {
    backgroundColor: '#1A474F', color: '#CFB27E', border: 'none',
    padding: '6px 12px', borderRadius: '6px', cursor: 'pointer',
    fontWeight: '600', fontSize: '12px',
    display: 'inline-flex', alignItems: 'center', gap: '4px',
  },
  btnAccesoIcon: {
    backgroundColor: '#f0f2f5', color: '#1a1a2e', border: '1px solid #dfe6e9',
    padding: '6px 8px', borderRadius: '6px', cursor: 'pointer',
    display: 'inline-flex', alignItems: 'center',
  },
  toggleWrap: {
    display: 'inline-flex', alignItems: 'center', gap: '8px',
    cursor: 'pointer', userSelect: 'none',
  },
  toggleLabel: { fontSize: '12px', fontWeight: '700' },
  toggleTrack: {
    width: '40px', height: '22px', borderRadius: '999px', border: 'none',
    padding: 0, cursor: 'pointer', position: 'relative', transition: 'background-color 0.2s',
    flexShrink: 0,
  },
  toggleThumb: {
    position: 'absolute', top: '2px', left: 0,
    width: '18px', height: '18px', borderRadius: '50%',
    backgroundColor: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,0.25)',
    transition: 'transform 0.2s',
  },
  btnBorrarUser: {
    backgroundColor: '#fff0f0', color: '#d63031', border: '1px solid #ffcccc',
    padding: '6px 10px', borderRadius: '6px', cursor: 'pointer',
    display: 'inline-flex', alignItems: 'center',
  },
  overlay: {
    position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 200,
  },
  modal: { backgroundColor: '#fff', borderRadius: '16px', padding: '28px', width: '100%', maxWidth: '480px' },
  modalHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' },
  closeBtn: { background: 'none', border: 'none', cursor: 'pointer' },
  form: { display: 'flex', flexDirection: 'column', gap: '12px' },
  input: {
    padding: '10px 14px', borderRadius: '8px', border: '1px solid #dfe6e9',
    fontSize: '14px', outline: 'none', boxSizing: 'border-box', width: '100%',
  },
  btnGuardar: {
    backgroundColor: '#1a1a2e', color: '#c9a84c', border: 'none',
    padding: '12px', borderRadius: '8px', cursor: 'pointer', fontWeight: '600', fontSize: '15px',
  },
  alertasGrid: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '20px' },
  alertaCard: {
    backgroundColor: '#fff', borderRadius: '14px', padding: '18px 20px',
    display: 'flex', gap: '14px', alignItems: 'center',
    border: '1px solid #eef0f3', boxShadow: '0 2px 10px rgba(26,26,46,0.06)',
  },
  alertaValor: { fontSize: '24px', fontWeight: '700', color: '#1a1a2e', margin: 0 },
  alertaLabel: { fontSize: '13px', color: '#636e72', margin: '2px 0 0' },
}
