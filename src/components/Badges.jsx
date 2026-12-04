import { Users } from 'lucide-react'

// "Compartida" en lo tuyo que ve la clase; "De Ana" en lo que compartió otro.
export function CompartidaBadge({ item, nombreAutor, className = '' }) {
  if (!item.compartida) return null
  return (
    <span
      className={`inline-flex items-center gap-1 text-[11px] text-blueprint-500 font-sans ${className}`}
      title={item.mia ? 'La ve toda la clase' : 'Compartida por un compañero: solo su autor puede editarla'}
    >
      <Users size={12} className="shrink-0" />
      {item.mia ? 'Compartida' : `De ${nombreAutor(item.user_id)}`}
    </span>
  )
}

// Casilla del formulario de crear/editar.
export function CasillaCompartir({ checked, onChange }) {
  return (
    <label className="flex items-center gap-2 text-sm text-graphite-800 cursor-pointer">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="w-4 h-4 accent-blueprint-600"
      />
      Compartir con la clase
    </label>
  )
}

export function AsignaturaBadge({ nombre, color }) {
  return (
    <span
      className="tag border"
      style={{ backgroundColor: `${color}18`, color, borderColor: `${color}40` }}
    >
      {nombre}
    </span>
  )
}
