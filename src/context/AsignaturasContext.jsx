import { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from './AuthContext'
import { falla } from '../lib/notificar'

const AsignaturasContext = createContext(null)

export function AsignaturasProvider({ children }) {
  const { user } = useAuth()
  const [asignaturas, setAsignaturas] = useState([]) // solo las tuyas
  const [ajenas, setAjenas] = useState([]) // las de algo que un compañero compartió
  const [autores, setAutores] = useState({}) // user_id → nombre visible
  const [loading, setLoading] = useState(true)

  // Depende del id y no del objeto user: supabase-js emite una sesión nueva al
  // refrescar el token o al volver a la pestaña, y eso relanzaba la consulta.
  const userId = user?.id

  const fetchAsignaturas = useCallback(async () => {
    if (!userId) {
      setAsignaturas([])
      setAjenas([])
      setLoading(false)
      return
    }
    setLoading(true)
    const [asigRes, perfilesRes] = await Promise.all([
      supabase.from('asignaturas').select('*').order('nombre', { ascending: true }),
      supabase.from('perfiles').select('user_id, nombre'),
    ])
    if (!falla(asigRes, 'No se pudieron cargar las asignaturas.')) {
      setAsignaturas(asigRes.data.filter((a) => a.user_id === userId))
      setAjenas(asigRes.data.filter((a) => a.user_id !== userId))
    }
    // Sin toast: si falla, solo se pierde el "Compartida por …".
    if (!perfilesRes.error) setAutores(Object.fromEntries(perfilesRes.data.map((p) => [p.user_id, p.nombre])))
    setLoading(false)
  }, [userId])

  useEffect(() => {
    fetchAsignaturas()
  }, [fetchAsignaturas])

  // Cada uno tiene su propia copia de las asignaturas, así que lo que comparte
  // un compañero apunta a SU asignatura. Se resuelve a la tuya del mismo nombre
  // (mismo color y mismo grupo en las listas); si no tienes ninguna así, se usa
  // la suya tal cual.
  const getAsignatura = (id) => {
    const propia = asignaturas.find((a) => a.id === id)
    if (propia) return propia
    const ajena = ajenas.find((a) => a.id === id)
    if (!ajena) return undefined
    return asignaturas.find((a) => a.nombre === ajena.nombre) ?? ajena
  }

  const nombreAutor = (id) => autores[id] ?? 'un compañero'

  return (
    <AsignaturasContext.Provider
      value={{ asignaturas, loading, refetch: fetchAsignaturas, getAsignatura, nombreAutor }}
    >
      {children}
    </AsignaturasContext.Provider>
  )
}

export function useAsignaturas() {
  const ctx = useContext(AsignaturasContext)
  if (!ctx) throw new Error('useAsignaturas debe usarse dentro de <AsignaturasProvider>')
  return ctx
}
