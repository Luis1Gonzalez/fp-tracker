// Edge Function: registro por invitación, sin correo ni contraseña.
// Quien escanea el QR solo da su nombre. Se valida y consume el token de forma
// atómica, se crea el usuario con la clave secreta y se le devuelve un código de
// acceso con el que puede volver a entrar (p. ej. desde la app instalada en iOS,
// que no comparte sesión con Safari).
// Requiere que los signups públicos estén DESACTIVADOS en Supabase Auth.
// Desplegar con: supabase functions deploy registro --no-verify-jwt
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Debe coincidir con src/lib/codigoAcceso.js.
const DOMINIO_SIN_CORREO = 'sin-correo.invalid'
const LARGO_CODIGO = 12
// Sin caracteres que se confunden al leerlos (0/O, 1/I/L).
const ALFABETO = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'

function generarCodigo() {
  const bytes = crypto.getRandomValues(new Uint8Array(LARGO_CODIGO))
  // 256 no es múltiplo de 31: el sesgo es mínimo y no importa para esto.
  return Array.from(bytes, (b) => ALFABETO[b % ALFABETO.length]).join('')
}

const emailDeCodigo = (codigo: string) => `alumno-${codigo.slice(0, 4).toLowerCase()}@${DOMINIO_SIN_CORREO}`

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405)

  let body: { token?: string; nombre?: string }
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Petición inválida.' }, 400)
  }

  const token = body.token?.trim() ?? ''
  const nombre = (body.nombre ?? '').replace(/\s+/g, ' ').trim()

  if (!UUID_RE.test(token)) return json({ error: 'Invitación no válida.' }, 400)
  if (nombre.length < 2 || nombre.length > 40) {
    return json({ error: 'Escribe tu nombre (entre 2 y 40 caracteres).' }, 400)
  }

  // Clave secreta nueva (sb_secret_…), guardada como secreto de la función. Si no
  // existe, se usa la service_role antigua que inyecta Supabase (deja de servir
  // cuando se desactivan las claves JWT antiguas del proyecto).
  const claveSecreta =
    Deno.env.get('REGISTRO_SECRET_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, claveSecreta, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  // 1) Reclamar el token de forma atómica: solo una petición puede ganarlo.
  const { data: reclamada, error: claimError } = await admin
    .from('invitaciones')
    .update({ usado_at: new Date().toISOString() })
    .eq('token', token)
    .is('usado_at', null)
    .is('revocado_at', null)
    .gt('expira_at', new Date().toISOString())
    .select('id, creado_por')
    .maybeSingle()

  if (claimError) return json({ error: 'No se pudo procesar la invitación.' }, 500)
  if (!reclamada) return json({ error: 'Invitación no válida, usada o expirada.' }, 400)

  const liberarToken = () => admin.from('invitaciones').update({ usado_at: null }).eq('id', reclamada.id)

  // 2) Crear el usuario con un código nuevo. Si el correo derivado ya existe
  //    (coinciden los 4 primeros caracteres con otra cuenta), se prueba otro.
  let codigo = ''
  let userId: string | null = null
  for (let intento = 0; intento < 5 && !userId; intento++) {
    codigo = generarCodigo()
    const { data, error } = await admin.auth.admin.createUser({
      email: emailDeCodigo(codigo),
      password: codigo,
      email_confirm: true,
      user_metadata: { nombre }, // lo recoge el trigger crear_perfil (step16)
    })
    if (data?.user) userId = data.user.id
    else if (!error?.message?.toLowerCase().includes('already')) {
      console.error('createUser falló:', error?.message)
      break
    }
  }

  if (!userId) {
    await liberarToken()
    return json({ error: 'No se pudo crear la cuenta.' }, 500)
  }

  // 3) Meterlo en la clase de quien generó el QR (step17). Va antes del horario
  //    porque el horario por defecto depende de la clase.
  const { data: claseCreador } = await admin
    .from('miembros_clase')
    .select('clase_id')
    .eq('user_id', reclamada.creado_por)
    .maybeSingle()
  if (claseCreador) {
    const { error: claseError } = await admin
      .from('miembros_clase')
      .insert({ user_id: userId, clase_id: claseCreador.clase_id })
    if (claseError) {
      console.error('No se pudo asignar la clase:', claseError.message)
      await admin.auth.admin.deleteUser(userId)
      await liberarToken()
      return json({ error: 'No se pudo preparar tu cuenta. Inténtalo de nuevo.' }, 500)
    }
  } else {
    console.error('Quien generó la invitación no tiene clase; la cuenta queda sin clase:', reclamada.creado_por)
  }

  // 4) Precargar el horario por defecto (el de su clase). Si falla, se deshace todo (usuario y
  //    token) para poder reintentar limpio. Si no hay origen configurado o el
  //    origen no tiene asignaturas, la función no hace nada (no es un error).
  const { error: horarioError } = await admin.rpc('cargar_horario_por_defecto', { p_user_id: userId })
  if (horarioError) {
    console.error('cargar_horario_por_defecto falló:', horarioError.message)
    await admin.auth.admin.deleteUser(userId)
    await liberarToken()
    return json({ error: 'No se pudo preparar tu cuenta. Inténtalo de nuevo.' }, 500)
  }

  // 5) Registrar quién usó la invitación.
  await admin.from('invitaciones').update({ usado_por: userId }).eq('id', reclamada.id)

  return json({ ok: true, codigo })
})
