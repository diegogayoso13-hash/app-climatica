-- Revision de corridas (16/12/2026). Aplicada el 17/12/2026 con OK de Diego, junto con subir el robot "recolectar".
-- Antes se guardo copia de error_modelos en interno.error_modelos_antes_20261217.
-- 1) corridas_revision: cada corrida nueva, cuando llego, cuantas veces se reviso, si se reemplazo y cuando llegaron los datos buenos.
-- 2) corridas_no_usar: corridas que NO se usan en las comparaciones (los datos quedan guardados; la app las sigue mostrando).
-- Cerradas al publico (RLS sin politicas + sin permisos para anon/authenticated), como las demas tablas internas.
create table if not exists public.corridas_revision (
  modelo text not null, corrida timestamptz not null,
  primera_bajada timestamptz not null, datos_buenos_en timestamptz not null, modificada timestamptz,
  revisiones int not null default 0, reemplazos int not null default 0, proxima timestamptz,
  estado text not null check (estado in ('revisando', 'estable', 'no_se_usa')),
  ultimo text, parte_igual real, ultima_revision timestamptz, cerrada_en timestamptz, nota text,
  primary key (modelo, corrida)
);
create table if not exists public.corridas_no_usar (
  modelo text not null, corrida timestamptz not null, motivo text not null, origen text not null,
  marcado_en timestamptz not null default now(), primary key (modelo, corrida)
);
alter table public.corridas_revision enable row level security;
alter table public.corridas_no_usar enable row level security;
revoke all on public.corridas_revision, public.corridas_no_usar from anon, authenticated;

-- Las 22 corridas que ya sabemos que estan mal (informe del 16/12/2026). Horas en UTC.
insert into public.corridas_no_usar (modelo, corrida, motivo, origen) values
  ('icon',  '2026-11-28 00:00+00', 'es la corrida anterior guardada con la fecha de esta (comparada con la prueba de modelos)', 'informe 16/12'),
  ('icon',  '2026-11-28 06:00+00', 'es la corrida anterior guardada con la fecha de esta (comparada con la prueba de modelos)', 'informe 16/12'),
  ('icon',  '2026-12-04 00:00+00', 'es la corrida anterior guardada con la fecha de esta (comparada con la prueba de modelos)', 'informe 16/12'),
  ('icon',  '2026-12-05 18:00+00', 'es la corrida anterior guardada con la fecha de esta (comparada con la prueba de modelos)', 'informe 16/12'),
  ('icon',  '2026-12-07 12:00+00', 'distinta de lo que bajo la prueba de modelos (a medias)', 'informe 16/12'),
  ('ecmwf', '2026-11-30 18:00+00', 'distinta de lo que bajo la prueba de modelos (a medias)', 'informe 16/12'),
  ('ecmwf', '2026-12-01 12:00+00', 'distinta de lo que bajo la prueba de modelos (a medias)', 'informe 16/12'),
  ('ecmwf', '2026-12-01 18:00+00', 'distinta de lo que bajo la prueba de modelos (a medias)', 'informe 16/12'),
  ('ecmwf', '2026-12-02 06:00+00', 'distinta de lo que bajo la prueba de modelos (a medias)', 'informe 16/12'),
  ('ecmwf', '2026-12-02 12:00+00', 'distinta de lo que bajo la prueba de modelos (a medias)', 'informe 16/12'),
  ('ecmwf', '2026-12-04 00:00+00', 'es la corrida anterior guardada con la fecha de esta (comparada con la prueba de modelos)', 'informe 16/12'),
  ('ecmwf', '2026-12-06 00:00+00', 'distinta de lo que bajo la prueba de modelos (a medias)', 'informe 16/12'),
  ('ecmwf', '2026-12-11 00:00+00', 'distinta de lo que bajo la prueba de modelos (a medias)', 'informe 16/12'),
  ('ecmwf', '2026-11-25 12:00+00', 'igual a la corrida anterior (100 % de las horas +6 a +78 h)', 'informe 16/12'),
  ('ecmwf', '2026-11-30 06:00+00', 'a medias: 19 % de las horas iguales a la anterior (las normales, hasta 11 %); la prueba bajo lo mismo', 'informe 16/12'),
  ('ecmwf', '2026-12-13 12:00+00', 'igual a la corrida anterior (100 % de las horas +6 a +78 h)', 'informe 16/12'),
  ('ecmwf', '2026-12-15 06:00+00', 'igual a la corrida anterior (100 % de las horas +6 a +78 h)', 'informe 16/12'),
  ('gfs',   '2026-11-23 12:00+00', 'igual a la corrida anterior (100 % de las horas +6 a +78 h)', 'informe 16/12'),
  ('gfs',   '2026-12-08 18:00+00', 'igual a la corrida anterior (100 % de las horas +6 a +78 h)', 'informe 16/12'),
  ('gfs',   '2026-12-11 12:00+00', 'igual a la corrida anterior (100 % de las horas +6 a +78 h)', 'informe 16/12'),
  ('icon',  '2026-11-25 06:00+00', 'igual a la corrida anterior (100 % de las horas +6 a +78 h)', 'informe 16/12'),
  ('icon',  '2026-12-07 06:00+00', 'igual a la corrida anterior (100 % de las horas +6 a +78 h)', 'informe 16/12')
on conflict (modelo, corrida) do nothing;

-- 3) La cuenta diaria de errores de los modelos saltea las corridas que no se usan. (El recalculo de los dias
--    16/11-16/12 se hace aparte, despues del OK final, con copia de los numeros actuales.)
create or replace function interno.resumir_errores(p_dia date)
 returns integer
 language sql
 set search_path to ''
as $function$
with f as (
  select p.modelo, p.hora, p.viento_kn, p.rafaga_kn, p.dir_grados,
         case when p.hora - p.corrida < interval '24 hours' then '0-24'
              when p.hora - p.corrida < interval '48 hours' then '24-48'
              when p.hora - p.corrida < interval '72 hours' then '48-72'
              else '72-96' end as anticipacion
  from public.pronosticos p
  where (p.hora at time zone 'America/Montevideo')::date = p_dia
    and p.hora >= p.corrida and p.hora < p.corrida + interval '96 hours'
    and not exists (select 1 from public.corridas_no_usar n where n.modelo = p.modelo and n.corrida = p.corrida)
),
horas as (select distinct hora from f),
r as (
  select h.hora,
         avg(l.viento_kn) as v,
         max(l.rafaga_kn) as g,
         degrees(atan2(avg(sin(radians(l.dir_grados))), avg(cos(radians(l.dir_grados))))) as d
  from horas h
  join public.lecturas l
    on l.estacion = 'norden' and l.ts > h.hora - interval '30 minutes' and l.ts <= h.hora + interval '30 minutes'
  group by h.hora
),
-- El promedio es SIEMPRE de los 3 modelos: si en una hora falta alguno (por ejemplo, porque su corrida esta en
-- corridas_no_usar), esa hora no entra en el promedio (17/12/2026, pedido de Diego).
prom as (
  select 'promedio'::text as modelo, hora, anticipacion,
         avg(viento_kn) as viento_kn, avg(rafaga_kn) as rafaga_kn,
         degrees(atan2(avg(sin(radians(dir_grados))), avg(cos(radians(dir_grados))))) as dir_grados
  from f group by hora, anticipacion
  having count(distinct modelo) = 3
),
todos as (
  select modelo, hora, anticipacion, viento_kn, rafaga_kn, dir_grados from f
  union all select * from prom
),
e as (
  select t.modelo, t.anticipacion,
         t.viento_kn - r.v as e_viento,
         t.rafaga_kn - r.g as e_rafaga,
         case when r.v >= 3 then (((t.dir_grados - r.d + 540)::numeric % 360) - 180)::float8 end as e_dir
  from todos t join r using (hora)
),
filas as (
  select modelo, anticipacion, 'viento' as variable, e_viento as err from e
  union all select modelo, anticipacion, 'rafaga', e_rafaga from e
  union all select modelo, anticipacion, 'direccion', e_dir from e
),
ins as (
  insert into public.error_modelos (dia, modelo, anticipacion, variable, horas_comparadas, error_medio, error_abs_medio)
  select p_dia, modelo, anticipacion, variable, count(err), avg(err), avg(abs(err))
  from filas group by modelo, anticipacion, variable
  having count(err) > 0
  on conflict (dia, modelo, anticipacion, variable) do update
    set horas_comparadas = excluded.horas_comparadas,
        error_medio = excluded.error_medio,
        error_abs_medio = excluded.error_abs_medio
  returning 1
)
select count(*)::int from ins;
$function$;
