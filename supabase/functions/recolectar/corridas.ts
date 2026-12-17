// Bajar, guardar y revisar las corridas de un modelo (Open-Meteo). Lo usan "recolectar" y su copia de prueba
// "recolectar_prueba" (que escribe en tablas *_prueba). La logica de que hacer esta en revision.ts.
import { cerrarPorSiguiente, completa, decidir, esCopia, type Fila, MAX_REVISIONES, parteIgual, REVISAR_CADA_MS, REVISAR_PRONTO_MS, type Tablas } from "./revision.ts";

export type Modelo = { modelo: string; api: string; meta: string; cell?: string };
// deno-lint-ignore no-explicit-any
type Sql = any;

export async function metaDe(m: Modelo) {
  const rm = await fetch(`https://api.open-meteo.com/data/${m.meta}/static/meta.json`, { signal: AbortSignal.timeout(30000) });
  const meta = rm.ok ? await rm.json() : null;
  if (!Number.isFinite(meta?.last_run_initialisation_time)) throw new Error(`no pude leer la hora de corrida (HTTP ${rm.status})`);
  const mod = Number.isFinite(meta.last_run_modification_time) ? meta.last_run_modification_time : meta.last_run_availability_time;
  return { corrida: new Date(meta.last_run_initialisation_time * 1000).toISOString(), modificada: Number.isFinite(mod) ? new Date(mod * 1000).toISOString() : null };
}

// Baja la ultima corrida del modelo (el proveedor solo da la ultima). Quien la llama confirma despues, con metaDe,
// que la corrida no cambio mientras tanto, para no guardar con una fecha los numeros de otra.
export async function bajar(m: Modelo, corrida: string, lat: number, lon: number): Promise<{ filas: Fila[]; punto: string }> {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&hourly=wind_speed_10m,wind_gusts_10m,wind_direction_10m,precipitation,weather_code,cape` +
    `&models=${m.api}${m.cell ? `&cell_selection=${m.cell}` : ""}&wind_speed_unit=kn&timezone=GMT&forecast_days=6`;
  const j = await (await fetch(url, { signal: AbortSignal.timeout(30000) })).json();
  if (j.error || !j.hourly) throw new Error(j.reason ?? "respuesta sin datos");
  const h = j.hourly;
  const filas: Fila[] = h.time.map((tt: string, i: number) => ({
    modelo: m.modelo, corrida, hora: new Date(tt + "Z").toISOString(),
    viento_kn: h.wind_speed_10m[i], rafaga_kn: h.wind_gusts_10m[i], dir_grados: h.wind_direction_10m[i],
    lluvia_mm: h.precipitation[i], codigo_tiempo: h.weather_code[i], cape: h.cape[i], lat, lon,
  })).filter((f: Fila) => f.viento_kn !== null);
  return { filas, punto: `${j.latitude}, ${j.longitude}` };
}

const COLS = "modelo, corrida, hora, viento_kn, rafaga_kn, dir_grados, lluvia_mm, codigo_tiempo, cape, lat, lon";
const leer = (sql: Sql, T: Tablas, modelo: string, corrida: string, lat: number, lon: number): Promise<Fila[]> =>
  sql`select ${sql.unsafe(COLS)} from ${sql(T.pron)} where modelo = ${modelo} and corrida = ${corrida} and lat = ${lat} and lon = ${lon} order by hora`
    .then((rs: Fila[]) => rs.map((r) => ({ ...r, corrida: new Date(r.corrida).toISOString(), hora: new Date(r.hora).toISOString() })));
const anteriorDe = async (sql: Sql, T: Tablas, modelo: string, corrida: string, lat: number, lon: number) => {
  const [a] = await sql`select max(corrida) as c from ${sql(T.pron)} where modelo = ${modelo} and corrida < ${corrida} and lat = ${lat} and lon = ${lon}`;
  return a?.c ? leer(sql, T, modelo, new Date(a.c).toISOString(), lat, lon) : [];
};

// Todo o nada: se borran las filas de esa corrida (desde la primera hora que trae lo nuevo: las horas de antes, que el
// proveedor ya no entrega si paso la medianoche UTC, quedan como estaban) y se ponen las nuevas en una sola operacion.
// disponible_en = ahora: la hora en que llegaron los datos buenos (asi las comparaciones no creen que los teniamos antes).
async function reemplazar(sql: Sql, T: Tablas, filas: Fila[]) {
  const f0 = filas[0];
  const desde = filas.reduce((m, f) => (f.hora < m ? f.hora : m), f0.hora);
  await sql.begin(async (tx: Sql) => {
    await tx`delete from ${tx(T.pron)} where modelo = ${f0.modelo} and corrida = ${f0.corrida} and lat = ${f0.lat} and lon = ${f0.lon} and hora >= ${desde}`;
    await tx`insert into ${tx(T.pron)} ${tx(filas.map((f) => ({ ...f, disponible_en: new Date().toISOString() })))}`;
  });
}

const marcar = (sql: Sql, T: Tablas, modelo: string, corrida: string, motivo: string) =>
  sql`insert into ${sql(T.noUsar)} (modelo, corrida, motivo, origen) values (${modelo}, ${corrida}, ${motivo}, 'robot')
    on conflict (modelo, corrida) do nothing`;

// Un paso para un modelo: guardar la corrida nueva o revisar la que esta en revision. Devuelve una linea de resumen.
export async function pasoModelo(sql: Sql, T: Tablas, m: Modelo, lat: number, lon: number): Promise<string> {
  const { corrida, modificada } = await metaDe(m);
  const ahora = new Date();
  const out: string[] = [];

  // 1. Corridas viejas que quedaron "revisando" y ya no se pueden volver a bajar (salio otra): se cierran.
  const pendientesViejas = await sql`select corrida, revisiones, ultimo from ${sql(T.rev)} where modelo = ${m.modelo} and estado = 'revisando' and corrida < ${corrida}`;
  for (const r of pendientesViejas) {
    const c = new Date(r.corrida).toISOString();
    const guardadas = await leer(sql, T, m.modelo, c, lat, lon);
    const d = cerrarPorSiguiente(r, guardadas, await anteriorDe(sql, T, m.modelo, c, lat, lon), c);
    await sql`update ${sql(T.rev)} set estado = ${d.estado}, cerrada_en = now(), nota = ${d.motivo ?? "salio la siguiente: queda como estaba"} where modelo = ${m.modelo} and corrida = ${c}`;
    if (d.estado === "no_se_usa") await marcar(sql, T, m.modelo, c, d.motivo!);
    out.push(`${c.slice(5, 13)}: cerrada (${d.estado})`);
  }

  const guardadas = await leer(sql, T, m.modelo, corrida, lat, lon);
  // 2. Corrida nueva: se guarda como hoy (la app nunca se queda sin pronostico) y queda en revision.
  if (!guardadas.length) {
    const { filas, punto } = await bajar(m, corrida, lat, lon);
    if (!filas.length) throw new Error("la corrida vino sin datos");
    if ((await metaDe(m)).corrida !== corrida) { out.push(`salio otra corrida mientras bajaba ${corrida}: se espera la proxima pasada`); return out.join(" | "); }
    const anteriores = await anteriorDe(sql, T, m.modelo, corrida, lat, lon);
    const inc = !completa(filas, corrida), copia = esCopia(filas, anteriores, corrida);
    const pi = parteIgual(filas, anteriores, corrida);
    await sql`insert into ${sql(T.pron)} ${sql(filas)} on conflict do nothing`;
    const sosp = inc ? "incompleta" : copia ? "igual a la anterior" : null;
    await sql`insert into ${sql(T.rev)} (modelo, corrida, primera_bajada, datos_buenos_en, modificada, revisiones, reemplazos, proxima, estado, ultimo, parte_igual)
      values (${m.modelo}, ${corrida}, now(), now(), ${modificada}, 0, 0, ${new Date(ahora.getTime() + (sosp ? REVISAR_PRONTO_MS : REVISAR_CADA_MS)).toISOString()}, 'revisando',
        ${sosp ? `primera bajada: ${sosp}` : "primera bajada"}, ${pi})
      on conflict (modelo, corrida) do nothing`;
    out.push(`nueva corrida ${corrida}: ${filas.length} horas · punto ${punto}${sosp ? ` · OJO ${sosp}: se revisa en 15 min` : ""}`);
    return out.join(" | ");
  }

  // 3. Corrida ya guardada: ¿toca revisarla? (paso la hora, o el proveedor avisa que la modifico)
  const [r] = await sql`select * from ${sql(T.rev)} where modelo = ${m.modelo} and corrida = ${corrida}`;
  if (!r) { out.push(`sin novedad (${corrida})`); return out.join(" | "); } // guardada antes de la revision: no se toca
  if (r.estado !== "revisando") { out.push(`sin novedad (${corrida}, ${r.estado})`); return out.join(" | "); }
  const ms = (x: unknown) => new Date(x as string).getTime();
  const modifico = !!(modificada && r.modificada && ms(modificada) > ms(r.modificada));
  if (!modifico && ms(r.proxima) > ahora.getTime()) { out.push(`sin novedad (${corrida}, revision ${r.revisiones + 1} a las ${new Date(r.proxima).toISOString().slice(11, 16)} UTC)`); return out.join(" | "); }

  let bajada: Fila[] | null = null;
  try {
    // Si justo salio otra corrida mientras tanto, lo que se baje seria de la otra: no se usa.
    const b = await bajar(m, corrida, lat, lon);
    const otra = await metaDe(m);
    bajada = otra.corrida === corrida ? b.filas : null;
  } catch { bajada = null; }
  const anteriores = await anteriorDe(sql, T, m.modelo, corrida, lat, lon);
  const d = decidir({ revisiones: r.revisiones, ultimo: r.ultimo }, guardadas, bajada, anteriores, corrida);
  if (d.reemplazar && bajada) await reemplazar(sql, T, bajada);
  const pi = parteIgual(d.reemplazar && bajada ? bajada : guardadas, anteriores, corrida);
  await sql`update ${sql(T.rev)} set revisiones = revisiones + 1, ultima_revision = now(), ultimo = ${d.resultado}, estado = ${d.estado},
      reemplazos = reemplazos + ${d.reemplazar ? 1 : 0}, datos_buenos_en = ${d.reemplazar ? sql`now()` : sql`datos_buenos_en`},
      modificada = ${modificada ?? r.modificada}, parte_igual = ${pi},
      proxima = ${new Date(ahora.getTime() + REVISAR_CADA_MS).toISOString()},
      cerrada_en = ${d.estado === "revisando" ? null : sql`now()`}, nota = ${d.motivo ?? null}
    where modelo = ${m.modelo} and corrida = ${corrida}`;
  if (d.estado === "no_se_usa") await marcar(sql, T, m.modelo, corrida, d.motivo!);
  out.push(`revision ${r.revisiones + 1}/${MAX_REVISIONES} de ${corrida}${modifico ? " (el proveedor la modifico)" : ""}: ${d.resultado}${d.estado !== "revisando" ? ` → ${d.estado}` : ""}`);
  return out.join(" | ");
}
