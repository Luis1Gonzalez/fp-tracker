import { useEffect, useState } from 'react'
import { useSearchParams, Link, useNavigate } from 'react-router-dom'
import { Copy, KeyRound } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { credencialesDeCodigo, formatearCodigo } from '../lib/codigoAcceso'

export default function Registro() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token')
  const navigate = useNavigate()

  const [estadoToken, setEstadoToken] = useState('validando') // validando | valido | invalido
  const [nombre, setNombre] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [codigo, setCodigo] = useState(null) // cuenta creada: su código de acceso
  const [copiado, setCopiado] = useState(false)

  useEffect(() => {
    if (!token) {
      setEstadoToken('invalido')
      return
    }
    supabase.rpc('validar_invitacion', { p_token: token }).then(({ data, error }) => {
      setEstadoToken(!error && data === true ? 'valido' : 'invalido')
    })
  }, [token])

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setLoading(true)

    const { data, error: fnError } = await supabase.functions.invoke('registro', {
      body: { token, nombre },
    })

    if (fnError || !data?.codigo) {
      let mensaje = 'No se pudo crear la cuenta.'
      try {
        const cuerpo = await fnError?.context?.json()
        if (cuerpo?.error) mensaje = cuerpo.error
      } catch {
        // Sin cuerpo legible (p. ej. error de red): se deja el mensaje genérico.
      }
      setError(mensaje)
      setLoading(false)
      return
    }

    // Se entra ya con el código, sin que tenga que escribirlo. Si fallara, el
    // código sigue en pantalla y puede entrar con él desde "Iniciar sesión".
    await supabase.auth.signInWithPassword(credencialesDeCodigo(data.codigo))
    setCodigo(formatearCodigo(data.codigo))
    setLoading(false)
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(codigo)
      setCopiado(true)
    } catch {
      // Sin permiso de portapapeles: el código sigue visible para apuntarlo.
    }
  }

  if (estadoToken === 'validando' && !codigo) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-graphite-900">
        <p className="text-white/50 font-mono text-sm">Validando invitación…</p>
      </div>
    )
  }

  if (codigo) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-graphite-900 px-4">
        <div className="card p-6 max-w-sm w-full">
          <p className="font-medium mb-1">¡Listo, {nombre.trim().split(' ')[0]}! ✅</p>
          <p className="text-sm text-graphite-600 mb-4">
            Tu cuenta ya está creada, con tus asignaturas y tu horario precargados.
          </p>

          <div className="rounded-md bg-blueprint-100/60 border border-blueprint-400/30 p-4 mb-4 text-center">
            <p className="text-xs text-graphite-600 mb-1 flex items-center justify-center gap-1">
              <KeyRound size={13} /> Tu código de acceso
            </p>
            <p className="font-mono text-xl font-semibold tracking-wider text-blueprint-600 select-all">{codigo}</p>
            <button onClick={copiar} className="btn-secondary text-xs mt-3 inline-flex items-center gap-1.5">
              <Copy size={13} /> {copiado ? 'Copiado' : 'Copiar'}
            </button>
          </div>

          <p className="text-xs text-graphite-600 mb-2">
            <b>Guárdalo</b> (hazle una captura o cópialo en Notas). Lo necesitas para entrar si:
          </p>
          <ul className="text-xs text-graphite-600 list-disc list-inside mb-4 space-y-0.5">
            <li>añades la app a la pantalla de inicio del iPhone,</li>
            <li>cambias de móvil o borras los datos del navegador.</li>
          </ul>
          <p className="text-xs text-graphite-600/80 mb-4">
            Es tu única llave: no hay correo ni contraseña con los que recuperarla.
          </p>

          <button onClick={() => navigate('/', { replace: true })} className="btn-primary w-full">
            Entrar a la app
          </button>
        </div>
      </div>
    )
  }

  if (estadoToken === 'invalido') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-graphite-900 px-4">
        <div className="card p-6 max-w-sm text-center">
          <p className="font-medium mb-2">Invitación no válida</p>
          <p className="text-sm text-graphite-600 mb-4">
            Este enlace ya fue usado, expiró o fue revocado. Pide uno nuevo a quien te invitó.
          </p>
          <Link to="/login" className="text-blueprint-600 text-sm underline">
            Ya tengo cuenta: entrar con mi código
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-graphite-900 px-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <p className="font-display font-semibold text-2xl text-paper">FP Tracker</p>
          <p className="text-white/40 text-sm font-mono mt-1">Crear cuenta por invitación</p>
        </div>

        <div className="card p-6">
          <form onSubmit={handleSubmit} className="space-y-3">
            <label className="text-sm text-graphite-800 block">¿Cómo te llamas?</label>
            <input
              placeholder="Tu nombre (lo verán tus compañeros)"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              required
              minLength={2}
              maxLength={40}
              autoComplete="given-name"
              autoFocus
              className="input-field"
            />
            <p className="text-xs text-graphite-600/80">Sin correo ni contraseña: solo tu nombre.</p>

            {error && <p className="text-danger text-sm">{error}</p>}

            <button type="submit" disabled={loading} className="btn-primary w-full">
              {loading ? 'Creando cuenta…' : 'Crear cuenta'}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
