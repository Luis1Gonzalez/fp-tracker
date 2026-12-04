import { supabase } from './supabase'

// Lo compartido por un compañero tiene su estado personal aparte (tareas_estado,
// apuntes_estado): si TÚ la has terminado o marcado como lista. Lo tuyo usa las
// columnas de su propia fila, como siempre. Estas funciones dejan cada fila con
// `estado` (y `terminada_at`) ya resueltos para quien mira, y `mia` = true/false.

const DIAS_15 = 15 * 24 * 60 * 60 * 1000

export async function conEstadoTareas(tareas, userId) {
  const { data, error } = await supabase.from('tareas_estado').select('tarea_id, estado, terminada_at')
  if (error) console.error('No se pudo cargar tu estado de las tareas compartidas', error)
  const propio = Object.fromEntries((data ?? []).map((e) => [e.tarea_id, e]))
  const limite = Date.now() - DIAS_15

  return tareas
    .map((t) => {
      if (t.user_id === userId) return { ...t, mia: true }
      const e = propio[t.id]
      return { ...t, mia: false, estado: e?.estado ?? 'pendiente', terminada_at: e?.terminada_at ?? null }
    })
    .filter(
      // Las tuyas terminadas hace +15 días las borra limpiarTareasTerminadas();
      // las compartidas que tú terminaste hace +15 días simplemente se ocultan.
      (t) => t.mia || t.estado !== 'terminada' || !t.terminada_at || new Date(t.terminada_at).getTime() > limite,
    )
}

export async function conEstadoApuntes(apuntes, userId) {
  const { data, error } = await supabase.from('apuntes_estado').select('apunte_id, estado')
  if (error) console.error('No se pudo cargar tu estado de los apuntes compartidos', error)
  const propio = Object.fromEntries((data ?? []).map((e) => [e.apunte_id, e.estado]))
  return apuntes.map((a) =>
    a.user_id === userId ? { ...a, mia: true } : { ...a, mia: false, estado: propio[a.id] ?? 'util' },
  )
}

export function terminarTarea(t, userId) {
  const terminada_at = new Date().toISOString()
  return t.mia
    ? supabase.from('tareas').update({ estado: 'terminada', terminada_at }).eq('id', t.id)
    : supabase.from('tareas_estado').upsert({ tarea_id: t.id, user_id: userId, estado: 'terminada', terminada_at })
}

export function marcarApunteListo(a, userId) {
  return a.mia
    ? supabase.from('apuntes').update({ estado: 'inutil' }).eq('id', a.id)
    : supabase.from('apuntes_estado').upsert({ apunte_id: a.id, user_id: userId, estado: 'inutil' })
}

// Tus notas (siempre privadas, también en las evaluaciones que creaste tú).
export async function conNotas(evaluaciones, userId) {
  const { data, error } = await supabase.from('evaluaciones_notas').select('evaluacion_id, nota')
  if (error) console.error('No se pudieron cargar tus notas', error)
  const notas = Object.fromEntries((data ?? []).map((n) => [n.evaluacion_id, n.nota]))
  return evaluaciones.map((ev) => ({ ...ev, mia: ev.user_id === userId, nota: notas[ev.id] ?? null }))
}

export function guardarNota(evaluacionId, userId, nota) {
  return nota === null
    ? supabase.from('evaluaciones_notas').delete().eq('evaluacion_id', evaluacionId).eq('user_id', userId)
    : supabase.from('evaluaciones_notas').upsert({ evaluacion_id: evaluacionId, user_id: userId, nota })
}
