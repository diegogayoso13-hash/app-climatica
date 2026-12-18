// Revision de corridas (16/12/2026). El proveedor (Open-Meteo) a veces avisa que salio una corrida nueva antes de
// terminar de cargarla: si la bajamos en ese momento, quedan los numeros de la corrida anterior (o una mezcla) con
// la fecha de la nueva, y como el robot no la volvia a bajar, la app mostraba pronostico viejo 6 h.
// Ahora: cada corrida se vuelve a bajar 1 h despues (o antes si el proveedor avisa que la modifico) y, si cambio,
// se reemplaza ENTERA (todo o nada) anotando la hora en que llegaron los datos buenos. Hasta 4 revisiones o hasta
// que salga la siguiente; si al final sigue mal, pasa a "no se usa" (solo para las comparaciones: los datos quedan).
// Este archivo es el mismo para el robot "recolectar" y para su copia de prueba "recolectar_prueba".

export type Fila = {
  modelo: string; corrida: string; hora: string; viento_kn: number | null; rafaga_kn: number | null; dir_grados: number | null;
  lluvia_mm: number | null; codigo_tiempo: number | null; cape: number | null; lat: number; lon: number;
};
export type Tablas = { pron: string; rev: string; noUsar: string };
export const TABLAS_REALES: Tablas = { pron: "pronosticos", rev: "corridas_revision", noUsar: "corridas_no_usar" };
export const TABLAS_PRUEBA: Tablas = { pron: "pronosticos_prueba", rev: "corridas_revision_prueba", noUsar: "corridas_no_usar_prueba" };

const H = 3600e3;
export const REVISAR_CADA_MS = 1 * H;        // vuelve a bajar 1 h despues
export const REVISAR_PRONTO_MS = 15 * 60e3;  // si la primera bajada ya vino sospechosa: a los 15 min
export const MAX_REVISIONES = 4;             // como mucho 4 revisiones (unas 4 h)
// Horas que se miran para decidir: de +6 h a +78 h desde la hora de la corrida. Todas las corridas de los tres
// modelos llegan hasta ahi (las de ICON de 06 y 18 h y las de ECMWF de 06 y 18 h son mas cortas, y el proveedor
// completa el final con la corrida anterior: eso es normal y no se mira).
export const DESDE_H = 6, HASTA_H = 78;
// "Copia de la anterior": la mitad o mas de esas horas con el mismo viento (diferencia menor a 0,05 kn).
// Con los datos del 16/11 al 16/12: las corridas normales repiten como mucho el 11 % de las horas (GFS 8 %,
// ICON 11 %); las copias, el 100 %. Las que quedaron a medias (16-26 %) no se marcan por esto: se detectan
// porque al volver a bajarlas cambian.
export const COPIA_SI = 0.5;
const IGUAL_KN = 0.05;

const t = (s: string) => Date.parse(s);
const enVentana = (f: { hora: string }, corrida: string) => {
  const d = (t(f.hora) - t(corrida)) / H;
  return d >= DESDE_H && d <= HASTA_H;
};

// El proveedor entrega desde las 00 UTC del dia en que se pide. Si una corrida de las 18 UTC se baja pasada la
// medianoche UTC, ya no vienen sus primeras horas: eso es normal (no es "incompleta"). Se mira desde ahi.
const DIA = 24 * H;
export const inicioDe = (filas: { hora: string }[], corrida: string) =>
  Math.max(t(corrida), Math.floor(Math.min(...filas.map((f) => t(f.hora))) / DIA) * DIA);

// Completa: estan todas las horas con viento desde la hora de la corrida (o desde las 00 UTC del dia en que se bajo,
// si es mas tarde) hasta +78 h.
export function completa(filas: Fila[], corrida: string): boolean {
  if (!filas.length) return false;
  const horas = new Set(filas.filter((f) => f.viento_kn != null).map((f) => t(f.hora)));
  for (let x = inicioDe(filas, corrida); x <= t(corrida) + HASTA_H * H; x += H) if (!horas.has(x)) return false;
  return true;
}

// Parte de las horas (+6 a +78 h) en que "nuevas" tiene el mismo viento que "anteriores" (la corrida de antes).
export function parteIgual(nuevas: Fila[], anteriores: Fila[], corrida: string): number | null {
  const ant = new Map(anteriores.map((f) => [t(f.hora), f.viento_kn]));
  let n = 0, iguales = 0;
  for (const f of nuevas) {
    if (!enVentana(f, corrida) || f.viento_kn == null) continue;
    const a = ant.get(t(f.hora));
    if (a == null) continue;
    n++;
    if (Math.abs(a - f.viento_kn) < IGUAL_KN) iguales++;
  }
  return n ? iguales / n : null;
}
export const esCopia = (nuevas: Fila[], anteriores: Fila[], corrida: string) => (parteIgual(nuevas, anteriores, corrida) ?? 0) >= COPIA_SI;

// Cambio entre lo guardado y lo que se acaba de bajar (cualquier dato), en las horas que cubren los dos: si entre
// una bajada y otra paso la medianoche UTC, una trae 24 h mas al principio o al final y eso no es un cambio.
export function horasDistintas(guardadas: Fila[], nuevas: Fila[], corrida: string): number {
  if (!guardadas.length || !nuevas.length) return Math.max(guardadas.length, nuevas.length);
  const g = new Map(guardadas.map((f) => [t(f.hora), f]));
  const nv = new Map(nuevas.map((f) => [t(f.hora), f]));
  const desde = Math.max(inicioDe(guardadas, corrida), inicioDe(nuevas, corrida));
  const hasta = Math.min(Math.max(...g.keys()), Math.max(...nv.keys()));
  const dif = (a: number | null, b: number | null, tol: number) => (a == null) !== (b == null) || (a != null && b != null && Math.abs(a - b) > tol);
  let n = 0;
  for (let x = desde; x <= hasta; x += H) {
    const a = g.get(x), f = nv.get(x);
    if (!a && !f) continue;
    if (!a || !f) { n++; continue; }
    if (dif(a.viento_kn, f.viento_kn, IGUAL_KN) || dif(a.rafaga_kn, f.rafaga_kn, IGUAL_KN) || dif(a.dir_grados, f.dir_grados, 0.5) ||
      dif(a.lluvia_mm, f.lluvia_mm, 0.005) || dif(a.codigo_tiempo, f.codigo_tiempo, 0) || dif(a.cape, f.cape, 0.5)) n++;
  }
  return n;
}

// Que hacer en una revision. "bajada" = lo que se acaba de bajar (null si fallo la bajada).
export type Revision = { revisiones: number; ultimo: string | null };
export type Decision = { reemplazar: boolean; resultado: string; estado: "revisando" | "estable" | "no_se_usa"; motivo?: string };
export function decidir(r: Revision, guardadas: Fila[], bajada: Fila[] | null, anteriores: Fila[], corrida: string): Decision {
  const n = r.revisiones + 1;
  const ultima = n >= MAX_REVISIONES;
  const cerrar = (resultado: string, motivo: string): Decision =>
    ultima ? { reemplazar: false, resultado, estado: "no_se_usa", motivo } : { reemplazar: false, resultado, estado: "revisando" };
  // Si no se pudo comprobar (fallo la bajada o lo bajado vino incompleto), en la ultima revision se juzga por lo que
  // ya estaba guardado: una corrida que estaba bien no se marca solo porque el proveedor no contesto.
  const sinComprobar = (resultado: string, motivo: string): Decision =>
    ultima && completa(guardadas, corrida) && !esCopia(guardadas, anteriores, corrida)
      ? { reemplazar: false, resultado: `${resultado}; lo guardado estaba completo y no era copia`, estado: "estable" }
      : cerrar(resultado, motivo);
  if (!bajada) return sinComprobar("fallo la bajada", `no se pudo volver a bajar en ${n} intentos y lo guardado estaba incompleto o era copia`);
  if (!completa(bajada, corrida)) return sinComprobar("incompleta", `seguia incompleta despues de ${n} revisiones y lo guardado tambien estaba mal`);
  const dist = horasDistintas(guardadas, bajada, corrida);
  const copia = esCopia(bajada, anteriores, corrida);
  if (dist > 0) {
    // Lo nuevo esta completo y es distinto: se reemplaza (aunque sea la ultima revision). Si lo nuevo todavia es
    // copia de la anterior, se sigue esperando; si era la ultima revision, se marca.
    if (copia) return { reemplazar: true, resultado: `cambio (${dist} horas) pero sigue igual a la anterior`, ...(ultima ? { estado: "no_se_usa", motivo: `seguia igual a la corrida anterior despues de ${n} revisiones` } : { estado: "revisando" }) };
    return { reemplazar: true, resultado: `cambio (${dist} horas): reemplazada`, ...(ultima ? { estado: "no_se_usa", motivo: `seguia cambiando en la revision ${n} (la ultima)` } : { estado: "revisando" }) };
  }
  if (copia) return cerrar("igual a la anterior", `seguia igual a la corrida anterior despues de ${n} revisiones`);
  return { reemplazar: false, resultado: "sin cambios: queda", estado: "estable" };
}

// Cuando ya salio la corrida siguiente, la que quedaba "revisando" no se puede volver a bajar (el proveedor solo da
// la ultima): se cierra segun como quedo en la ultima revision.
export function cerrarPorSiguiente(r: Revision, guardadas: Fila[], anteriores: Fila[], corrida: string): { estado: "estable" | "no_se_usa"; motivo?: string } {
  if (esCopia(guardadas, anteriores, corrida)) return { estado: "no_se_usa", motivo: "salio la siguiente y seguia igual a la corrida anterior" };
  if (r.ultimo && /^cambio/.test(r.ultimo)) return { estado: "no_se_usa", motivo: "salio la siguiente y en la ultima revision todavia estaba cambiando" };
  if (!completa(guardadas, corrida)) return { estado: "no_se_usa", motivo: "salio la siguiente y estaba incompleta" };
  return { estado: "estable" };
}
