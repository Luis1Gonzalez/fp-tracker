import { useEffect, useState } from 'react'
import { Timer } from 'lucide-react'
import { supabase } from '../lib/supabase'

// "HH:MM[:SS]" de hoy → Date
function aFecha(hora, base) {
  const [h, m, s = 0] = hora.split(':').map(Number)
  const d = new Date(base)
  d.setHours(h, m, s, 0)
  return d
}

// Minutos redondeando hacia arriba: con 4 min 10 s restantes cuenta 5.
function minutos(ms) {
  return Math.max(1, Math.ceil(ms / 60000))
}

// Clase en curso (o la siguiente de hoy) y cuánto queda/falta. null si aún no
// ha empezado la jornada (antes de la primera clase) o ya no hay más clases hoy.
function calcularEstado(clasesHoy, ahora) {
  if (clasesHoy.length === 0 || ahora < aFecha(clasesHoy[0].hora_inicio, ahora)) return null
  for (const c of clasesHoy) {
    const inicio = aFecha(c.hora_inicio, ahora)
    const fin = aFecha(c.hora_fin, ahora)
    if (ahora >= inicio && ahora < fin) return { enClase: true, ms: fin - ahora }
    if (ahora < inicio) return { enClase: false, ms: inicio - ahora }
  }
  return null
}

export default function ContadorClase() {
  const [horario, setHorario] = useState([])
  const [ahora, setAhora] = useState(() => new Date())

  useEffect(() => {
    supabase
      .from('horario')
      .select('dia_semana, hora_inicio, hora_fin')
      .then(({ data, error }) => {
        // Sin toast: si falla, el contador simplemente no aparece.
        if (!error && data) setHorario(data)
      })
  }, [])

  useEffect(() => {
    const tic = () => setAhora(new Date())
    const id = setInterval(tic, 15000)
    // Al volver a la app (PWA en segundo plano) se actualiza al instante.
    document.addEventListener('visibilitychange', tic)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', tic)
    }
  }, [])

  const diaHoy = ((ahora.getDay() + 6) % 7) + 1 // 1=lunes … 7=domingo
  if (diaHoy > 5) return null // fin de semana

  const clasesHoy = horario
    .filter((h) => h.dia_semana === diaHoy)
    .sort((a, b) => a.hora_inicio.localeCompare(b.hora_inicio))

  const estado = calcularEstado(clasesHoy, ahora)
  if (!estado) return null

  const { enClase } = estado
  const min = minutos(estado.ms)
  const texto =
    min === 1
      ? `${enClase ? 'Queda' : 'Falta'} 01 minuto`
      : `${enClase ? 'Quedan' : 'Faltan'} ${String(min).padStart(2, '0')} minutos`

  return (
    <div
      className={`card px-4 py-3 flex items-center gap-3 w-fit max-w-full ${
        enClase ? 'border-blueprint-400/40 bg-blueprint-100/60' : 'border-signal-500/30 bg-signal-100/60'
      }`}
    >
      <Timer size={18} className={`shrink-0 ${enClase ? 'text-blueprint-500' : 'text-signal-600'}`} />
      <p className="text-sm font-semibold">{texto}</p>
    </div>
  )
}
