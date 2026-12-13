-- Ejecutar en el SQL Editor de Supabase, DESPUÉS de step16. Idempotente y en una transacción.
-- Varias clases en la misma app: cada cuenta pertenece a una clase y lo
-- compartido (tareas, evaluaciones, apuntes, fotos, nombres) solo lo ven los de
-- SU clase. Quien entra con un QR va a la clase de quien lo generó y recibe el
-- horario por defecto de esa clase.
--
-- La primera vez crea una clase con TODAS las cuentas que ya existen, así que
-- para ellas nada cambia.

begin;

-- ------------------------------------------------------------
-- 1) Clases y pertenencia
-- ------------------------------------------------------------
create table if not exists clases (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  -- Cuenta de la que se copian asignaturas y horario a quien entra por QR.
  horario_origen uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists miembros_clase (
  user_id uuid primary key references auth.users(id) on delete cascade, -- una clase por cuenta
  clase_id uuid not null references clases(id) on delete cascade
);
create index if not exists idx_miembros_clase_clase on miembros_clase(clase_id);

-- Solo lectura desde la app; se gestionan con SQL y con la función "registro".
alter table clases enable row level security;
alter table miembros_clase enable row level security;

drop policy if exists "miembros_clase_propio" on miembros_clase;
create policy "miembros_clase_propio" on miembros_clase
  for select using (auth.uid() = user_id);

-- ------------------------------------------------------------
-- 2) ¿Es esta cuenta de mi clase? (security definer: miembros_clase no se
--    puede leer entera desde la app)
-- ------------------------------------------------------------
create or replace function misma_clase(p_otro uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.miembros_clase yo
    join public.miembros_clase otro on otro.clase_id = yo.clase_id
    where yo.user_id = auth.uid() and otro.user_id = p_otro
  );
$$;

revoke all on function misma_clase(uuid) from public;
grant execute on function misma_clase(uuid) to authenticated;

drop policy if exists "clases_propia" on clases;
create policy "clases_propia" on clases
  for select using (exists (select 1 from miembros_clase m where m.clase_id = clases.id and m.user_id = auth.uid()));

-- ------------------------------------------------------------
-- 3) Clase inicial con todas las cuentas existentes (solo la primera vez).
--    Su horario por defecto es el que ya estaba configurado (step12).
-- ------------------------------------------------------------
do $$
declare
  v_clase uuid;
begin
  if not exists (select 1 from public.clases) then
    insert into public.clases (nombre, horario_origen)
    values ('Clase inicial', (select horario_origen from public.configuracion where id = true))
    returning id into v_clase;

    insert into public.miembros_clase (user_id, clase_id)
    select id, v_clase from auth.users
    on conflict (user_id) do nothing;
  end if;
end;
$$;

-- ------------------------------------------------------------
-- 4) Lo compartido, solo dentro de la clase (sustituye las políticas de step16).
--    Las asignaturas, fotos y estados personales de step16 se apoyan en que la
--    tarea/evaluación/apunte sea visible, así que se ajustan solos.
-- ------------------------------------------------------------
drop policy if exists "tareas_compartidas_leer" on tareas;
create policy "tareas_compartidas_leer" on tareas
  for select to authenticated using (compartida and misma_clase(user_id));

drop policy if exists "evaluaciones_compartidas_leer" on evaluaciones;
create policy "evaluaciones_compartidas_leer" on evaluaciones
  for select to authenticated using (compartida and misma_clase(user_id));

drop policy if exists "apuntes_compartidos_leer" on apuntes;
create policy "apuntes_compartidos_leer" on apuntes
  for select to authenticated using (compartida and misma_clase(user_id));

drop policy if exists "perfiles_leer" on perfiles;
create policy "perfiles_leer" on perfiles
  for select to authenticated using (auth.uid() = user_id or misma_clase(user_id));

-- ------------------------------------------------------------
-- 5) Horario por defecto: el de la clase del usuario nuevo
--    (si su clase no tiene origen, el de configuracion, como antes).
-- ------------------------------------------------------------
create or replace function cargar_horario_por_defecto(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_origen uuid;
begin
  select coalesce(
    (select c.horario_origen
       from public.miembros_clase m join public.clases c on c.id = m.clase_id
      where m.user_id = p_user_id),
    (select horario_origen from public.configuracion where id = true)
  ) into v_origen;

  if v_origen is null or v_origen = p_user_id then
    return;
  end if;
  if exists (select 1 from public.asignaturas where user_id = p_user_id) then
    return;
  end if;

  insert into public.asignaturas (user_id, nombre, profesor, color)
  select p_user_id, nombre, profesor, color
  from public.asignaturas
  where user_id = v_origen;

  insert into public.horario (user_id, asignatura_id, dia_semana, hora_inicio, hora_fin, aula)
  select p_user_id, a_new.id, h.dia_semana, h.hora_inicio, h.hora_fin, h.aula
  from public.horario h
  join public.asignaturas a_old on a_old.id = h.asignatura_id and a_old.user_id = v_origen
  join public.asignaturas a_new on a_new.user_id = p_user_id and a_new.nombre = a_old.nombre
  where h.user_id = v_origen;
end;
$$;

revoke all on function cargar_horario_por_defecto(uuid) from public, anon, authenticated;
grant execute on function cargar_horario_por_defecto(uuid) to service_role;

commit;

-- Comprobación: cada cuenta con su clase.
select c.nombre as clase, p.nombre as persona
from miembros_clase m
join clases c on c.id = m.clase_id
left join perfiles p on p.user_id = m.user_id
order by 1, 2;
