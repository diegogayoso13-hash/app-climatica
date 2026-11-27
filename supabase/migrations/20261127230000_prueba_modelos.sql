-- Prueba de modelos (27/11/2026, 14 dias): robot aparte "prueba_modelos" que guarda el pronostico de viento de otros
-- modelos/puntos de Open-Meteo (ICON con cell_selection=sea, ECMWF 9 km, ...) para compararlos contra Norden.
-- NO se muestra en la app. Tablas CERRADAS al publico (sin permisos para anon/authenticated + RLS sin politicas).

create table if not exists public.prueba_modelos_pron (
  modelo      text        not null,               -- nombre de la variante (ej. icon_sea, ecmwf_9km)
  corrida     timestamptz not null,               -- hora de la corrida del modelo
  hora        timestamptz not null,               -- hora pronosticada
  viento_kn   real,
  rafaga_kn   real,
  dir_grados  real,
  lat         real,                               -- punto de la grilla que devolvio Open-Meteo
  lon         real,
  guardado_en timestamptz not null default now(),
  primary key (modelo, corrida, hora)
);

-- Configuracion y estado de la prueba (una sola fila). Aca y no en estado_fuentes para que no aparezca en la app.
create table if not exists public.prueba_modelos_estado (
  id          int primary key default 1 check (id = 1),
  inicio      timestamptz not null,
  fin         timestamptz not null,
  modelos     jsonb       not null,               -- [{ modelo, api, meta, cell }]
  ultimo_ok   timestamptz,
  ultimo_error timestamptz,
  mensaje_error text,
  detalle     jsonb
);

alter table public.prueba_modelos_pron enable row level security;
alter table public.prueba_modelos_estado enable row level security;
revoke all on public.prueba_modelos_pron, public.prueba_modelos_estado from anon, authenticated, public;

insert into public.prueba_modelos_estado (id, inicio, fin, modelos) values (1, now(), now() + interval '14 days',
  '[{"modelo":"icon_sea","api":"icon_global","meta":"dwd_icon","cell":"sea"},
    {"modelo":"ecmwf_9km","api":"ecmwf_ifs","meta":"ecmwf_ifs","cell":"sea"}]'::jsonb)
on conflict (id) do nothing;

-- 27/11/2026 19:3x (aprobado): se suma el Met Office global de 10 km (punto en el agua a ~4 km de Norden).
update public.prueba_modelos_estado
set modelos = modelos || '[{"modelo":"ukmo_10km","api":"ukmo_global_deterministic_10km","meta":"ukmo_global_deterministic_10km","cell":"sea"}]'::jsonb
where id = 1 and not modelos @> '[{"modelo":"ukmo_10km"}]'::jsonb;
