// Revision de la VISIBILIDAD (niebla), 17/12/2026. Mismo problema que el pronostico de viento: a veces se baja una
// corrida antes de que el proveedor termine de cargarla. Igual que revision.ts: se vuelve a bajar 1 h despues y, si
// cambio, se reemplaza entera (todo o nada, sin perder las horas ya guardadas que el proveedor ya no manda), hasta 4
// revisiones o hasta que salga la siguiente.
// DIFERENCIAS con el viento: (1) NO hay marca de "copia de la anterior": la visibilidad tiene un tope (24 km en GFS,
// ~60 km en ECMWF) y con cielo limpio muchas horas son iguales sin que la corrida sea copia. (2) Nada se marca "no se
// usa" (la visibilidad no entra en ninguna comparacion): si no se puede confirmar, queda la ultima bajada completa.
// En corridas_revision va con el nombre "vis_ecmwf" / "vis_gfs".
import { HASTA_H, inicioDe, MAX_REVISIONES, REVISAR_CADA_MS, REVISAR_PRONTO_MS } from "./revision.ts";

export type FilaVis = { modelo: string; corrida: string; hora: string; visibilidad_m: number | null; lat: number; lon: number };
export type TablasVis = { vis: string; rev: string };
export const TABLAS_VIS_REALES: TablasVis = { vis: "visibilidad", rev: "corridas_revision" };
export const TABLAS_VIS_PRUEBA: TablasVis = { vis: "visibilidad_prueba", rev: "corridas_revision_prueba" };
export type ModeloVis = { modelo: string; api: string; meta: string };
const H = 3600e3, IGUAL_M = 1;
const t = (s: string) => Date.parse(s);

// Completa: estan todas las horas con visibilidad desde la hora de la corrida (o las 00 UTC del dia bajado) hasta +78 h.
export function completaVis(filas: FilaVis[], corrida: string): boolean {
  if (!filas.length) return false;
  const horas = new Set(filas.filter((f) => f.visibilidad_m != null).map((f) => t(f.hora)));
  for (let x = inicioDe(filas, corrida); x <= t(corrida) + HASTA_H * H; x += H) if (!horas.has(x)) return false;
  return true;
}

// Horas distintas (mas de 1 m) en las horas que cubren las dos bajadas.
export function horasDistintasVis(guardadas: FilaVis[], nuevas: FilaVis[], corrida: string): number {
  if (!guardadas.length || !nuevas.length) return Math.max(guardadas.length, nuevas.length);
  const g = new Map(guardadas.map((f) => [t(f.hora), f.visibilidad_m]));
  const nv = new Map(nuevas.map((f) => [t(f.hora), f.visibilidad_m]));
  const desde = Math.max(inicioDe(guardadas, corrida), inicioDe(nuevas, corrida));
  const hasta = Math.min(Math.max(...g.keys()), Math.max(...nv.keys()));
  let n = 0;
  for (let x = desde; x <= hasta; x += H) {
    const a = g.get(x), b = nv.get(x);
    if (a === undefined && b === undefined) continue;
    if (a == null || b == null) { if ((a == null) !== (b == null)) n++; continue; }
    if (Math.abs(a - b) > IGUAL_M) n++;
  }
  return n;
}

export type DecisionVis = { reemplazar: boolean; resultado: string; estado: "revisando" | "estable"; nota?: string };
export function decidirVis(r: { revisiones: number }, guardadas: FilaVis[], bajada: FilaVis[] | null, corrida: string): DecisionVis {
  const n = r.revisiones + 1, ultima = n >= MAX_REVISIONES;
  const seguir = (resultado: string, nota: string): DecisionVis =>
    ultima ? { reemplazar: false, resultado, estado: "estable", nota } : { reemplazar: false, resultado, estado: "revisando" };
  if (!bajada) return seguir("fallo la bajada", `no se pudo volver a bajar en ${n} intentos: queda lo guardado`);
  if (!completaVis(bajada, corrida)) return seguir("incompleta", `seguia incompleta despues de ${n} revisiones: queda lo guardado`);
  const dist = horasDistintasVis(guardadas, bajada, corrida);
  if (dist > 0) return { reemplazar: true, resultado: `cambio (${dist} horas): reemplazada`, ...(ultima ? { estado: "estable", nota: `cambio en la revision ${n} (la ultima): queda la mas nueva` } : { estado: "revisando" }) };
  return { reemplazar: false, resultado: "sin cambios: queda", estado: "estable" };
}

// ---------- base de datos ----------
// deno-lint-ignore no-explicit-any
type Sql = any;
type Traer = (url: string) => Promise<Response>;
const clave = (m: ModeloVis) => `vis_${m.modelo}`;

async function metaVis(traer: Traer, base: string, m: ModeloVis) {
  const rm = await traer(`${base}/data/${m.meta}/static/meta.json`);
  const meta = rm.ok ? await rm.json() : null;
  if (!Number.isFinite(meta?.last_run_initialisation_time)) throw new Error(`no pude leer la hora de corrida (HTTP ${rm.status})`);
  const mod = Number.isFinite(meta.last_run_modification_time) ? meta.last_run_modification_time : meta.last_run_availability_time;
  return { corrida: new Date(meta.last_run_initialisation_time * 1000).toISOString(), modificada: Number.isFinite(mod) ? new Date(mod * 1000).toISOString() : null };
}
async function bajarVis(traer: Traer, base: string, m: ModeloVis, corrida: string, lat: number, lon: number): Promise<FilaVis[]> {
  const j = await (await traer(`${base}/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=visibility&models=${m.api}&timezone=GMT&forecast_days=5`)).json();
  if (j.error || !j.hourly?.visibility) throw new Error(j.reason ?? "respuesta sin datos");
  return j.hourly.time.map((tt: string, i: number) => ({
    modelo: m.modelo, corrida, hora: new Date(tt + "Z").toISOString(), visibilidad_m: j.hourly.visibility[i], lat, lon,
  })).filter((f: FilaVis) => f.visibilidad_m !== null);
}
const leerVis = (sql: Sql, T: TablasVis, modelo: string, corrida: string, lat: number, lon: number): Promise<FilaVis[]> =>
  sql`select modelo, corrida, hora, visibilidad_m, lat, lon from ${sql(T.vis)} where modelo = ${modelo} and corrida = ${corrida} and lat = ${lat} and lon = ${lon} order by hora`
    .then((rs: FilaVis[]) => rs.map((r) => ({ ...r, corrida: new Date(r.corrida).toISOString(), hora: new Date(r.hora).toISOString() })));

// Todo o nada, desde la primera hora que trae lo nuevo (las horas de antes quedan). guardado_en = cuando llegaron los datos buenos.
async function reemplazarVis(sql: Sql, T: TablasVis, filas: FilaVis[]) {
  const f0 = filas[0];
  const desde = filas.reduce((m, f) => (f.hora < m ? f.hora : m), f0.hora);
  await sql.begin(async (tx: Sql) => {
    await tx`delete from ${tx(T.vis)} where modelo = ${f0.modelo} and corrida = ${f0.corrida} and lat = ${f0.lat} and lon = ${f0.lon} and hora >= ${desde}`;
    await tx`insert into ${tx(T.vis)} ${tx(filas.map((f) => ({ ...f, guardado_en: new Date().toISOString() })))}`;
  });
}

export async function pasoVis(sql: Sql, T: TablasVis, m: ModeloVis, lat: number, lon: number, traer: Traer, base: string): Promise<string> {
  const { corrida, modificada } = await metaVis(traer, base, m);
  const ahora = new Date(), k = clave(m), out: string[] = [];
  // 1. Las que quedaron "revisando" y ya salio otra: quedan como estan.
  const viejas = await sql`update ${sql(T.rev)} set estado = 'estable', cerrada_en = now(), nota = 'salio la siguiente: queda como estaba'
    where modelo = ${k} and estado = 'revisando' and corrida < ${corrida} returning corrida`;
  for (const v of viejas) out.push(`${new Date(v.corrida).toISOString().slice(5, 13)}: cerrada`);

  const guardadas = await leerVis(sql, T, m.modelo, corrida, lat, lon);
  // 2. Corrida nueva: se guarda como hoy y queda en revision.
  if (!guardadas.length) {
    const filas = await bajarVis(traer, base, m, corrida, lat, lon);
    if (!filas.length) throw new Error("el modelo no trajo visibilidad");
    if ((await metaVis(traer, base, m)).corrida !== corrida) { out.push(`salio otra corrida mientras bajaba ${corrida}: se espera la proxima pasada`); return out.join(" | "); }
    await sql`insert into ${sql(T.vis)} ${sql(filas)} on conflict do nothing`;
    const inc = !completaVis(filas, corrida);
    await sql`insert into ${sql(T.rev)} (modelo, corrida, primera_bajada, datos_buenos_en, modificada, revisiones, reemplazos, proxima, estado, ultimo)
      values (${k}, ${corrida}, now(), now(), ${modificada}, 0, 0, ${new Date(ahora.getTime() + (inc ? REVISAR_PRONTO_MS : REVISAR_CADA_MS)).toISOString()}, 'revisando',
        ${inc ? "primera bajada: incompleta" : "primera bajada"})
      on conflict (modelo, corrida) do nothing`;
    out.push(`nueva corrida ${corrida}: ${filas.length} horas${inc ? " · OJO incompleta: se revisa en 15 min" : ""}`);
    return out.join(" | ");
  }
  // 3. Ya guardada: ¿toca revisarla?
  const [r] = await sql`select * from ${sql(T.rev)} where modelo = ${k} and corrida = ${corrida}`;
  if (!r) { out.push(`sin novedad (${corrida})`); return out.join(" | "); }
  if (r.estado !== "revisando") { out.push(`sin novedad (${corrida}, ${r.estado})`); return out.join(" | "); }
  const ms = (x: unknown) => new Date(x as string).getTime();
  const modifico = !!(modificada && r.modificada && ms(modificada) > ms(r.modificada));
  if (!modifico && ms(r.proxima) > ahora.getTime()) { out.push(`sin novedad (${corrida}, revision ${r.revisiones + 1} a las ${new Date(r.proxima).toISOString().slice(11, 16)} UTC)`); return out.join(" | "); }
  let bajada: FilaVis[] | null = null;
  try {
    const b = await bajarVis(traer, base, m, corrida, lat, lon);
    bajada = (await metaVis(traer, base, m)).corrida === corrida ? b : null;
  } catch { bajada = null; }
  const d = decidirVis(r, guardadas, bajada, corrida);
  if (d.reemplazar && bajada) await reemplazarVis(sql, T, bajada);
  await sql`update ${sql(T.rev)} set revisiones = revisiones + 1, ultima_revision = now(), ultimo = ${d.resultado}, estado = ${d.estado},
      reemplazos = reemplazos + ${d.reemplazar ? 1 : 0}, datos_buenos_en = ${d.reemplazar ? sql`now()` : sql`datos_buenos_en`},
      modificada = ${modificada ?? r.modificada}, proxima = ${new Date(ahora.getTime() + REVISAR_CADA_MS).toISOString()},
      cerrada_en = ${d.estado === "revisando" ? null : sql`now()`}, nota = ${d.nota ?? null}
    where modelo = ${k} and corrida = ${corrida}`;
  out.push(`revision ${r.revisiones + 1}/${MAX_REVISIONES} de ${corrida}${modifico ? " (el proveedor la modifico)" : ""}: ${d.resultado}${d.estado !== "revisando" ? ` → ${d.estado}` : ""}`);
  return out.join(" | ");
}
