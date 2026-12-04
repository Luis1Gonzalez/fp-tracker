-- Ejecutar en el SQL Editor de Supabase. Es idempotente y va en una transacción.
-- Compartir con la clase: tareas, evaluaciones y apuntes pueden marcarse como
-- "compartida" y entonces los ve cualquier cuenta de la app (todas forman una
-- sola clase: solo se entra por invitación).
--
--   - Solo quien la creó puede editarla o borrarla (las políticas de dueño de
--     schema.sql siguen igual; aquí solo se añade permiso de LECTURA).
--   - Lo personal va aparte, por usuario: si TÚ has terminado una tarea
--     compartida (tareas_estado), si TÚ has marcado un apunte como listo
--     (apuntes_estado) y TU nota de cada evaluación (evaluaciones_notas).
--     Las notas nunca se comparten: salen de la tabla evaluaciones.

begin;

-- ------------------------------------------------------------
-- 1) Marca de compartida
-- ------------------------------------------------------------
alter table tareas add column if not exists compartida boolean not null default false;
alter table evaluaciones add column if not exists compartida boolean not null default false;
alter table apuntes add column if not exists compartida boolean not null default false;

create index if not exists idx_tareas_compartida on tareas(compartida) where compartida;
create index if not exists idx_evaluaciones_compartida on evaluaciones(compartida) where compartida;
create index if not exists idx_apuntes_compartida on apuntes(compartida) where compartida;

-- ------------------------------------------------------------
-- 2) Lectura de lo compartido (se suma a la política de dueño: basta con una)
-- ------------------------------------------------------------
drop policy if exists "tareas_compartidas_leer" on tareas;
create policy "tareas_compartidas_leer" on tareas
  for select to authenticated using (compartida);

drop policy if exists "evaluaciones_compartidas_leer" on evaluaciones;
create policy "evaluaciones_compartidas_leer" on evaluaciones
  for select to authenticated using (compartida);

drop policy if exists "apuntes_compartidos_leer" on apuntes;
create policy "apuntes_compartidos_leer" on apuntes
  for select to authenticated using (compartida);

-- La asignatura de algo compartido también se puede leer (para su nombre y
-- color); las demás asignaturas de cada uno siguen siendo privadas.
drop policy if exists "asignaturas_de_compartidos_leer" on asignaturas;
create policy "asignaturas_de_compartidos_leer" on asignaturas
  for select to authenticated using (
    exists (select 1 from tareas t where t.asignatura_id = asignaturas.id and t.compartida)
    or exists (select 1 from evaluaciones e where e.asignatura_id = asignaturas.id and e.compartida)
    or exists (select 1 from apuntes a where a.asignatura_id = asignaturas.id and a.compartida)
  );

-- Fotos: se puede ver la foto de una tarea compartida.
drop policy if exists "tarea_fotos_select_compartidas" on storage.objects;
create policy "tarea_fotos_select_compartidas" on storage.objects
  for select to authenticated using (
    bucket_id = 'tarea-fotos'
    and exists (select 1 from public.tareas t where t.foto_path = storage.objects.name and t.compartida)
  );

-- ------------------------------------------------------------
-- 3) Estado personal sobre lo que compartió otro
--    (el autor sigue usando las columnas estado/terminada_at de su propia fila)
-- ------------------------------------------------------------
create table if not exists tareas_estado (
  tarea_id uuid not null references tareas(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  estado text not null check (estado in ('pendiente', 'terminada')),
  terminada_at timestamptz,
  primary key (tarea_id, user_id)
);
create index if not exists idx_tareas_estado_user on tareas_estado(user_id);

alter table tareas_estado enable row level security;
drop policy if exists "tareas_estado_owner" on tareas_estado;
create policy "tareas_estado_owner" on tareas_estado
  for all using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (select 1 from tareas t where t.id = tarea_id and t.compartida)
  );

create table if not exists apuntes_estado (
  apunte_id uuid not null references apuntes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  estado text not null check (estado in ('util', 'inutil')),
  primary key (apunte_id, user_id)
);
create index if not exists idx_apuntes_estado_user on apuntes_estado(user_id);

alter table apuntes_estado enable row level security;
drop policy if exists "apuntes_estado_owner" on apuntes_estado;
create policy "apuntes_estado_owner" on apuntes_estado
  for all using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (select 1 from apuntes a where a.id = apunte_id and a.compartida)
  );

-- ------------------------------------------------------------
-- 4) Notas: una por usuario y evaluación, siempre privadas.
--    Se pasan aquí las que ya había y se quita la columna de evaluaciones
--    (si no, el autor de una evaluación compartida enseñaría su nota a todos).
-- ------------------------------------------------------------
create table if not exists evaluaciones_notas (
  evaluacion_id uuid not null references evaluaciones(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  nota numeric(4,2) not null check (nota >= 0 and nota <= 10),
  primary key (evaluacion_id, user_id)
);
create index if not exists idx_evaluaciones_notas_user on evaluaciones_notas(user_id);

alter table evaluaciones_notas enable row level security;
drop policy if exists "evaluaciones_notas_owner" on evaluaciones_notas;
create policy "evaluaciones_notas_owner" on evaluaciones_notas
  for all using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (select 1 from evaluaciones e where e.id = evaluacion_id)
  );

-- La vista de promedios no la usa la app y depende de la columna nota.
drop view if exists v_promedio_por_asignatura;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'evaluaciones' and column_name = 'nota'
  ) then
    insert into evaluaciones_notas (evaluacion_id, user_id, nota)
    select id, user_id, nota from evaluaciones where nota is not null
    on conflict (evaluacion_id, user_id) do nothing;

    alter table evaluaciones drop column nota;
  end if;
end;
$$;

-- ------------------------------------------------------------
-- 5) Nombre visible de cada cuenta ("De …").
--    Las cuentas creadas por QR traen el nombre que escribieron al registrarse
--    (user_metadata.nombre, lo pone la función "registro"). Las demás, lo que
--    va antes de la @ del correo. Se puede cambiar con:
--    update perfiles set nombre = 'Ana' where user_id = (select id from auth.users where email = '…');
-- ------------------------------------------------------------
create table if not exists perfiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nombre text not null
);

alter table perfiles enable row level security;
drop policy if exists "perfiles_leer" on perfiles;
create policy "perfiles_leer" on perfiles for select to authenticated using (true);
drop policy if exists "perfiles_editar_propio" on perfiles;
create policy "perfiles_editar_propio" on perfiles
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

insert into perfiles (user_id, nombre)
select id, coalesce(nullif(trim(raw_user_meta_data->>'nombre'), ''), split_part(email, '@', 1))
from auth.users
on conflict (user_id) do nothing;

create or replace function crear_perfil()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.perfiles (user_id, nombre)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'nombre'), ''), split_part(new.email, '@', 1))
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists crear_perfil_al_registrarse on auth.users;
create trigger crear_perfil_al_registrarse
  after insert on auth.users
  for each row execute function crear_perfil();

commit;
