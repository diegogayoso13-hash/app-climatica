-- Tabla de PRUEBA para la revision de la visibilidad en la copia "recolectar_prueba" (18/12/2026).
-- Cerrada al publico. Se borra junto con las demas tablas de prueba (con OK).
create table if not exists public.visibilidad_prueba (like public.visibilidad including all);
alter table public.visibilidad_prueba enable row level security;
revoke all on public.visibilidad_prueba from anon, authenticated;
