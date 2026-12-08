import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase'

const PERIODOS = [
  { id: 7, label: '7 días' },
  { id: 30, label: '30 días' },
  { id: 90, label: '90 días' },
]

const ROLES_EQUIPO = ['abogado', 'socio']
const CASOS_VIVOS = ['activo', 'en_proceso', 'audiencia']
const COLORES_NOMBRE = ['#1a5276', '#6c5ce7', '#9a7209', '#0e7c66', '#c0392b', '#1e4d8c', '#8e44ad', '#d35400']

function colorNombre(id) {
  if (!id) return '#8a94a6'
  let n = 0
  const texto = String(id)
  for (let i = 0; i < texto.length; i += 1) n = (n + texto.charCodeAt(i)) % COLORES_NOMBRE.length
  return COLORES_NOMBRE[n]
}

function nombrePersona(usuario) {
  if (!usuario) return ''
  return [usuario.nombre, usuario.apellido].filter(Boolean).join(' ').trim()
}

function instante(valor) {
  if (!valor) return null
  const texto = String(valor).trim()
  const conZona = /(?:Z|[+-]\d{2}(?::?\d{2})?)$/i.test(texto)
  const iso = conZona ? texto : `${texto.replace(' ', 'T')}Z`
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : d
}

function cuando(valor) {
  const d = instante(valor)
  if (!d) return ''
  return d.toLocaleString('es-CO', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'America/Bogota',
  })
}

function relUno(valor) {
  return Array.isArray(valor) ? valor[0] : valor
}

export default function Historial({ onAbrirCaso }) {
  const [dias, setDias] = useState(30)
  const [personaId, setPersonaId] = useState('todos')
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [equipo, setEquipo] = useState([])
  const [casos, setCasos] = useState([])
  const [movimientos, setMovimientos] = useState([])

  useEffect(() => {
    let vivo = true
    const cargar = async () => {
      setCargando(true)
      setError('')
      const desde = new Date()
      desde.setDate(desde.getDate() - dias)
      const iso = desde.toISOString()

      const [usuariosRes, casosRes, tareasRes, docsRes] = await Promise.all([
        supabase
          .from('users')
          .select('id, nombre, apellido, rol, activo')
          .in('rol', ['abogado', 'socio', 'asistente', 'contador', 'admin', 'superadmin']),
        supabase
          .from('cases')
          .select('id, titulo, abogado_id, status')
          .in('status', CASOS_VIVOS),
        supabase
          .from('tasks')
          .select('id, titulo, creado_en, creado_por, case_id, stage_id, cases(titulo, numero_radicado), case_stages(nombre)')
          .gte('creado_en', iso)
          .order('creado_en', { ascending: false })
          .limit(400),
        supabase
          .from('documents')
          .select('id, nombre, tipo_documento, creado_en, creado_por, case_id, stage_id, task_id, cases(titulo, numero_radicado), case_stages(nombre), tasks(titulo)')
          .gte('creado_en', iso)
          .order('creado_en', { ascending: false })
          .limit(400),
      ])

      if (!vivo) return
      const fallo = usuariosRes.error || casosRes.error || tareasRes.error || docsRes.error
      if (fallo) {
        setError(fallo.message || 'No se pudo leer el historial')
        setCargando(false)
        return
      }

      const personas = new Map((usuariosRes.data || []).map((u) => [u.id, u]))
      const lista = []

      for (const t of tareasRes.data || []) {
        const caso = relUno(t.cases)
        const etapa = relUno(t.case_stages)
        lista.push({
          id: `tarea-${t.id}`,
          cuando: t.creado_en,
          autorId: t.creado_por || null,
          tipo: 'Tarea',
          detalle: t.titulo || 'Tarea',
          casoId: t.case_id,
          caso: caso?.titulo || 'Caso',
          radicado: caso?.numero_radicado || '',
          etapa: etapa?.nombre || '',
          tab: t.stage_id ? 'etapas' : 'tareas',
          stageId: t.stage_id || null,
          taskId: t.id,
          docId: null,
        })
      }

      for (const d of docsRes.data || []) {
        const caso = relUno(d.cases)
        const etapa = relUno(d.case_stages)
        const tarea = relUno(d.tasks)
        const esPdf = /pdf/i.test(d.tipo_documento || '') || /\.pdf$/i.test(d.nombre || '')
        const tabDoc = d.task_id
          ? (d.stage_id ? 'etapas' : 'tareas')
          : (d.stage_id ? 'etapas' : 'documentos')
        lista.push({
          id: `doc-${d.id}`,
          cuando: d.creado_en,
          autorId: d.creado_por || null,
          tipo: esPdf ? 'PDF' : 'Archivo',
          detalle: d.nombre || 'Archivo',
          extra: tarea?.titulo || '',
          casoId: d.case_id,
          caso: caso?.titulo || 'Caso',
          radicado: caso?.numero_radicado || '',
          etapa: etapa?.nombre || '',
          tab: tabDoc,
          stageId: d.stage_id || null,
          taskId: d.task_id || null,
          docId: d.id,
        })
      }

      lista.sort((a, b) => new Date(b.cuando) - new Date(a.cuando))
      lista.forEach((item) => {
        const autor = item.autorId ? personas.get(item.autorId) : null
        item.autor = autor ? nombrePersona(autor) : ''
      })

      setEquipo((usuariosRes.data || []).filter((u) => u.activo !== false && ROLES_EQUIPO.includes(u.rol)))
      setCasos(casosRes.data || [])
      setMovimientos(lista)
      setCargando(false)
    }
    cargar()
    return () => { vivo = false }
  }, [dias])

  const resumen = useMemo(() => {
    return equipo
      .map((persona) => {
        const suyos = movimientos.filter((m) => m.autorId === persona.id)
        const ultima = suyos[0]?.cuando || null
        const casosVivos = casos.filter((c) => c.abogado_id === persona.id).length
        return {
          id: persona.id,
          nombre: nombrePersona(persona) || 'Sin nombre',
          rol: persona.rol,
          total: suyos.length,
          ultima,
          casosVivos,
        }
      })
      .sort((a, b) => {
        if (a.total === 0 && b.total !== 0) return -1
        if (a.total !== 0 && b.total === 0) return 1
        return a.nombre.localeCompare(b.nombre, 'es')
      })
  }, [equipo, movimientos, casos])

  const sinMovimiento = resumen.filter((p) => p.total === 0)
  const conMovimiento = resumen.filter((p) => p.total > 0)

  const visibles = movimientos.filter((m) => personaId === 'todos' || m.autorId === personaId || (personaId === 'sin-autor' && !m.autorId))

  return (
    <div>
      <p style={s.intro}>
        Aquí queda quién cargó cada tarea o archivo, a qué hora, en qué caso y en qué etapa.
        Lo subido antes de este historial aparece con fecha, pero sin nombre.
      </p>

      <div style={s.filtros}>
        {PERIODOS.map((p) => (
          <button
            key={p.id}
            type="button"
            style={{ ...s.chip, ...(dias === p.id ? s.chipActivo : {}) }}
            onClick={() => setDias(p.id)}
          >
            {p.label}
          </button>
        ))}
        <select style={s.select} value={personaId} onChange={(e) => setPersonaId(e.target.value)}>
          <option value="todos">Todos</option>
          <option value="sin-autor">Sin autor registrado</option>
          {resumen.map((p) => (
            <option key={p.id} value={p.id}>{p.nombre}</option>
          ))}
        </select>
      </div>

      {error && <p style={s.error}>{error}</p>}
      {cargando && <p style={s.vacio}>Cargando historial...</p>}

      {!cargando && !error && (
        <>
          <h2 style={s.titulo}>Sin movimientos a su nombre</h2>
          {sinMovimiento.length === 0 ? (
            <p style={s.vacio}>En este periodo todos los abogados tienen al menos un movimiento con su nombre.</p>
          ) : (
            <div style={s.grid}>
              {sinMovimiento.map((p) => (
                <button key={p.id} type="button" style={s.tarjeta} onClick={() => setPersonaId(p.id)}>
                  <span style={{ ...s.nombre, color: colorNombre(p.id) }}>{p.nombre}</span>
                  <span style={s.meta}>{p.rol} · {p.casosVivos} caso{p.casosVivos === 1 ? '' : 's'} activo{p.casosVivos === 1 ? '' : 's'}</span>
                  <span style={s.alerta}>Sin tareas ni archivos en estos {dias} días</span>
                </button>
              ))}
            </div>
          )}

          <h2 style={s.titulo}>Lo que sí hicieron</h2>
          {conMovimiento.length === 0 ? (
            <p style={s.vacio}>Todavía no hay movimientos con nombre en este periodo.</p>
          ) : (
            <div style={s.grid}>
              {conMovimiento.map((p) => (
                <button key={p.id} type="button" style={s.tarjeta} onClick={() => setPersonaId(p.id)}>
                  <span style={{ ...s.nombre, color: colorNombre(p.id) }}>{p.nombre}</span>
                  <span style={s.meta}>{p.rol} · {p.casosVivos} caso{p.casosVivos === 1 ? '' : 's'} activo{p.casosVivos === 1 ? '' : 's'}</span>
                  <span style={s.ok}>{p.total} movimiento{p.total === 1 ? '' : 's'} · último {cuando(p.ultima)}</span>
                </button>
              ))}
            </div>
          )}

          <h2 style={s.titulo}>Detalle</h2>
          {visibles.length === 0 ? (
            <p style={s.vacio}>No hay tareas ni archivos en este periodo.</p>
          ) : (
            <div style={s.lista}>
              {visibles.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  style={s.fila}
                  onClick={() => m.casoId && onAbrirCaso?.({
                    casoId: m.casoId,
                    tab: m.tab,
                    stageId: m.stageId,
                    taskId: m.taskId,
                    docId: m.docId,
                  })}
                >
                  <span style={s.cuando}>{cuando(m.cuando)}</span>
                  <span style={s.cuerpo}>
                    <span style={s.linea}>
                      <strong style={{ color: colorNombre(m.autorId) }}>{m.autor || 'Sin autor registrado'}</strong>
                      <span style={s.tipo}>{m.tipo}</span>
                    </span>
                    <span style={s.detalle}>{m.detalle}</span>
                    <span style={s.meta}>
                      {m.caso}{m.radicado ? ` · ${m.radicado}` : ''}
                      {m.etapa ? ` · Etapa: ${m.etapa}` : ''}
                      {m.extra ? ` · Tarea: ${m.extra}` : ''}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}

const s = {
  intro: { margin: '0 0 16px', fontSize: '14px', color: '#636e72', maxWidth: '720px', lineHeight: 1.5 },
  filtros: { display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '18px' },
  chip: { border: '1px solid #e6e9ef', background: '#fff', color: '#1a1a2e', borderRadius: '999px', padding: '6px 12px', cursor: 'pointer', fontWeight: 700, fontSize: '12px' },
  chipActivo: { background: '#1a1a2e', color: '#c9a84c', borderColor: '#1a1a2e' },
  select: { border: '1px solid #e6e9ef', borderRadius: '8px', padding: '7px 10px', fontSize: '13px', color: '#1a1a2e', background: '#fff' },
  titulo: { margin: '18px 0 10px', fontSize: '15px', color: '#1a1a2e' },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '10px' },
  tarjeta: { textAlign: 'left', background: '#fff', border: '1px solid #eef0f3', borderRadius: '12px', padding: '12px 14px', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: '4px' },
  nombre: { fontWeight: 700, color: '#1a1a2e', fontSize: '14px' },
  meta: { fontSize: '12px', color: '#636e72' },
  alerta: { fontSize: '12px', fontWeight: 700, color: '#d63031' },
  ok: { fontSize: '12px', fontWeight: 700, color: '#00b894' },
  lista: { display: 'flex', flexDirection: 'column', gap: '8px' },
  fila: { display: 'flex', gap: '14px', textAlign: 'left', background: '#fff', border: '1px solid #eef0f3', borderRadius: '12px', padding: '12px 14px', cursor: 'pointer', alignItems: 'flex-start' },
  cuando: { width: '168px', flexShrink: 0, fontSize: '12px', fontWeight: 700, color: '#1a1a2e' },
  cuerpo: { display: 'flex', flexDirection: 'column', gap: '3px', minWidth: 0 },
  linea: { display: 'flex', gap: '8px', alignItems: 'center', color: '#1a1a2e', fontSize: '14px' },
  tipo: { fontSize: '11px', fontWeight: 700, color: '#c9a84c', background: '#c9a84c18', borderRadius: '999px', padding: '2px 8px' },
  detalle: { fontSize: '13px', color: '#2d3436' },
  vacio: { margin: 0, fontSize: '13px', color: '#8a94a6' },
  error: { margin: '0 0 12px', fontSize: '13px', color: '#d63031' },
}
