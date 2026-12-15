import { supabase } from '../supabase'

function sinColumna(row, columna) {
  const copia = { ...row }
  delete copia[columna]
  return copia
}

async function insertarFila(tabla, row) {
  let payload = { ...row }
  let res = await supabase.from(tabla).insert([payload])
  if (!res.error) return res
  const msg = res.error.message || ''
  if (/visible_cliente/i.test(msg)) {
    payload = sinColumna(payload, 'visible_cliente')
    res = await supabase.from(tabla).insert([payload])
  }
  if (res.error && /creado_por/i.test(res.error.message || '')) {
    payload = sinColumna(payload, 'creado_por')
    res = await supabase.from(tabla).insert([payload])
  }
  return res
}

/** El portal del cliente lista estos archivos. Si una columna aún no existe, se guarda igual. */
export async function insertarDocumento(row) {
  return insertarFila('documents', { ...row, visible_cliente: row.visible_cliente !== false })
}

export async function insertarTarea(row) {
  const conRegistro = row.creado_en ? row : { ...row, creado_en: new Date().toISOString() }
  let res = await insertarFila('tasks', conRegistro)
  const msg = res.error?.message || ''
  if (res.error && /column|schema cache/i.test(msg) && /\bfecha\b/i.test(msg)) {
    const copia = { ...conRegistro }
    delete copia.fecha
    res = await insertarFila('tasks', copia)
  }
  return res
}
