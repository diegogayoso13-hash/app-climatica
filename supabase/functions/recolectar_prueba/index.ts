// Copia de prueba de la revision de corridas (16/12/2026) y de la visibilidad (18/12/2026). Hace SOLO la parte de
// Open-Meteo y la de visibilidad del robot "recolectar", con el mismo codigo (corridas.ts, revision.ts y
// visibilidad.ts, copiados tal cual al subirla), pero escribe en tablas de prueba: pronosticos_prueba,
// visibilidad_prueba, corridas_revision_prueba y corridas_no_usar_prueba. No toca nada de lo que usa la app.
// Cada pasada queda anotada en recolectar_prueba_registro.
import postgres from "npm:postgres@3.4.5";
import { type Modelo, pasoModelo } from "./corridas.ts";
import { TABLAS_PRUEBA } from "./revision.ts";
import { pasoVis, TABLAS_VIS_PRUEBA } from "./visibilidad.ts";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1 });
const MODELOS: Modelo[] = [
  { modelo: "ecmwf", api: "ecmwf_ifs", meta: "ecmwf_ifs", cell: "sea" },
  { modelo: "gfs", api: "gfs_global", meta: "ncep_gfs025" },
  { modelo: "icon", api: "icon_global", meta: "dwd_icon", cell: "sea" },
];
const MODELOS_VIS = [
  { modelo: "ecmwf", api: "ecmwf_ifs", meta: "ecmwf_ifs" },
  { modelo: "gfs", api: "gfs_global", meta: "ncep_gfs025" },
];
const traer = async (url: string) => {
  try { return await fetch(url, { signal: AbortSignal.timeout(30000) }); }
  catch (e) { throw new Error(`Open-Meteo no responde (${e instanceof Error ? e.name : "sin conexión"})`); }
};

Deno.serve(async (req) => {
  const [s] = await sql`select decrypted_secret from vault.decrypted_secrets where name = 'token_robot'`;
  if (!s || req.headers.get("x-token-robot") !== s.decrypted_secret) return new Response("no autorizado", { status: 401 });
  const [cfg] = await sql`select valor from public.configuracion where clave = 'punto_pronostico'`;
  const { lat, lon } = cfg.valor;
  const resumen: Record<string, string> = {};
  for (const m of MODELOS) {
    try { resumen[m.modelo] = await pasoModelo(sql, TABLAS_PRUEBA, m, lat, lon); }
    catch (e) { resumen[m.modelo] = `error: ${e instanceof Error ? e.message : e}`; }
  }
  for (const m of MODELOS_VIS) {
    try { resumen[`vis_${m.modelo}`] = await pasoVis(sql, TABLAS_VIS_PRUEBA, m, lat, lon, traer, "https://api.open-meteo.com"); }
    catch (e) { resumen[`vis_${m.modelo}`] = `error: ${e instanceof Error ? e.message : e}`; }
  }
  await sql`insert into public.recolectar_prueba_registro (resumen) values (${sql.json(resumen)})`;
  return new Response(JSON.stringify(resumen, null, 1), { headers: { "Content-Type": "application/json" } });
});
