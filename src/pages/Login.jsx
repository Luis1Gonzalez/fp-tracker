import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { credencialesDeCodigo } from '../lib/codigoAcceso'

export default function Login() {
  const { session, signInWithPassword } = useAuth()
  const [modo, setModo] = useState('codigo') // codigo | correo
  const [codigo, setCodigo] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  if (session) return <Navigate to="/" replace />

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')

    let credenciales = { email, password }
    if (modo === 'codigo') {
      credenciales = credencialesDeCodigo(codigo)
      if (!credenciales) {
        setError('El código tiene 12 letras y números, como K7M4-Q2XP-9TRA.')
        return
      }
    }

    setLoading(true)
    const { error } = await signInWithPassword(credenciales.email, credenciales.password)
    if (error) {
      setError(
        modo === 'codigo'
          ? 'Ese código no es válido. Revisa que esté bien escrito.'
          : 'Correo o contraseña incorrectos.',
      )
    }
    setLoading(false)
  }

  function cambiarModo(nuevo) {
    setModo(nuevo)
    setError('')
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-graphite-900 px-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <p className="font-display font-semibold text-2xl text-paper">FP Tracker</p>
          <p className="text-white/40 text-sm font-mono mt-1">FME304 · Corona de Aragón</p>
        </div>

        <div className="card p-6">
          <form onSubmit={handleSubmit} className="space-y-3">
            {modo === 'codigo' ? (
              <>
                <label className="text-sm text-graphite-800 block">Tu código de acceso</label>
                <input
                  placeholder="XXXX-XXXX-XXXX"
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value)}
                  required
                  autoCapitalize="characters"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  className="input-field font-mono tracking-wider text-center uppercase"
                />
                <p className="text-xs text-graphite-600/80">
                  Es el que te salió al crear tu cuenta con el QR.
                </p>
              </>
            ) : (
              <>
                <input
                  type="email"
                  placeholder="Correo"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="input-field"
                />
                <input
                  type="password"
                  placeholder="Contraseña"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="input-field"
                />
              </>
            )}

            {error && <p className="text-danger text-sm">{error}</p>}

            <button type="submit" disabled={loading} className="btn-primary w-full">
              {loading ? 'Un momento…' : 'Entrar'}
            </button>
          </form>

          <p className="text-xs text-graphite-600/70 text-center mt-4">
            ¿Aún no tienes cuenta? Escanea el QR que te pasaron.
          </p>
          <button
            type="button"
            onClick={() => cambiarModo(modo === 'codigo' ? 'correo' : 'codigo')}
            className="text-xs text-blueprint-600 hover:underline block mx-auto mt-2"
          >
            {modo === 'codigo' ? 'Entrar con correo y contraseña' : 'Entrar con código de acceso'}
          </button>
        </div>
      </div>
    </div>
  )
}
