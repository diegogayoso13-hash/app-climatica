-- Tablas de PRUEBA para la copia "recolectar_prueba" (revision de corridas, 16/12/2026).
-- Cerradas al publico (RLS sin politicas + sin permisos para anon/authenticated). Se borran al terminar la prueba (con OK).
create table if not exists public.pronosticos_prueba (like public.pronosticos including all);

create table if not exists public.corridas_revision_prueba (
  modelo text not null, corrida timestamptz not null,
  primera_bajada timestamptz not null, datos_buenos_en timestamptz not null, modificada timestamptz,
  revisiones int not null default 0, reemplazos int not null default 0, proxima timestamptz,
  estado text not null check (estado in ('revisando', 'estable', 'no_se_usa')),
  ultimo text, parte_igual real, ultima_revision timestamptz, cerrada_en timestamptz, nota text,
  primary key (modelo, corrida)
);

create table if not exists public.corridas_no_usar_prueba (
  modelo text not null, corrida timestamptz not null, motivo text not null, origen text not null,
  marcado_en timestamptz not null default now(), primary key (modelo, corrida)
);

create table if not exists public.recolectar_prueba_registro (
  id bigserial primary key, en timestamptz not null default now(), resumen jsonb not null
);

alter table public.pronosticos_prueba enable row level security;
alter table public.corridas_revision_prueba enable row level security;
alter table public.corridas_no_usar_prueba enable row level security;
alter table public.recolectar_prueba_registro enable row level security;
revoke all on public.pronosticos_prueba, public.corridas_revision_prueba, public.corridas_no_usar_prueba, public.recolectar_prueba_registro from anon, authenticated;
revoke all on sequence public.recolectar_prueba_registro_id_seq from anon, authenticated;
