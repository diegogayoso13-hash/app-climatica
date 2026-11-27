-- v28 (27/11/2026): avisos que se vuelven a anotar solos + como maximo 1 aviso de pausa cada 3 h.
-- Solo AGREGA cosas: el robot de avisos anterior (v26/v27) las ignora. No borra ni cambia datos existentes
-- (salvo llenar la columna nueva). Aplicada en Supabase con apply_migration (corre entera en una transaccion).

-- 1. Cuando se le mando a cada celular el ultimo aviso de pausa (el robot no manda otro hasta 3 h despues).
alter table public.avisos_celulares add column if not exists ultima_pausa timestamptz;
comment on column public.avisos_celulares.ultima_pausa is 'v28: cuando se le mando el ultimo aviso de pausa (maximo 1 cada 3 h)';

-- 2. Dos tipos de renglon nuevos en el registro de 30 dias: "reanotado" (se volvio a anotar sola) y "permiso"
--    (el celular saco el permiso de notificaciones). La regla se reemplaza en UNA sola orden: nunca queda sin regla.
alter table public.avisos_registro
  drop constraint avisos_registro_evento_check,
  add constraint avisos_registro_evento_check check (evento = any (array['alta', 'actualizar', 'baja_usuario', 'baja_servicio', 'aviso', 'reanotado', 'permiso']));

-- 3. Los celulares activos arrancan con la hora de su ultimo aviso de pausa (asi el limite de 3 h vale desde ya).
update public.avisos_celulares c set ultima_pausa = r.en
from (select celular, max(en) as en from public.avisos_registro where evento = 'aviso' and tipo = 'pausa' group by celular) r
where left(c.id::text, 8) = r.celular and c.baja_en is null and c.ultima_pausa is null;

-- Las tablas de avisos siguen cerradas al publico: no se da ningun permiso a anon/authenticated y RLS sigue prendido.
