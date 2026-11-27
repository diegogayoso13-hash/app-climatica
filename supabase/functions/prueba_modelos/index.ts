// Funcion "prueba_modelos" (prueba de 14 dias, NO se muestra en la app). Cada hora, para cada variante de la lista
// (tabla prueba_modelos_estado), mira si Open-Meteo tiene una corrida nueva y, si la tiene, guarda las primeras 48 h
// de viento, rafaga y direccion a 10 m en prueba_modelos_pron. Pide con cell_selection (ej. "sea": punto en el agua).
// No toca ninguna tabla de la app. Al pasar la fecha "fin" se apaga sola (borra su programacion del cron).
// Con ?prueba=1 hace lo mismo sin anotar el estado (para probarla a mano).
import postgres from "npm:postgres@3.4.5";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1 });
const CRON = "prueba-modelos-cada-hora";
const PUNTO = { lat: -34.6286, lon: -57.925 }; // Pilote Norden (mismo punto que el pronostico de la app)
const HORAS = 48;
type Variante = { modelo: string; api: string; meta: string; cell: string };
const ok = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: { "Content-Type": "application/json" } });
const traer = (url: string) => fetch(url, { headers: { "User-Agent": "tu-faro-prueba-modelos" }, signal: AbortSignal.timeout(30000) });

async function variante(v: Variante) {
  const rm = await traer(`https://api.open-meteo.com/data/${v.meta}/static/meta.json`);
  const meta = rm.ok ? await rm.json() : null;
  if (!Number.isFinite(meta?.last_run_initialisation_time)) throw new Error(`no pude leer la hora de corrida (HTTP ${rm.status})`);
  const corrida = new Date(meta.last_run_initialisation_time * 1000);
  const [ya] = await sql`select 1 from public.prueba_modelos_pron where modelo = ${v.modelo} and corrida = ${corrida} limit 1`;
  if (ya) return `sin novedad (${corrida.toISOString()})`;
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${PUNTO.lat}&longitude=${PUNTO.lon}` +
    `&hourly=wind_speed_10m,wind_gusts_10m,wind_direction_10m&models=${v.api}&cell_selection=${v.cell}` +
    `&wind_speed_unit=kn&timezone=GMT&forecast_days=3`;
  const j = await (await traer(url)).json();
  if (j.error || !j.hourly) throw new Error(j.reason ?? "respuesta sin datos");
  const h = j.hourly, desde = corrida.getTime(), hasta = desde + HORAS * 3600e3;
  const filas = h.time.map((t: string, i: number) => ({ modelo: v.modelo, corrida, hora: new Date(t + "Z"),
    viento_kn: h.wind_speed_10m[i], rafaga_kn: h.wind_gusts_10m?.[i] ?? null, dir_grados: h.wind_direction_10m[i], lat: j.latitude, lon: j.longitude }))
    .filter((f: any) => f.viento_kn !== null && f.hora.getTime() >= desde && f.hora.getTime() < hasta);
  if (!filas.length) throw new Error("la corrida no trajo horas");
  await sql`insert into public.prueba_modelos_pron ${sql(filas)} on conflict do nothing`;
  return `nueva corrida ${corrida.toISOString()}: ${filas.length} horas · punto ${j.latitude}, ${j.longitude}`;
}

Deno.serve(async (req) => {
  const [s] = await sql`select decrypted_secret from vault.decrypted_secrets where name = 'token_robot'`;
  if (!s || req.headers.get("x-token-robot") !== s.decrypted_secret) return new Response("no autorizado", { status: 401 });
  const prueba = new URL(req.url).searchParams.get("prueba") === "1";
  const [cfg] = await sql`select inicio, fin, modelos, detalle from public.prueba_modelos_estado where id = 1`;
  if (!cfg) return ok({ error: "sin configuracion" }, 500);
  const ahora = new Date();
  if (ahora > new Date(cfg.fin)) { // terminada: se apaga sola
    try { await sql`select cron.unschedule(${CRON})`; } catch { /* ya estaba apagada */ }
    if (!prueba) await sql`update public.prueba_modelos_estado set detalle = ${sql.json({ ...(cfg.detalle ?? {}), terminado: true, terminado_en: ahora.toISOString() })} where id = 1`;
    return ok({ terminado: true });
  }
  const resultado: Record<string, string> = {}, errores: string[] = [];
  for (const v of cfg.modelos as Variante[]) {
    try { resultado[v.modelo] = await variante(v); }
    catch (e) { const m = e instanceof Error ? e.message : String(e); resultado[v.modelo] = "error: " + m; errores.push(`${v.modelo}: ${m}`); }
  }
  if (!prueba) {
    if (errores.length === (cfg.modelos as Variante[]).length)
      await sql`update public.prueba_modelos_estado set ultimo_error = now(), mensaje_error = ${errores.join(" | ")} where id = 1`;
    else await sql`update public.prueba_modelos_estado set ultimo_ok = now(), detalle = ${sql.json({ ...resultado, errores: errores.length ? errores.join(" | ") : undefined })} where id = 1`;
  }
  return ok({ prueba, ...resultado });
});
