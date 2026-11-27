// Tu Faro (Canal Martin Garcia): solo LEE de Supabase (clave publica, sin permiso de escritura).
const SUPABASE_URL = "https://yoxioyszauoaqiwqrpae.supabase.co";
const SUPABASE_KEY = "sb_publishable_vMJL1gkw0u3zBAbJODQNpw_TS0avBJi";
const VIEJO_MIN = 20;              // minutos sin dato para considerar una lectura vieja
const VERSION_APP = 29;            // tiene que ser igual a VERSION en sw.js
const REFRESCO_MS = 2 * 60 * 1000; // se actualiza cada 2 minutos con la app abierta
const TZ = "America/Montevideo";
const raiz = document.getElementById("raiz");

// ---------- lo que se guarda en el celular ----------
const leerLocal = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const guardarLocal = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } };
const DEFECTO = { vAmar: 16, vNar: 22, vRojo: 34, gAmar: 25, gRojo: 34, rioMin: null };
const MARGEN_RIO = 0.2;
let lim = { ...DEFECTO, ...(leerLocal("limites") ?? {}) };
let mareaExtra = leerLocal("marea_extra");
const abiertas = new Set(leerLocal("secciones_abiertas") ?? []); // desplegables que dejaste abiertos
let ultimos = null;     // ultimos datos dibujados
let sinSenal = null;    // hora de los datos guardados, si no hay señal

// ---------- formato ----------
const fH = new Intl.DateTimeFormat("es-UY", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const fD = new Intl.DateTimeFormat("es-UY", { timeZone: TZ, weekday: "short", day: "numeric" });
const fDiaClave = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const fFH = new Intl.DateTimeFormat("es-UY", { timeZone: TZ, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const hora = (t) => fH.format(new Date(t));
const fechaHora = (t) => t ? fFH.format(new Date(t)) : "?";
const minDesde = (t) => (Date.now() - new Date(t).getTime()) / 60000;
const haceDe = (t) => { const m = Math.round(minDesde(t)); return m < 60 ? `de hace ${m} min` : m < 1440 ? `de hace ${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `de hace ${Math.floor(m / 1440)} d`; }; // v29: edad del dato viejo
const hace = (t) => { const m = Math.round(minDesde(t)); if (m < 1) return "recién"; if (m < 60) return `hace ${m} min`; const h = Math.floor(m / 60); return h < 24 ? `hace ${h} h ${m % 60} min` : `hace ${Math.floor(h / 24)} d`; };
const esViejo = (t) => !t || minDesde(t) > VIEJO_MIN;
const n1 = (x) => x == null ? "–" : (Math.round(x * 10) / 10).toLocaleString("es-UY", { useGrouping: false });
const n0 = (x) => x == null ? "–" : String(Math.round(x));
const m2 = (x) => x == null ? "–" : x.toLocaleString("es-UY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const prom = (a) => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;

// Direccion: criterio meteorologico (DE DONDE viene el viento). La flecha apunta HACIA DONDE sopla.
const PUNTOS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSO", "SO", "OSO", "O", "ONO", "NO", "NNO"];
const cardinal = (d) => PUNTOS[Math.round(((d % 360) + 360) % 360 / 22.5) % 16];
const dirTexto = (d) => d == null ? "sin dirección" : `de ${cardinal(d)} ${n0(d)}°`;
const dirMedia = (ds, pesos) => {
  if (!ds.length) return null;
  const w = pesos ?? ds.map(() => 1);
  const s = ds.reduce((a, d, i) => a + w[i] * Math.sin(d * Math.PI / 180), 0), c = ds.reduce((a, d, i) => a + w[i] * Math.cos(d * Math.PI / 180), 0);
  return (Math.atan2(s, c) * 180 / Math.PI + 360) % 360;
};

// ---------- iconos de linea, todos del mismo trazo ----------
const IC = {
  flecha: '<path d="M12 21V4M5.5 10.5 12 4l6.5 6.5"/>',
  sube: '<path d="M12 19V5M6 11l6-6 6 6"/>', baja: '<path d="M12 5v14M6 13l6 6 6-6"/>', igual: '<path d="M6 10h12M6 14h12"/>',
  campana: '<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  engranaje: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  chev: '<path d="M6 9l6 6 6-6"/>',
  alerta: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/>',
  sinSenal: '<path d="M2 8.5a15 15 0 0 1 20 0M5 12a10 10 0 0 1 14 0M8.5 15.5a5 5 0 0 1 7 0M12 19h.01M3 3l18 18"/>',
  tormenta: '<path d="M7 15a4 4 0 0 1-.5-8 6 6 0 0 1 11.5 1.5A3.5 3.5 0 0 1 17.5 15"/><path d="M12.5 12 10 16h4l-2.5 4"/>',
  lluvia: '<path d="M7 14a4 4 0 0 1-.5-8 6 6 0 0 1 11.5 1.5A3.5 3.5 0 0 1 17.5 14"/><path d="M9 17l-1 3M13 17l-1 3M17 17l-1 3"/>',
  lapiz: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/>',
  ok: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  reloj: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  tiempo: '<path d="M7 18a4 4 0 0 1-.6-7.96A6 6 0 0 1 18 10a4 4 0 0 1 0 8z"/><path d="M15 3.5v1.5M19.6 5.4l-1 1M21.5 10H20"/>',
  canal: '<circle cx="12" cy="5" r="2"/><path d="M12 7v14M5 12H3a9 9 0 0 0 18 0h-2M8 10h8"/>',
  mapa: '<path d="M9 4 3 6.5V20l6-2.5 6 2.5 6-2.5V4l-6 2.5z"/><path d="M9 4v13.5M15 6.5V20"/>',
  mas: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  faro: '<path d="M9.5 6.2 12 4l2.5 2.2z"/><rect x="9.8" y="6.2" width="4.4" height="4.2" rx=".5"/><path d="M8.6 10.4h6.8M10.4 10.4l-1 9.6h5.2l-1-9.6M10 14h4M9.7 17h4.6M8 7.2l-3.5-1.3M8 9.2l-3.5 1.3M16 7.2l3.5-1.3M16 9.2l3.5 1.3"/>',
};
const ic = (n, clase = "ic") => `<svg class="${clase}" viewBox="0 0 24 24" aria-hidden="true">${IC[n]}</svg>`;
const flecha = (d, clase = "ic") => d == null ? "" : `<svg class="${clase}" viewBox="0 0 24 24" aria-hidden="true" style="transform:rotate(${(d + 180) % 360}deg)">${IC.flecha}</svg>`;
const tend = (a, b, u) => a == null || b == null ? "" : ic(Math.abs(a - b) < u ? "igual" : a > b ? "sube" : "baja", "ic tend");

// ---------- colores ----------
// Tarjeta de Norden y otras estaciones: tus limites del engranaje.
const limV = (v) => v == null ? "" : v >= lim.vRojo ? "lim-rojo" : v >= lim.vNar ? "lim-naranja" : v >= lim.vAmar ? "lim-amarillo" : "lim-verde";
const limG = (g) => g == null ? "" : g >= lim.gRojo ? "lim-rojo" : g >= lim.gAmar ? "lim-amarillo" : "lim-verde";
const limR = (m) => m == null || lim.rioMin == null ? "" : m < lim.rioMin ? "lim-rojo" : m < lim.rioMin + MARGEN_RIO ? "lim-amarillo" : "lim-verde";
// Pronostico: escala Beaufort en nudos (0-3, 4-6, 7-10, 11-16, 17-21, 22-27, 28-33, 34-40, 41+).
const CORTES = [4, 7, 11, 17, 22, 28, 34, 41];
const fuerza = (v) => { const r = Math.round(v); let i = 0; while (i < CORTES.length && r >= CORTES[i]) i++; return i; };
const bf = (v) => v == null ? `<span class="bf f0">–</span>` : `<span class="bf f${fuerza(v)}" style="--fz:${fuerza(v) + 1}">${n0(v)}</span>`;

// ---------- datos ----------
async function api(ruta) {
  // Tope de 25 s: si Supabase no contesta, no se queda esperando para siempre.
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${ruta}`, { headers: { apikey: SUPABASE_KEY }, cache: "no-store", signal: AbortSignal.timeout(25000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
// Cada cuanto se baja cada grupo de datos. Las lecturas reales (marea y viento) se bajan en CADA actualizacion (2 min).
// Lo que cambia despacio se baja menos seguido: asi cada actualizacion pesa mucho menos (plan gratis de Supabase).
const CADA = { pronostico: 30 * 60e3, fijos: 6 * 3600e3, armonicos: 24 * 3600e3 };
const SOLAPE_L24 = 30 * 60e3; // las ultimas 24 h se piden solo desde la ultima lectura guardada menos 30 min (el robot a veces completa una lectura despues)
let piezasT = leerLocal("piezas_t") ?? {}; // hora en que se bajo cada grupo
async function bajarTodo() {
  const ahoraMs = Date.now(), ahora = new Date(ahoraMs).toISOString();
  const hace7d = new Date(ahoraMs - 7 * 864e5).toISOString();
  const hace30d = new Date(ahoraMs - 31 * 864e5).toISOString().slice(0, 10);
  const previo = (ultimos && !sinSenal) ? ultimos : (leerLocal("ultimos_datos")?.d ?? null);
  const toca = (k) => !previo || !piezasT[k] || ahoraMs - piezasT[k] > CADA[k] || ahoraMs < piezasT[k];
  const pedidos = {
    // siempre (cada 2 min)
    ultimas: api("ultimas_lecturas?select=*&order=estacion,tipo,ts.desc"),
    fuentes: api("estado_fuentes?select=*").catch(() => null), // v29: si falla SOLO el estado, lo demas se muestra igual (y el estado queda "sin comprobar")
    alertas: api(`alertas_smn?select=*&toca_zona=is.true&hasta=gt.${encodeURIComponent(ahora)}&order=desde`),
    novedades: api(`novedades_canal?select=*&or=(normalizada_en.is.null,normalizada_en.gt.${encodeURIComponent(hace7d)})&order=km.asc.nullsfirst`),
    pdfs: api("sohma_pdfs?select=*&order=leido_en.desc&limit=1"),
  };
  // ultimas 24 h: solo lo nuevo (si ya hay algo guardado de las ultimas 3 h)
  const l24prev = previo?.l24 ?? [], ultTs = l24prev.length ? Math.max(...l24prev.map((l) => Date.parse(l.ts))) : 0;
  const incremental = ultTs > ahoraMs - 3 * 3600e3;
  pedidos.l24 = api(`lecturas_24h?select=estacion,ts,viento_kn,rafaga_kn,marea_m&order=ts${incremental ? `&ts=gt.${encodeURIComponent(new Date(ultTs - SOLAPE_L24).toISOString())}` : ""}`);
  if (toca("pronostico")) Object.assign(pedidos, {
    pronostico: api("pronostico_actual?select=*&order=hora"),
    pron6: api("pronostico_6h_antes?select=*&order=hora"),
    errores: api(`error_modelos?select=*&anticipacion=eq.0-24&variable=eq.viento&dia=gte.${hace30d}`),
    vis: api("visibilidad_actual?select=modelo,corrida,hora,visibilidad_m&order=hora"),
  });
  if (toca("fijos")) Object.assign(pedidos, {
    estaciones: api("estaciones?select=*&order=orden"), config: api("configuracion?select=*"), tramos: api("tramos_canal?select=*&order=orden"),
  });
  if (toca("armonicos")) pedidos.armonicos = api("armonicos?select=estacion,componente,velocidad_gh,coef_cos,coef_sin");
  const claves = Object.keys(pedidos), res = await Promise.all(Object.values(pedidos));
  const nuevo = Object.fromEntries(claves.map((k, i) => [k, res[i]]));
  for (const k of Object.keys(CADA)) if (k === "armonicos" ? "armonicos" in nuevo : k === "fijos" ? "tramos" in nuevo : "pronostico" in nuevo) piezasT[k] = ahoraMs;
  guardarLocal("piezas_t", piezasT);
  // Juntar las 24 h: lo guardado + lo nuevo (lo nuevo pisa la misma lectura), y solo las ultimas 24 h.
  let l24 = nuevo.l24;
  if (incremental) {
    const m = new Map(l24prev.map((l) => [l.estacion + "|" + l.ts, l]));
    for (const l of nuevo.l24) m.set(l.estacion + "|" + l.ts, l);
    l24 = [...m.values()].filter((l) => Date.parse(l.ts) > ahoraMs - 864e5).sort((x, y) => x.ts.localeCompare(y.ts));
  }
  estadoLlego = nuevo.fuentes != null;
  if (!estadoLlego) nuevo.fuentes = previo?.fuentes ?? [];
  const d = { ...(previo ?? {}), ...nuevo, l24 };
  delete d.astro;
  return d;
}
function indexar(ultimas) {
  const ix = {};
  for (const l of ultimas) { ix[l.estacion] ??= {}; (ix[l.estacion][l.tipo] ??= []).push(l); }
  for (const e of Object.values(ix)) for (const t of Object.values(e)) t.sort((a, b) => b.ts.localeCompare(a.ts));
  return ix;
}
// Pronostico por hora: promedio, minimo y maximo de los modelos.
function porHora(filas) {
  const m = new Map();
  for (const f of filas) (m.get(f.hora) ?? m.set(f.hora, []).get(f.hora)).push(f);
  return [...m.entries()].map(([h, fs]) => {
    const vs = fs.map((f) => f.viento_kn).filter((x) => x != null), gs = fs.map((f) => f.rafaga_kn).filter((x) => x != null);
    return { t: new Date(h).getTime(), v: prom(vs), vMin: vs.length ? Math.min(...vs) : null, vMax: vs.length ? Math.max(...vs) : null, g: prom(gs),
      dir: dirMedia(fs.map((f) => f.dir_grados).filter((x) => x != null)),
      tormenta: fs.filter((f) => f.codigo_tiempo >= 95).length, lluvia: prom(fs.map((f) => f.lluvia_mm).filter((x) => x != null)), n: fs.length };
  }).sort((a, b) => a.t - b.t);
}

// ---------- novedades del canal: que ya viste ----------
const claveVista = (n) => `${n.id}|${n.normalizada_en ? "N" + n.normalizada_en : n.primera_vez}`;
const vistas = () => new Set(leerLocal("canal_vistas") ?? []);
const notas = () => leerLocal("notas_senal") ?? {}; // notas propias por señal, NO oficiales
function canalDatos(d) {
  const nov = d.novedades ?? [], ahora = Date.now(), ya = vistas();
  const act = nov.filter((n) => !n.normalizada_en);
  const radio = act.filter((n) => n.tipo === "radioaviso" && (!n.vigente_hasta || new Date(n.vigente_hasta).getTime() > ahora));
  const balizas = act.filter((n) => n.tipo === "baliza");
  const normalizadas = nov.filter((n) => n.normalizada_en);
  const nuevas = new Set([...radio, ...balizas, ...normalizadas].filter((n) => !ya.has(claveVista(n))).map((n) => n.id));
  return { radio, balizas, normalizadas, nuevas, radioNuevo: radio.some((n) => nuevas.has(n.id)) };
}

// ---------- barra de arriba ----------
let cartelesAbiertos = false; // pestana Mapa: carteles juntos (false) o desplegados (true)
function barra(d, cd, ag) {
  const carteles = [];
  if (avisosDesactivados()) carteles.push(`<button type="button" class="cartel amarillo" data-reactivar-avisos="1">${ic("campana")}<span>${avCaido.motivo === "bloqueado"
    ? "Tus avisos al celular se desactivaron: el celular bloqueó las notificaciones · Tocá para ver cómo habilitarlas"
    : avCaido.motivo === "sin_permiso" ? "Tus avisos al celular se desactivaron: el navegador le sacó el permiso a Tu Faro · Tocá para activarlos de nuevo"
    : "Tus avisos al celular se desactivaron · Tocá para activarlos de nuevo"}</span><span class="ir">${ic("chev")}</span></button>`);
  const rob = robotAvisosCaido(d);
  if (rob) carteles.push(`<button type="button" class="cartel amarillo" data-ir="sec-robot">${ic("alerta")}<span>Los avisos al celular pueden no estar funcionando · desde ${rob.desde ? fechaHoraCorta(rob.desde) : "hace mucho"}</span><span class="ir">${ic("chev")}</span></button>`);
  // v29: sin señal de verdad (el celular sin internet) vs. con señal pero el servidor no contesta o da error.
  if (sinSenal && sinRed) carteles.push(`<div class="cartel rojo">${ic("sinSenal")}<span>Sin señal – mostrando datos guardados de las ${fechaHora(sinSenal)} (${hace(sinSenal)}). Pueden estar viejos.</span></div>`);
  else if (sinSenal) carteles.push(`<div class="cartel amarillo">${ic("alerta")}<span>No se pueden traer datos nuevos · mostrando datos guardados de las ${fechaHora(sinSenal)} (${hace(sinSenal)}). El celular tiene señal: el problema es del servidor.</span></div>`);
  const al = d.alertas ?? [];
  if (al.length) carteles.push(`<button type="button" class="cartel rojo" data-ir="sec-alertas">${ic("alerta")}<span>${al.length === 1 ? "Alerta SMN vigente" : `${al.length} alertas SMN vigentes`}: ${esc([...new Set(al.map((a) => a.evento))].join(", "))}</span><span class="ir">${ic("chev")}</span></button>`);
  const n = cd.nuevas.size;
  if (n) carteles.push(`<button type="button" class="cartel azul" data-ir="sec-novedades">${ic("campana")}<span>${n} novedad${n > 1 ? "es" : ""} del canal</span><span class="ir">${ic("chev")}</span></button>`);
  const niebla = nieblaProxima(d.vis);
  if (niebla) carteles.push(`<button type="button" class="cartel rojo" data-ir="sec-pron">${ic("alerta")}<span>Niebla prevista: menos de ${(VIS_ROJO / 1000).toLocaleString("es-UY")} km desde las ${hora(niebla)}${PZ.niebla ? " · pronóstico atrasado" : ""}</span><span class="ir">${ic("chev")}</span></button>`);
  const rojos = (ag?.filas ?? []).filter((f) => f.estado === "rojo");
  if (rojos.length) carteles.push(`<button type="button" class="cartel rojo" data-ir="sec-resumen">${ic("alerta")}<span>${rojos.length === 1 ? `Tramo en rojo: ${esc(rojos[0].t.nombre)}` : `${rojos.length} tramos en rojo`} · quedan ${m2(Math.min(...rojos.map((f) => f.quilla)))} m bajo la quilla</span><span class="ir">${ic("chev")}</span></button>`);
  if (relevNuevo(d)) carteles.push(`<button type="button" class="cartel azul" data-ir="sec-agua">${ic("campana")}<span>La CARP publicó un relevamiento nuevo</span><span class="ir">${ic("chev")}</span></button>`);
  // En la pestana Mapa, si hay mas de un cartel, se juntan en un renglon (rojo si alguno es rojo) para no achicar el mapa.
  const nivel = carteles.some((c) => c.includes("cartel rojo")) ? "rojo" : carteles.some((c) => c.includes("cartel amarillo")) ? "amarillo" : "azul";
  const junto = carteles.length > 1 ? `<button type="button" class="cartel ${nivel} carteles-junto" data-carteles="1" aria-expanded="${cartelesAbiertos}">${ic(nivel === "azul" ? "campana" : "alerta")}<span>${carteles.length} carteles · ${cartelesAbiertos ? "tocá para juntarlos" : "tocá para verlos"}</span><span class="ir">${ic("chev")}</span></button>` : "";
  return `<header class="barra${carteles.length > 1 ? " varios" : ""}${cartelesAbiertos ? " abiertos" : ""}"><div class="barra-fila"><div class="marca">${ic("faro")}Tu Faro</div><span class="act">${sinSenal && !sinRed ? "Sin datos nuevos" : sinSenal ? "Sin señal" : `Act. ${hora(Date.now())}`}</span></div>${junto}${carteles.join("")}</header>`;
}

// ---------- v29: Estado del robot SOLO con el dato fresco ----------
// Al abrir se muestran los datos guardados: el "ultima vez que anduvo" de cada robot es VIEJO y, comparado con la hora de
// ahora, todo parecia caido (rojo). Ahora: con el estado fresco (traido hace menos de 3 min) se muestra verde o rojo;
// mientras tanto "comprobando…" (gris); sin señal, "sin señal: no se puede comprobar" (gris); con señal pero 1 min sin
// poder traerlo (Supabase no contesta, error de permisos…), "No se pudo comprobar el estado" (amarillo). Rojo SOLO confirmado.
const ESTADO_FRESCO_MS = 3 * 60000, ESTADO_ESPERA_MS = 60000;
let estadoT = 0, esperaDesde = null, sinRed = false, estadoLlego = false;
function estadoRobot(ahora = Date.now()) {
  if (estadoT && ahora - estadoT < ESTADO_FRESCO_MS) return "fresco";
  if (sinRed) return "sinSenal";
  if (esperaDesde != null && ahora - esperaDesde >= ESTADO_ESPERA_MS) return "noSePudo";
  return "comprobando";
}
const robotConProblema = (d) => estadoRobot() === "fresco" && (d.fuentes ?? []).some(malFuente);

// ---------- avisos en pausa (MISMOS cortes y textos que el robot: supabase/functions/avisos/evaluar.ts, pausas()) ----------
const PAUSA_MS = 60 * 60000, PAUSA_NIEBLA_MS = 18 * 3600e3, PAUSA_SMN_MS = 60 * 60000, PAUSA_CANAL_MS = 3 * 3600e3;
const ROBOT_AVISOS_MIN = 15; // el robot de avisos corre cada 5 min: con 15 min sin correr, algo anda mal
const fDM = new Intl.DateTimeFormat("es-UY", { timeZone: TZ, day: "numeric", month: "numeric" });
const fechaHoraCorta = (t) => `${hora(t)}${Date.now() - t > 20 * 3600e3 ? ` del ${fDM.format(new Date(t))}` : ""}`;
const unirY = (xs) => xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} y ${xs.at(-1)}`;
function pausasDatos(d, ahora = Date.now()) {
  const ix = indexar(d.ultimas ?? []), out = {};
  const ts = (x) => x ? new Date(x).getTime() : null;
  const viejo = (t, lim) => t == null || ahora - t > lim;
  const desde = (t) => t == null ? "sin datos" : `desde las ${hora(t)}${ahora - t > 20 * 3600e3 ? ` del ${fDM.format(new Date(t))}` : ""}`;
  const mareaTs = (e) => ts(ix[e]?.marea?.[0]?.ts);
  const tv = ts(ix.norden?.viento?.[0]?.ts), tm = mareaTs("norden");
  if (viejo(tv, PAUSA_MS)) out.viento = { desde: tv, texto: `Norden sin viento ${desde(tv)}` };
  if (viejo(tm, PAUSA_MS)) out.marea = { desde: tm, texto: `Norden sin marea ${desde(tm)}` };
  const tramos = d.tramos ?? [], sin = tramos.filter((t) => [t.estacion_1, t.estacion_2].every((e) => viejo(mareaTs(e), PAUSA_MS)));
  if (sin.length) {
    const xs = sin.flatMap((t) => [mareaTs(t.estacion_1), mareaTs(t.estacion_2)]).filter((x) => x != null), dd = xs.length ? Math.max(...xs) : null;
    out.tramo = { desde: dd, texto: `${sin.length === tramos.length ? "todos los tramos" : unirY(sin.map((t) => t.nombre))} sin marea ${desde(dd)}` };
  }
  const corr = (d.vis ?? []).map((f) => ts(f.corrida)).filter((x) => x != null), vc = corr.length ? Math.max(...corr) : null;
  if (viejo(vc, PAUSA_NIEBLA_MS)) out.niebla = { desde: vc, texto: vc == null ? "sin pronóstico de visibilidad" : `pronóstico de visibilidad atrasado (corrida de las ${hora(vc)} del ${fDM.format(new Date(vc))})` };
  const ok = (f) => ts((d.fuentes ?? []).find((x) => x.fuente === f)?.ultimo_ok);
  const smn = ok("smn_alertas");
  if (viejo(smn, PAUSA_SMN_MS)) out.smn = { desde: smn, texto: `no se pudieron leer ${desde(smn)}` };
  const pdf = (d.pdfs ?? [])[0], sohma = pdf && pdf.ok === false ? ts(pdf.publicado ?? pdf.leido_en) : ok("sohma");
  if (viejo(sohma, PAUSA_CANAL_MS)) out.canal = { desde: sohma, texto: `no se pudo leer el aviso del SOHMA ${desde(sohma)}` };
  return out;
}
let PZ = {}; // pausas de la ultima actualizacion (v29: vacias mientras el estado no es fresco)
const NOMBRE_AV = { viento: "viento", marea: "marea", tramo: "tramo en rojo", niebla: "niebla", smn: "alertas del SMN", canal: "novedades del canal" };
// Prendido Y usable (marea necesita el minimo; tramo, el calado): si no se puede usar, no tiene sentido decir "en pausa".
const avisoPrendido = (t) => typeof avReg !== "undefined" && !!avReg && !!avCfg?.avisos?.[t] && !(t === "marea" && lim.rioMin == null) && !(t === "tramo" && aguaAj.calado == null);
const pausaNota = (t) => avisoPrendido(t) && PZ[t] ? `<p class="aviso-pausa">${ic("alerta")}<span><strong>Tu aviso de ${NOMBRE_AV[t]} al celular está en pausa:</strong> ${esc(PZ[t].texto)}.</span></p>` : "";
// Robot de avisos: si lleva mas de 15 min sin correr bien, ningun aviso llega (ni el de "en pausa"). Solo importa si este celular tiene avisos.
function robotAvisosCaido(d) {
  if (typeof avReg === "undefined" || !avReg || estadoRobot() !== "fresco") return null; // v29: solo con el estado fresco
  const f = (d.fuentes ?? []).find((x) => x.fuente === "avisos"), t = f?.ultimo_ok ? new Date(f.ultimo_ok).getTime() : null;
  return t == null || Date.now() - t > ROBOT_AVISOS_MIN * 60000 ? { desde: t } : null;
}
// Resumen del Canal: cuando Norden no tiene viento, un renglon que lo dice (y la otra estacion, rotulada).
function vientoResumen(ix) {
  const [w] = ix.norden?.viento ?? [];
  if (w && !esViejo(w.ts)) return "";
  const [a] = ix.colonia_armada?.viento ?? [];
  return `<button type="button" class="ir-renglon" data-ir="sec-norden">${ic("alerta")}<span>Viento: Norden sin dato ${w ? `desde las ${hora(w.ts)} (${hace(w.ts)})` : "reciente"} · ${a && !esViejo(a.ts) ? `Armada Colonia (en tierra) ${n1(a.viento_kn)} kn, ${hace(a.ts)}` : `Armada Colonia también sin dato${a ? ` (el último es ${haceDe(a.ts)})` : ""}`}</span>${ic("chev")}</button>`;
}
function pintarPausasAjustes() {
  for (const el of document.querySelectorAll("[data-pausa]")) {
    const t = el.dataset.pausa, ver = avisoPrendido(t) && !!PZ[t];
    el.hidden = !ver; el.textContent = ver ? `En pausa: ${PZ[t].texto}` : "";
  }
}

// ---------- Norden ----------
function norden(ix, pron6) {
  const [w, wA] = ix.norden?.viento ?? [], [m, mA] = ix.norden?.marea ?? [];
  const viejo = esViejo(w?.ts);
  // Sin viento de Norden: se muestra OTRA estacion (Armada, Colonia), bien rotulada y sin colores de limites. Nunca se usa para avisos.
  let respaldo = "";
  if (viejo) {
    const [a] = ix.colonia_armada?.viento ?? [];
    respaldo = !esViejo(a?.ts) ? `<div class="respaldo"><strong>Otra estación: Armada, Colonia</strong> (en tierra, a ~20 km de Norden) · solo viento medio, sin ráfagas · ${hora(a.ts)} (${hace(a.ts)})<br><span class="resp-val">${n1(a.viento_kn)} kn · ${flecha(a.dir_grados)} ${dirTexto(a.dir_grados)}</span></div>`
      : `<div class="respaldo">Otra estación: Armada, Colonia (en tierra) también sin dato nuevo.</div>`;
  }
  // Que decia el pronostico (hecho 6 h antes) para la hora de la ultima lectura.
  const ph = porHora(pron6), ref = w && !viejo ? new Date(w.ts).getTime() : Date.now();
  const p = ph.reduce((a, x) => !a || Math.abs(x.t - ref) < Math.abs(a.t - ref) ? x : a, null);
  let comp = "Pronóstico hecho 6 h antes: todavía sin datos para esta hora.";
  if (p && Math.abs(p.t - ref) <= 45 * 60000) {
    const dd = w && !viejo && w.viento_kn != null && p.v != null ? Math.round((w.viento_kn - p.v) * 10) / 10 : null;
    comp = `Pronóstico (hecho 6 h antes) para las ${hora(p.t).slice(0, 2)} h: ${n0(p.v)} kn · ráfaga ${n0(p.g)}${p.dir == null ? "" : ` · de ${cardinal(p.dir)}`}. ` +
      (dd == null ? "<strong>Real:</strong> sin dato nuevo de Norden" : `<strong>Real: ${n1(w.viento_kn)} kn</strong> (${Math.abs(dd) < 0.5 ? "igual a lo pronosticado" : `${n1(Math.abs(dd))} ${dd > 0 ? "más" : "menos"} que lo pronosticado`})`) +
      ` · ${p.n} de 3 modelos`;
  }
  return `<section class="tarjeta" id="sec-norden">
    <h2 class="titulo">Pilote Norden <span>${w ? `${hora(w.ts)} · ${hace(w.ts)}` : "sin datos de viento"}</span></h2>
    ${viejo ? `<div class="aviso-viejo">${ic("alerta")}Norden sin dato nuevo desde ${w ? `${hora(w.ts)} (${hace(w.ts)})` : "hace mucho"}</div>` : ""}
    ${pausaNota("viento")}${pausaNota("marea")}
    <div class="datos ${viejo ? "viejo" : ""}">
      <div class="dato ${viejo ? "" : limV(w?.viento_kn)}"><div class="et">Viento medio</div><div class="val">${n1(w?.viento_kn)}<span class="u">kn</span>${tend(w?.viento_kn, wA?.viento_kn, 0.5)}</div></div>
      <div class="dato ${viejo ? "" : limG(w?.rafaga_kn)}"><div class="et">Ráfaga</div><div class="val">${n1(w?.rafaga_kn)}<span class="u">kn</span>${tend(w?.rafaga_kn, wA?.rafaga_kn, 0.5)}</div></div>
      <div class="dato ancho">${flecha(w?.dir_grados, "ic flecha")}<div><div class="et">Dirección (de dónde viene)</div><div class="val">${w?.dir_grados == null ? "–" : `de ${cardinal(w.dir_grados)}<span class="u">${n0(w.dir_grados)}°</span>`}</div></div></div>
    </div>
    ${respaldo}
    <div class="comparacion">${comp}</div>
    <div class="datos ${esViejo(m?.ts) ? "viejo" : ""}" style="margin-top:10px">
      <div class="dato ancho ${esViejo(m?.ts) ? "" : limR(m?.marea_m)}"><div><div class="et">Altura del río (LIMB)</div><div class="val">${m2(m?.marea_m)}<span class="u">m</span>${tend(m?.marea_m, mA?.marea_m, 0.005)}</div></div>
      <div class="hora-dato">${m ? `${hora(m.ts)}<br>${hace(m.ts)}` : "sin dato"}</div></div>
    </div>
  </section>`;
}

// ---------- agua en el canal ----------
// Agua disponible = profundidad del tramo (CARP, cero LIMB) + marea del tramo.
// Marea del tramo = la MAS BAJA de sus dos estaciones con dato nuevo: si erramos, que muestre menos agua.
const MARGEN_MIN = 0.60;  // REMAGA 2019, art. 2.9: no se puede bajar
const PIE = 0.3048;
const AGUA_DEFECTO = { calado: null, unidad: "m", margen: MARGEN_MIN, colchon: 0.30, eslora: null, manga: null };
let aguaAj = { ...AGUA_DEFECTO, ...(leerLocal("agua_canal") ?? {}) };
const caladoM = (aj) => aj.calado == null ? null : aj.unidad === "ft" ? aj.calado * PIE : aj.calado;
const cm = (x) => Math.round(x * 100) / 100; // se compara al centimetro, sin errores de coma flotante
const NOM_CORTO = { norden: "Norden", colonia: "Colonia", conchillas: "Conchillas", carmelo: "Carmelo" };
const kmTxt = (x) => Number(x).toLocaleString("es-UY", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

// Revisa lo que se carga en el engranaje. Devuelve { error } o { valores }.
function revisarAgua({ calado, unidad, margen, colchon, eslora, manga }) {
  const num = (x) => x === "" || x == null ? null : Number(String(x).replace(",", "."));
  const c = num(calado), m = num(margen), k = num(colchon), e = num(eslora), g = num(manga);
  if (c != null && !(c > 0 && c < (unidad === "ft" ? 66 : 20))) return { error: "El calado no parece válido." };
  if (m != null && !(m >= MARGEN_MIN)) return { error: `El margen bajo la quilla no puede ser menor que ${m2(MARGEN_MIN)} m (REMAGA 2019, art. 2.9).` };
  if (k != null && !(k >= 0)) return { error: "El colchón amarillo no puede ser negativo." };
  if (e != null && !(e >= 10 && e <= 400)) return { error: "La eslora no parece válida (en metros)." };
  if (g != null && !(g >= 2 && g <= 70)) return { error: "La manga no parece válida (en metros)." };
  return { valores: { calado: c, unidad: unidad === "ft" ? "ft" : "m", margen: m ?? AGUA_DEFECTO.margen, colchon: k ?? AGUA_DEFECTO.colchon, eslora: e, manga: g } };
}

const estadoQuilla = (q, margen, colchon) => q < cm(margen) ? "rojo" : q < cm(margen + colchon) ? "amarillo" : "verde";

function calcularAgua(tramos, ix, aj) {
  const calado = caladoM(aj), margen = Math.max(MARGEN_MIN, aj.margen ?? MARGEN_MIN), colchon = Math.max(0, aj.colchon ?? AGUA_DEFECTO.colchon);
  const filas = tramos.map((t) => {
    const ests = [t.estacion_1, t.estacion_2].map((id) => ({ id, l: (ix[id]?.marea ?? [])[0] }));
    const frescas = ests.filter((e) => e.l && e.l.marea_m != null && !esViejo(e.l.ts));
    const r = { t, ests, frescas, estado: "gris", agua: null, quilla: null, usada: null };
    if (!frescas.length) return r; // sin marea reciente: gris, NUNCA verde
    r.usada = frescas.reduce((a, e) => e.l.marea_m < a.l.marea_m ? e : a);
    r.agua = cm(Number(t.profundidad_m) + r.usada.l.marea_m);
    if (calado == null) { r.estado = "sin-calado"; return r; }
    r.quilla = cm(r.agua - calado);
    r.estado = estadoQuilla(r.quilla, margen, colchon);
    return r;
  });
  const conDato = filas.filter((f) => f.agua != null);
  const critico = conDato.reduce((a, f) => !a || (calado == null ? f.agua < a.agua : f.quilla < a.quilla) ? f : a, null);
  return { filas, critico, calado, margen, colchon, sinMarea: filas.length - conDato.length };
}

// ---------- tendencia proximas 3 h (prediccion propia, NO oficial) ----------
// Marea astronomica de cada estacion (componentes calculadas con el historial de la CARP, cero LIMB)
// + la diferencia de ahora entre lo real y lo astronomico (efecto del viento), que se mantiene 3 h.
// Del lado seguro: a cada hora se le resta el error medido (95 % de las veces fue menor) en 2026.
const ERROR_TENDENCIA = [0.15, 0.25, 0.35]; // metros, a 1, 2 y 3 h. Para cambiarlos, tocar solo aca.
const T0_ARMONICOS = Date.UTC(2020, 0, 1, 3); // 2020-01-01 00:00 hora de Uruguay
function astroDe(filas) {
  const por = {};
  for (const f of filas ?? []) (por[f.estacion] ??= []).push(f);
  return (est, t) => {
    const cs = por[est];
    if (!cs?.length) return null;
    const x = (new Date(t).getTime() - T0_ARMONICOS) / 3600e3;
    return cs.reduce((s, c) => { const a = c.velocidad_gh * x * Math.PI / 180; return s + c.coef_cos * Math.cos(a) + c.coef_sin * Math.sin(a); }, 0);
  };
}
function tendenciaAgua(tramos, ix, aj, astro, ahora = Date.now()) {
  const c = calcularAgua(tramos, ix, aj);
  for (const f of c.filas) {
    const ests = f.frescas.filter((e) => astro(e.id, e.l.ts) != null);
    f.tend = null; f.estsTend = ests;
    if (!ests.length) continue;
    f.tend = ERROR_TENDENCIA.map((err, i) => {
      const t = ahora + (i + 1) * 3600e3;
      const pred = ests.map((e) => { const central = astro(e.id, t) + (e.l.marea_m - astro(e.id, e.l.ts)); return { id: e.id, central, seguro: central - err }; });
      const mSeg = Math.min(...pred.map((p) => p.seguro)), mCen = Math.min(...pred.map((p) => p.central));
      const agua = cm(Number(f.t.profundidad_m) + mSeg), aguaCentral = cm(Number(f.t.profundidad_m) + mCen);
      const quilla = c.calado == null ? null : cm(agua - c.calado);
      const dif = f.agua == null ? 0 : aguaCentral - f.agua;
      return { h: i + 1, t, err, agua, quilla, estado: quilla == null ? "sin-calado" : estadoQuilla(quilla, c.margen, c.colchon),
        flecha: dif > 0.05 ? "sube" : dif < -0.05 ? "baja" : "igual" };
    });
  }
  // Si en alguna hora otro tramo queda con menos agua que el critico de ahora, se avisa (la primera vez).
  const val = (x) => c.calado == null ? x.agua : x.quilla;
  c.aviso = null;
  if (c.critico?.tend) for (let i = 0; i < ERROR_TENDENCIA.length && !c.aviso; i++) {
    const otros = c.filas.filter((f) => f !== c.critico && f.tend).map((f) => ({ f, x: f.tend[i] }));
    const peor = otros.reduce((a, o) => !a || val(o.x) < val(a.x) ? o : a, null);
    if (peor && val(peor.x) < val(c.critico.tend[i])) c.aviso = { h: i + 1, t: peor.f.t, x: peor.x };
  }
  return c;
}
const ultimoCambioCarp = (d) => (d?.tramos ?? []).map((t) => t.cambio_carp_en).filter(Boolean).sort().pop() ?? null;
const relevNuevo = (d) => { const u = ultimoCambioCarp(d); return u && leerLocal("relevamiento_visto") !== u; };
const CLASE = { rojo: "lim-rojo", amarillo: "lim-amarillo", verde: "lim-verde" };
const IC_ROCA = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 19l4.5-8 3.5 3 3.5-6.5L21 19z"/></svg>';
const IC_NATURAL = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 15c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/></svg>';

const FLECHA = { sube: "↑ sube", baja: "↓ baja", igual: "= igual" };
const RIO = { sube: "sube", baja: "baja", igual: "se mantiene" };

// ---------- textos largos: van detras de un (i) y tambien en Mas -> Fuentes y aclaraciones ----------
const INFO = {
  sesgo: ["Diferencia de los modelos", (det, dias) => `Sale de la tabla "¿Qué modelo acierta más en Norden?" (en Real contra pronóstico): error promedio con signo de los pronósticos de hasta 24 h, comparado con el viento medio medido en Norden${dias ? ` (${dias} días con datos)` : ""}.${det ? ` Por modelo: ${det} kn.` : ""} Aparece solo si la diferencia es de ${SESGO_MIN_KN} kn o más y hay al menos ${SESGO_MIN_DIAS} días con datos. Los números del pronóstico NO se corrigen. Ojo: Norden mide más viento que las otras estaciones de la zona (Colonia y Conchillas), así que la diferencia es contra lo que mide Norden.`],
  agua: ["Agua en el canal", () => `Agua disponible = profundidad del tramo (tabla "Anchos navegables" de la CARP, cero LIMB) + marea del tramo. La marea del tramo es la más baja de sus dos estaciones con dato de menos de ${VIEJO_MIN} min: si erramos, que muestre menos agua. Colores (con calado cargado): rojo, quedan menos que el margen bajo la quilla (mínimo 0,60 m, REMAGA 2019, art. 2.9); amarillo, hasta el margen + el colchón; verde, más; gris, sin marea reciente (nunca verde). Referencia, no reemplaza al práctico ni a la información oficial. Calcula con el calado del buque detenido: navegando, el buque se hunde un poco más (squat).`],
  tendencia: ["Tendencia próximas 3 h", () => `Predicción propia, no oficial: marea astronómica de cada estación (componentes calculadas con el historial de la CARP) corregida con la diferencia de ahora entre lo real y lo astronómico (el efecto del viento). Del lado seguro: predicción menos el error medido (${ERROR_TENDENCIA.map((e) => m2(e)).join(" / ")} m) a 1, 2 y 3 h. "Sube / baja / se mantiene" sale de la predicción sin restar (se mantiene si cambia menos de 5 cm). El mínimo esperado mira todos los tramos. Nada más allá de 3 h.`],
  limb: ["Cero LIMB y horas", () => "Las alturas de marea están en metros sobre el LIMB (Límite Inferior de la Media de todas las Bajamares), el cero que usa la CARP. Hora de Uruguay (UTC-3). Viento en nudos."],
  vis: ["Visibilidad", (corridas = "") => `Visibilidad pronosticada por Open-Meteo (ECMWF 9 km y GFS; por hora se usa el valor más bajo). No hay medición real en el canal. En km; de 10 km para arriba dice "+10"; en cada día, la mínima del día. Rojo: menos de 1 km (REMAGA 2019, art. 2.7.3: mínimo para navegar). Amarillo: de 1 a menos de 3 km (corte elegido por Diego), o de 1 a menos de 8 km si en "Mi buque" hay un buque grande (REMAGA, Tabla II). ${esGrande(aguaAj.eslora ?? null, aguaAj.manga ?? null) ? "Ahora se usa 8 km (tu buque es grande)." : "Ahora se usa 3 km."}${corridas ? ` Corridas: ${corridas}.` : ""} Hay corrida nueva cada 6 h y llega unas 7 h después, así que es normal que tenga entre 7 y 14 h; si tiene más de ${VIS_CORRIDA_ATRASADA_H} h se avisa "atrasada" (se perdió al menos una corrida).`],
  pronostico: ["Pronóstico", () => `Promedio de los modelos ECMWF, GFS e ICON en el Pilote Norden. En cada día: viento y ráfaga máximos en nudos, dirección predominante y visibilidad mínima. Tocá un día para verlo hora por hora. Ícono de tormenta: tormenta pronosticada por al menos ${TORMENTA_MIN_MODELOS} de 3 modelos (ECMWF, GFS, ICON) en esa hora, o en alguna hora de ese día (dato de Open-Meteo, "código de tiempo" 95, 96 o 99: tormenta eléctrica, con o sin granizo). No es alerta oficial; las alertas oficiales son las del SMN. Gota: lluvia de 0,5 mm o más en esa hora (promedio de los modelos).`],
  sohma: ["Novedades del canal", () => `Balizamiento y radioavisos del aviso diario del SOHMA (Armada), solo del Canal Martín García (km 39 a 145,5). "Visto desde": primer día que el robot lo vio en los avisos del SOHMA (el SOHMA no informa desde cuándo está cada novedad). Las notas son tuyas, no oficiales, y quedan solo en este celular.`],
  remaga: ["REMAGA 2019", () => "Reglamento de Uso y Navegación del Canal Martín García, versión 2019 (CARP), publicado en el Boletín Oficial argentino el 22/03/2019. Es información fija copiada del reglamento: ante cualquier duda vale el texto oficial y lo que disponga la Autoridad Marítima. La dirección del viento de la Tabla II no se evalúa porque el texto no aclara cómo se aplica."],
  fuentes: ["Fuentes", () => "CARP (Norden, Colonia, Conchillas, Carmelo y tabla de tramos), Armada Nacional (SOHMA y estación Colonia), Open-Meteo (ECMWF, GFS, ICON), SMN (alertas). Esta app es una ayuda: no reemplaza la consulta de las fuentes oficiales para tomar decisiones de seguridad."],
};
const info = (k, ...a) => `<button type="button" class="info-b" data-info="${k}" aria-label="Más información" aria-expanded="false">i</button><span class="info-t" hidden>${esc(INFO[k][1](...a))}</span>`;

// ---------- canal: resumen y agua por tramo ----------
function canalAgua(d, ix, aj, cd) {
  const tramos = d.tramos ?? [];
  const nom = (id) => NOM_CORTO[id] ?? id;
  if (!tramos.length) return { c: null, resumen: `<section class="tarjeta" id="sec-resumen"><h2 class="titulo">Resumen</h2><p class="nota" style="margin:0">Todavía no está la tabla de tramos de la CARP.</p></section>`, tramos: "" };
  const c = tendenciaAgua(tramos, ix, aj, d.astro ?? astroDe(d.armonicos));
  const sinCal = c.calado == null, f = c.critico;

  // Tramo critico
  let crit;
  if (!f) crit = `<div class="critico">${ic("alerta")}<span>Sin marea reciente en ninguna estación: no se puede calcular el agua.</span></div>`;
  else {
    const quilla = sinCal ? "" : f.quilla < 0 ? `<br><strong>el calado supera el agua por ${m2(-f.quilla)} m</strong>` : `<br>quedan ${m2(f.quilla)} m bajo la quilla`;
    crit = `<div class="critico ${sinCal ? "" : CLASE[f.estado]}"><span>Tramo crítico: <strong>${esc(f.t.nombre)}</strong> · ${m2(f.agua)} m de agua${quilla}${c.sinMarea ? ` <small>(${c.sinMarea} tramo${c.sinMarea > 1 ? "s" : ""} sin marea)</small>` : ""}</span></div>`;
  }

  // Tendencia: una linea (sube/baja + minimo esperado en TODOS los tramos); la tabla, al tocar.
  let tend = "";
  c.minimo = null;
  if (f?.tend) {
    const rio = f.tend[f.tend.length - 1].flecha;
    const val = (x) => sinCal ? x.agua : x.quilla;
    for (const g of c.filas) for (const x of g.tend ?? []) if (!c.minimo || val(x) < val(c.minimo.x)) c.minimo = { g, x };
    const min = c.minimo;
    const celda = (x, campo) => `<td class="${sinCal ? "" : CLASE[x.estado] ?? ""}"><span class="tv">${m2(x[campo])}</span></td>`;
    const reales = f.estsTend.map((e) => `${nom(e.id)} ${hora(e.l.ts)}`).join(" y ");
    tend = `<details class="tend-d" data-clave="tend-d"><summary>
      <span class="tend-linea"><span class="rio">${ic(rio)}</span>El río <strong>${RIO[rio]}</strong> en las próximas 3 h <small>(predicción propia)</small></span>
      <span class="tend-linea tend-min ${sinCal ? "" : CLASE[min.x.estado] ?? ""}">Mínimo esperado en 3 h: <strong>${m2(min.x.agua)} m</strong> en ${esc(min.g.t.nombre)}${sinCal ? "" : ` · quedan ${m2(min.x.quilla)} m bajo la quilla`} <small>(lado seguro)</small></span>
      <span class="chev">${ic("chev")}</span></summary>
      <div class="tendencia"><div class="tend-tit">Hora por hora · ${esc(f.t.nombre)}</div>
      <table class="tend-tabla"><tr><th></th><th>ahora</th>${f.tend.map((x) => `<th>en ${x.h} h<small>${hora(x.t)}</small></th>`).join("")}</tr>
        <tr><th>agua</th><td class="${sinCal ? "" : CLASE[f.estado] ?? ""}"><span class="tv">${m2(f.agua)}</span></td>${f.tend.map((x) => celda(x, "agua")).join("")}</tr>
        ${sinCal ? "" : `<tr><th>quilla</th><td class="${CLASE[f.estado] ?? ""}"><span class="tv">${m2(f.quilla)}</span></td>${f.tend.map((x) => celda(x, "quilla")).join("")}</tr>`}
        <tr class="tend-flecha"><th></th><td></td>${f.tend.map((x) => `<td>${FLECHA[x.flecha]}</td>`).join("")}</tr></table>
      <p class="nota">Del lado seguro: predicción menos el error medido (${ERROR_TENDENCIA.map((e) => m2(e)).join(" / ")} m). Corregida con lo real de ${reales}${f.estsTend.length === 1 ? " (con una sola estación)" : ""}. No es oficial. ${info("tendencia")}</p></div></details>`;
  } else if (f) tend = `<p class="nota">Tendencia 3 h: sin datos (falta marea reciente o las componentes de marea).</p>`;

  const nb = cd?.balizas.length ?? 0, nr = cd?.radio.length ?? 0;
  const resumen = `<section class="tarjeta" id="sec-resumen">
    <h2 class="titulo">Resumen <span>${sinCal ? "sin calado" : `calado ${m2(c.calado)} m${aj.unidad === "ft" ? ` (${n1(aj.calado)} ft)` : ""} · margen ${m2(c.margen)}`}</span></h2>
    ${crit}${tend}${vientoResumen(ix)}${pausaNota("tramo")}
    ${cd ? `<button type="button" class="ir-renglon" data-ir="sec-novedades">${ic("campana")}<span>${nb} baliza${nb === 1 ? "" : "s"} con novedad · ${nr} radioaviso${nr === 1 ? "" : "s"}${cd.nuevas.size ? ' <span class="punto"></span>' : ""}</span>${ic("chev")}</button>` : ""}
    ${sinCal ? `<button type="button" class="cargar-calado" data-abrir-ajustes="1">${ic("engranaje")}Cargá tu calado</button>` : ""}
  </section>`;

  // Estaciones sin dato nuevo: se dice una sola vez arriba de la lista (en cada tramo, solo un icono).
  const grupos = new Map();
  for (const g of c.filas) {
    let k = null;
    if (g.estado === "gris") k = `${nom(g.t.estacion_1)} y ${nom(g.t.estacion_2)} sin dato nuevo|sin marea`;
    else if (g.frescas.length === 1) { const otra = g.ests.find((e) => e.id !== g.usada.id); k = `${nom(otra.id)} sin dato nuevo|usan solo ${nom(g.usada.id)}`; }
    if (k) (grupos.get(k) ?? grupos.set(k, []).get(k)).push(g.t);
  }
  const ult = Math.max(...tramos.map((t) => Number(t.km_hasta)));
  const avisosEst = [...grupos.entries()].map(([k, ts]) => {
    const [quien, que] = k.split("|");
    const desde = Math.min(...ts.map((t) => Number(t.km_desde))), hasta = Math.max(...ts.map((t) => Number(t.km_hasta)));
    const cuales = ts.length === 1 ? `${esc(ts[0].nombre)} ${que.replace("usan", "usa")}` : `los tramos del km ${kmTxt(desde)} ${hasta >= ult ? "en adelante" : `al ${kmTxt(hasta)}`} ${que}`;
    return `<div class="aviso-est">${ic("alerta")}<span>${esc(quien)}: ${cuales}.</span></div>`;
  }).join("");

  const filas = c.filas.map((g) => {
    const t = g.t, gris = g.estado === "gris", una = g.frescas.length === 1;
    const marcas = `${t.tiene_roca ? `<span class="mt" title="zona de roca">${IC_ROCA}</span>` : ""}${t.prof_natural ? `<span class="mt" title="profundidad natural">${IC_NATURAL}</span>` : ""}${una ? `<span class="mt una" title="con una sola estación">1</span>` : ""}`;
    let est;
    if (gris) est = `${nom(t.estacion_1)} y ${nom(t.estacion_2)} sin dato nuevo de marea`;
    else if (una) { const otra = g.ests.find((e) => e.id !== g.usada.id); est = `con una sola estación: ${nom(g.usada.id)} ${m2(g.usada.l.marea_m)} m a las ${hora(g.usada.l.ts)} (${nom(otra.id)} sin dato nuevo)`; }
    else { const otra = g.frescas.find((e) => e !== g.usada); est = `marea ${nom(g.usada.id)} ${m2(g.usada.l.marea_m)} m a las ${hora(g.usada.l.ts)} (la más baja; ${nom(otra.id)} ${m2(otra.l.marea_m)})`; }
    return `<details class="tramo-d ${CLASE[g.estado] ?? ""} ${gris ? "gris" : ""} ${g === f ? "es-critico" : ""}" data-clave="tramo-${t.orden}"><summary>
      <span class="tr-nom"><span class="tr-n">${esc(t.nombre)}</span>${marcas}<small>km ${kmTxt(t.km_desde)}–${kmTxt(t.km_hasta)}</small></span>
      <span class="tr-val"><span class="tr-agua">${gris ? "–" : m2(g.agua)}</span><small>${gris ? "sin marea" : "agua"}</small></span>
      ${sinCal ? "" : `<span class="tr-val"><span class="tr-quilla">${gris ? "–" : m2(g.quilla)}</span><small>quilla</small></span>`}
      </summary><div class="detalle">Profundidad ${m2(Number(t.profundidad_m))} m (relevamiento ${esc(t.relevamiento)}) · ancho ${n0(Number(t.ancho_m))} m<br>${est}${t.tiene_roca ? `<br>${IC_ROCA} zona de roca: km ${esc(t.roca_km)}` : ""}${t.prof_natural ? `<br>${IC_NATURAL} profundidad natural${Number(t.natural_desde_km) > Number(t.km_desde) ? ` desde km ${kmTxt(t.natural_desde_km)}` : ""}` : ""}</div></details>`;
  }).join("");
  const relevs = [...new Set(tramos.map((t) => t.relevamiento))].join(", ");
  const tramosHtml = `<section class="tarjeta" id="sec-agua">
    <h2 class="titulo">Agua por tramo <span>${sinCal ? "metros de agua" : "agua · bajo la quilla (m)"}</span></h2>${pausaNota("tramo")}
    ${relevNuevo(d) ? `<div class="ya-lo-vi"><span class="nota" style="margin:0"><strong>La CARP publicó un relevamiento nuevo</strong> (${esc(relevs)}). La tabla ya está actualizada.</span><button type="button" class="primario" id="btn-relev-visto">Visto</button></div>` : ""}
    ${avisosEst}
    <div class="tramos">${filas}</div>
    <p class="nota">Referencia, no oficial · prof. CARP ${esc(relevs.replace(/^(\p{L}{3})\p{L}*/u, "$1."))} ${info("agua")}</p>
  </section>`;
  return { c, resumen, tramos: tramosHtml };
}
// Para las pruebas: el resumen y la lista juntos.
function aguaSec(d, ix, aj) { const r = canalAgua(d, ix, aj, null); return r.resumen + r.tramos; }

// ---------- REMAGA 2019: informacion fija (verificada contra el texto del Boletin Oficial, 22/03/2019) ----------
const ZONAS_CRUCE = [
  { id: "g1", titulo: "Esloras de hasta 120 m", art: "2.11.1", hasta: 120, tolerancia: true,
    km: [[47.8, 52.0], [55.5, 62.3], [80.1, 83.8], [86.2, 93.0], [104.2, 106.8], [107.6, 110.5], [116.6, 145.5]] },
  { id: "g2", titulo: "Más de 120 m y hasta 200 m", art: "2.11.2", hasta: 200, tolerancia: true,
    km: [[57.5, 61.5], [86.2, 93.0], [107.6, 110.5], [118.2, 145.5]] },
  { id: "g3", titulo: "Más de 200 m y hasta 245 m", art: "2.11.3", hasta: 245, tolerancia: false,
    km: [[57.5, 60.5], [88.1, 91.1], [107.6, 110.5], [118.2, 145.5]] },
  { id: "g4", titulo: "Mayores que el buque de diseño (más de 245 m de eslora o 32,60 m de manga)", art: "2.11.4",
    km: [[57.5, 60.5], [88.1, 91.1], [118.2, 145.5]] },
];
const DISENO = { eslora: 245, manga: 32.60 }; // art. 1.3
const TOLERANCIA_CRUCE = 0.10;               // art. 2.11: 10 % en 2.11.1 y 2.11.2
// Grupo de zonas de cruce segun eslora y manga. null = falta la eslora.
function grupoCruce(eslora, manga) {
  if ((manga ?? 0) > DISENO.manga || (eslora ?? 0) > DISENO.eslora) return { g: ZONAS_CRUCE[3], tol: false };
  if (eslora == null) return null;
  for (const g of ZONAS_CRUCE.slice(0, 3)) {
    if (eslora <= g.hasta) return { g, tol: false };
    if (g.tolerancia && eslora <= g.hasta * (1 + TOLERANCIA_CRUCE)) return { g, tol: true };
  }
  return { g: ZONAS_CRUCE[3], tol: false };
}

// Tabla I (art. 2.10): calado admisible. Si eslora y manga caen en filas distintas, manda la mas restrictiva.
const TABLA_I = [
  { calado: 9.45, eslora: [245, 255], manga: [0, 32.60] },
  { calado: 9.14, eslora: [245, 255], manga: [32.60, 35.00] },
  { calado: 8.84, eslora: [255, 266], manga: [35.00, 41.00] },
  { calado: 8.53, eslora: [266, 277], manga: [41.00, 44.00] },
];
const esGrande = (eslora, manga) => (eslora ?? 0) > DISENO.eslora || (manga ?? 0) > DISENO.manga;
function caladoAdmisible(eslora, manga) {
  if (!esGrande(eslora, manga)) return null;
  if ((eslora ?? 0) > 277 || (manga ?? 0) > 44) return { fuera: true };
  const porEslora = eslora == null || eslora <= DISENO.eslora ? null : TABLA_I.find((f) => eslora > f.eslora[0] && eslora <= f.eslora[1]).calado;
  const porManga = manga == null ? null : TABLA_I.find((f) => manga <= f.manga[1] && (manga > f.manga[0] || f.manga[0] === 0)).calado;
  const vals = [porEslora, porManga].filter((x) => x != null);
  return { calado: Math.min(...vals), porEslora, porManga, falta: eslora == null ? "eslora" : manga == null ? "manga" : null };
}
const MAREA_MIN_GRANDE = 0.60, MAREA_MIN_REDUCIDA = 0.30; // art. 2.10 y nota de la Tabla I
const VIS_MIN_GRANDE = 8000;                              // Tabla II: visibilidad no inferior a 8 km
const VIENTO_MAX_GRANDE_KN = 25 / 1.852;                  // Tabla II: maximo 25 km/h (13,5 kn)

// Tabla II "ahora": visibilidad pronosticada de esta hora (la mas baja de los modelos) y viento real de Norden.
function tablaII(d, ix, ahora = Date.now()) {
  const vm = visMapa(d.vis), h = Math.floor(ahora / 3600e3) * 3600e3;
  const vis = vm.get(h) ?? null;
  const [w] = ix.norden?.viento ?? [];
  const viento = w && !esViejo(w.ts) ? w.viento_kn : null;
  const fallas = [], faltan = [];
  if (vis == null) faltan.push("visibilidad"); else if (vis < VIS_MIN_GRANDE) fallas.push("visibilidad");
  if (viento == null) faltan.push("viento"); else if (viento > VIENTO_MAX_GRANDE_KN) fallas.push("viento");
  return { vis, viento, vientoTs: w?.ts, fallas, faltan, cumple: !fallas.length && !faltan.length };
}
// Marea mas baja ahora entre las estaciones con dato nuevo.
function mareaMasBaja(ix) {
  let m = null;
  for (const id of ["norden", "colonia", "conchillas", "carmelo"]) {
    const l = (ix[id]?.marea ?? [])[0];
    if (l && l.marea_m != null && !esViejo(l.ts) && (!m || l.marea_m < m.v)) m = { id, v: l.marea_m, ts: l.ts };
  }
  return m;
}

// Fondeaderos (art. 2.13)
const FONDEO_NORMAL = [
  { tramo: "Canal Principal", km: [124.5, 130.2] }, { tramo: "Canal Principal", km: [137.3, 141.4] },
];
// Radio (capitulo III). Horas de Uruguay (= huso +3 del REMAGA).
const BOLETINES = [
  { est: "L2G", horas: ["00:05", "04:05", "08:05", "12:05", "16:05", "20:05"], que: "disposiciones de la PNA, radioavisos y boletín meteorológico" },
  { est: "CWC22", horas: ["00:03", "12:03", "18:33"], que: "boletín meteorológico y avisos náuticos locales" },
];
const minutosUY = (ms) => (((ms / 60000 - 180) % 1440) + 1440) % 1440; // Uruguay = UTC-3, sin horario de verano
// Proximo horario de una lista ("HH:MM") despues de "ahora": { hora, enMin, manana }
function proximaHora(horas, ahora = Date.now()) {
  const m = minutosUY(ahora);
  const mins = horas.map((h) => { const [a, b] = h.split(":").map(Number); return a * 60 + b; }).sort((x, y) => x - y);
  const sig = mins.find((x) => x > m);
  const objetivo = sig ?? mins[0] + 1440;
  const hh = (objetivo % 1440);
  return { hora: `${String(Math.floor(hh / 60)).padStart(2, "0")}:${String(hh % 60).padStart(2, "0")}`, enMin: Math.round(objetivo - m), manana: sig == null };
}
const proximaAltura = (ahora = Date.now()) => proximaHora(Array.from({ length: 24 }, (_, i) => `${String(i).padStart(2, "0")}:05`), ahora);
const enCuanto = (min) => min < 60 ? `en ${min} min` : `en ${Math.floor(min / 60)} h ${min % 60} min`;
function proximoBoletin(ahora = Date.now()) {
  return BOLETINES.map((b) => ({ ...b, ...proximaHora(b.horas, ahora) })).sort((a, b) => a.enMin - b.enMin);
}

const kmR = ([a, b]) => `km ${kmTxt(a)} – ${kmTxt(b)}`;
const tilde = (ok) => ok ? `<span class="ok-r">✓</span>` : `<span class="mal-r">✗</span>`;
function remagaSecs(d, ix, aj) {
  const eslora = aj.eslora ?? null, manga = aj.manga ?? null, calado = caladoM(aj);
  const out = [];

  // 1. Buque grande (solo si corresponde)
  if (esGrande(eslora, manga)) {
    const adm = caladoAdmisible(eslora, manga), t2 = tablaII(d, ix), mb = mareaMasBaja(ix);
    let cuerpo, okCalado = true, mMin = MAREA_MIN_GRANDE;
    if (adm.fuera) {
      okCalado = false;
      cuerpo = `<p><strong>Fuera de la Tabla I</strong> (más de 277 m de eslora o 44 m de manga): hay que presentar con antelación la documentación y los estudios técnicos a las Autoridades Marítimas y obtener la autorización del Administrador del Canal.</p>`;
    } else {
      okCalado = calado == null || calado <= adm.calado;
      if (calado != null && calado < adm.calado) mMin = MAREA_MIN_REDUCIDA;
      cuerpo = `<p>Calado máximo (Tabla I): <strong>${m2(adm.calado)} m</strong>${adm.porEslora != null && adm.porManga != null && adm.porEslora !== adm.porManga ? ` <small>(por eslora ${m2(adm.porEslora)} · por manga ${m2(adm.porManga)}: manda el más restrictivo)</small>` : ""}${adm.falta ? ` <small>· cargá la ${adm.falta} para el cálculo completo</small>` : ""}</p>
        ${calado == null ? `<p class="nota">Cargá tu calado para compararlo.</p>` : okCalado ? `<p>${tilde(true)} Tu calado ${m2(calado)} m está dentro del admitido.</p>` : `<p class="aviso-r">${ic("alerta")}<span>Tu calado ${m2(calado)} m <strong>supera el admitido</strong> (${m2(adm.calado)} m).</span></p>`}`;
    }
    const okMarea = mb != null && mb.v >= mMin;
    cuerpo += `<p>Marea mínima: <strong>${m2(mMin)} m</strong> sobre el cero LIMB${mMin === MAREA_MIN_REDUCIDA ? " (reducida: calás menos de lo admitido)" : ""}<br>
      ${mb ? `${tilde(okMarea)} Ahora la más baja: ${NOM_CORTO[mb.id]} ${m2(mb.v)} m (${hora(mb.ts)})` : "Sin marea reciente: no se puede comparar."}</p>
      <p>Ahora (Tabla II): ${t2.cumple ? `${tilde(true)} <strong>se cumple</strong>` : t2.fallas.length ? `${tilde(false)} <strong>no se cumple</strong> (${t2.fallas.join(" y ")})` : `<strong>no se puede evaluar</strong> (falta ${t2.faltan.join(" y ")})`}<br>
      · Visibilidad pronosticada: ${t2.vis == null ? "sin dato" : `${fmtVis(t2.vis)} km ${tilde(t2.vis >= VIS_MIN_GRANDE)}`} <small>(hace falta 8 km o más)</small><br>
      · Viento real en Norden: ${t2.viento == null ? "sin dato nuevo" : `${n1(t2.viento)} kn ${tilde(t2.viento <= VIENTO_MAX_GRANDE_KN)}`} <small>(máximo 25 km/h = 13,5 kn)</small><br>
      · Dirección: no se evalúa</p>
      <p class="nota">REMAGA 2019, art. 2.10 y Tablas I y II ${info("remaga")}</p>`;
    const okAhora = okCalado && okMarea && t2.cumple;
    out.push(plegable("sec-grande", "Buque grande", `${adm.fuera ? "fuera de la Tabla I" : `calado máx. ${m2(adm.calado)} m`} · ${okAhora ? "✓ ahora se cumple" : "✗ ahora no"}`, cuerpo));
  }

  // 2. Zonas de cruce
  const gc = grupoCruce(eslora, manga);
  const tabla = (g) => `<ul class="km-lista">${g.km.map((r) => `<li>${kmR(r)}</li>`).join("")}</ul>`;
  const completa = ZONAS_CRUCE.map((g) => `<h3 class="sub">${esc(g.titulo)} <small>(art. ${g.art})</small></h3>${tabla(g)}`).join("");
  const quien = `<h3 class="sub">Quién se corre (art. 2.12)</h3><ul class="reglas">
    <li><strong>Km 39 a 93:</strong> se aguanta o maniobra el buque que entró por el km 39 (el que sube). Salvo que haya entrado con el río creciendo: ahí se aguanta el que baja, excepto que vaya cargado y regular la marcha le comprometa el margen bajo la quilla (art. 2.9) o la marea mínima (art. 2.10). Se coordina puente a puente y se informa a las estaciones costeras.</li>
    <li><strong>Km 93 a 118,2:</strong> maniobra o regula su marcha el que navega aguas arriba (en sentido creciente del kilometraje).</li>
    <li>Prohibido el cruce en todas las curvas y fuera de las zonas habilitadas (art. 2.7.5).</li>
    <li>Franqueo de buques de cualquier dimensión: previa comunicación puente a puente, a criterio de los capitanes, con uno navegando por fuera del canal si la profundidad lo permite; se informa a las estaciones costeras (art. 2.11.5).</li></ul>`;
  const fijo = `<p class="nota">Zonas señalizadas: km 57,5 – 60,5 (solera 188 m) y km 88,1 – 91,1 (solera 178 m). Junto a esta última, sobre el veril rojo, hay una zona lateral de 7,15 m. Si los dos buques son distintos, se usa la zona del más comprometido.</p>`;
  const cuerpoCruce = gc
    ? `<p>Tu buque${eslora != null ? ` (${n0(eslora)} m${manga != null ? ` × ${n1(manga)} m` : ""})` : ""}: <strong>${esc(gc.g.titulo)}</strong> <small>(art. ${gc.g.art}${gc.tol ? ", con la tolerancia del 10 %" : ""})</small></p>${tabla(gc.g)}${fijo}
       <details class="ver-tabla" data-clave="cruce-completa"><summary>Ver la tabla completa</summary>${completa}</details>${quien}`
    : `<p class="nota">Cargá la eslora en Más → Ajustes para ver solo tus zonas.</p>${completa}${fijo}${quien}`;
  out.push(plegable("sec-cruce", "Zonas de cruce", gc ? `${eslora != null ? `${n0(eslora)} m` : "tu buque"}: ${gc.g.km.length} zonas` : "sin eslora: tabla completa",
    cuerpoCruce + `<p class="nota">REMAGA 2019, art. 2.11 y 2.12 ${info("remaga")}</p>`));

  // 3. Radio
  const pb = proximoBoletin(), pa = proximaAltura();
  const cuerpoRadio = `<p>Escucha permanente: <strong>canal 16</strong> + canal de trabajo <strong>81</strong> (art. 3.7).</p>
    <h3 class="sub">Próximos boletines (canal 15, previo aviso por canal 16)</h3><ul class="reglas">
    ${pb.map((b) => `<li><strong>${b.est} ${b.hora}</strong>${b.manana ? " (mañana)" : ""} — ${b.que} <small>(${enCuanto(b.enMin)})</small><br><small>todos: ${b.horas.join(" · ")}</small></li>`).join("")}
    <li><strong>L2G cada hora a los :05</strong> — altura de agua y tendencia <small>(próximo ${pa.hora}, ${enCuanto(pa.enMin)})</small></li></ul>
    <h3 class="sub">Estaciones</h3><ul class="reglas">
    <li><strong>Km 39 a 93 · Zona S-1:</strong> Buenos Aires Prefectura Naval Radio · <strong>L2G</strong> · canales 14, 16 y 81</li>
    <li><strong>Km 93 a 145,5 · Zona N-2:</strong> Control Carmelo Prefectura Radio · <strong>CWC22</strong> · canales 11, 16 y 81</li></ul>
    <h3 class="sub">Puntos de información (ETA y hora de paso, canal 81)</h3>
    <p>km 39 · 60,1 · 80,1 · 89,6 · 93 · 118,2 · 134,2 (Paraná Guazú) · 143,2 (Sauce) · 145,5</p>
    <p class="nota">REMAGA 2019, capítulo III (art. 3.5, 3.7, 3.9 y 3.13) ${info("remaga")}</p>`;
  out.push(plegable("sec-radio", "Radio", `próximo: ${pb[0].est} ${pb[0].hora}`, cuerpoRadio));

  // 4. Fondeaderos
  const entra = (maxE, maxM) => eslora == null && manga == null ? "" : ` ${tilde((eslora == null || eslora <= maxE) && (manga == null || maxM == null || manga <= maxM))}`;
  const cuerpoFondeo = `<h3 class="sub">Uso normal, fuera del canal (art. 2.13.1)</h3><ul class="reglas">
    ${FONDEO_NORMAL.map((f) => `<li><strong>${kmR(f.km)}</strong> · ${f.tramo}: máximo 3 buques de hasta 277 m de eslora y 44 m de manga · profundidad mayor a 10,36 m · a criterio de la Autoridad Marítima${entra(277, 44)}</li>`).join("")}</ul>
    <h3 class="sub">Emergencia, fuera del canal (art. 2.13.2)</h3><ul class="reglas">
    <li><strong>${kmR([108.3, 109.2])}</strong> · Canal del Infierno, veril rojo · profundidad mayor a 10,36 m<br>
      máximo 1 buque subiendo de hasta 277 m × 44 m${entra(277, 44)} <em>o</em> 1 buque bajando de hasta 185 m de eslora (manga sin límite)${entra(185, null)}</li>
    <li><strong>${kmR([84.7, 85.7])}</strong> · Pozos de San Juan, veril rojo, área demarcada con señales especiales amarillas · profundidad 7,15 m (23'06")<br>
      máximo 2 buques de hasta 255 m de eslora (manga sin límite)${entra(255, null)}</li></ul>
    ${eslora == null && manga == null ? `<p class="nota">Cargá eslora y manga en Más → Ajustes para ver si tu buque entra.</p>` : ""}
    <p class="nota">REMAGA 2019, art. 2.13 ${info("remaga")}</p>`;
  out.push(plegable("sec-fondeo", "Fondeaderos", "2 normales · 2 de emergencia", cuerpoFondeo));
  return out.join("");
}

// ---------- visibilidad pronosticada (Open-Meteo: ECMWF 9 km y GFS) ----------
// Limites del REMAGA 2019. Para cambiarlos, tocar solo estos dos numeros (en metros).
const VIS_ROJO = 1000;     // art. 2.7.3: minimo para iniciar la navegacion (para todos)
const VIS_AMARILLO = 3000; // elegido por Diego (buque comun o sin buque cargado)
// Buque grande (Tabla II): amarillo hasta VIS_MIN_GRANDE (8 km).
const visAmarillo = () => esGrande(aguaAj.eslora ?? null, aguaAj.manga ?? null) ? VIS_MIN_GRANDE : VIS_AMARILLO;
const VIS_CORRIDA_ATRASADA_H = 18; // normal: 7 a 14 h (corrida cada 6 h, llega ~7 h despues)
const claseVis = (m) => m == null ? "vis-sd" : m < VIS_ROJO ? "vis-rojo" : m < visAmarillo() ? "vis-amarillo" : "vis-ok";
// En km, una decimal redondeada para abajo (del lado seguro); de 10 km para arriba "+10".
const fmtVis = (m) => m == null ? "s/d" : m >= 10000 ? "+10" : (Math.floor(m / 100) / 10).toLocaleString("es-UY");
const chipVis = (m, km = "") => `<span class="vis ${claseVis(m)}">${fmtVis(m)}${m == null ? "" : km}</span>`;
// Por hora, el valor MAS BAJO de los modelos que tengan dato (errar del lado seguro).
function visMapa(filas) {
  const m = new Map();
  for (const f of filas ?? []) {
    if (f.visibilidad_m == null) continue;
    const t = new Date(f.hora).getTime(), a = m.get(t);
    m.set(t, a == null ? f.visibilidad_m : Math.min(a, f.visibilidad_m));
  }
  return m;
}
// Primera hora con menos de VIS_ROJO en las proximas 12 h (para el cartel de arriba).
function nieblaProxima(filas) {
  const ahora = Date.now();
  return [...visMapa(filas).entries()].filter(([t, v]) => t >= ahora - 30 * 60000 && t <= ahora + 12 * 3600e3 && v < VIS_ROJO)
    .map(([t]) => t).sort((a, b) => a - b)[0] ?? null;
}

// ---------- pronostico ----------
// Tormenta: solo si al menos 2 de los 3 modelos la dan (con uno solo saldria casi todos los dias).
const TORMENTA_MIN_MODELOS = 2;
const hayTormenta = (p) => p.tormenta >= TORMENTA_MIN_MODELOS;
// El icono de tormenta/lluvia va chiquito al lado de la hora (sin renglon aparte, asi no queda hueco).
const iconoHora = (p) => hayTormenta(p) ? `<span class="ic-h" title="${p.tormenta} de ${p.n} modelos dan tormenta">${ic("tormenta")}</span>`
  : p.lluvia >= 0.5 ? `<span class="ic-h lluvia" title="lluvia">${ic("lluvia")}</span>` : "";
const columna = (p, nuevoDia) => `<div class="col ${nuevoDia ? "nuevo-dia" : ""}">
    <div class="h">${hora(p.t).slice(0, 2)}h${iconoHora(p)}</div>${bf(p.v)}<div class="g">${n0(p.g)}</div>
    <div class="dir">${flecha(p.dir)}${p.dir == null ? "" : cardinal(p.dir)}</div>
    ${chipVis(p.vis)}</div>`;
const cabecera = `<div class="col cab"><div class="h">hora</div><div style="min-height:27px;display:grid;align-items:center">viento</div><div class="g">ráfaga</div><div class="dir" style="min-height:34px;align-content:center">de</div><div class="vis-cab">vis. km</div></div>`;
const tiraHoras = (hs, marcarDia) => {
  let ant = fDiaClave.format(new Date(hs[0].t));
  return `<div class="tira">${cabecera}${hs.map((p) => { const k = fDiaClave.format(new Date(p.t)), n = marcarDia && k !== ant; ant = k; return columna(p, n); }).join("")}</div>`;
};
// v29: diferencia de los modelos contra lo medido en Norden (ultimos 7 dias, "Promedio de los 3", pronosticos de 0 a 24 h).
// Solo se avisa; los numeros del pronostico NO se corrigen.
const SESGO_MIN_KN = 2, SESGO_MIN_DIAS = 5;
const NOM_MOD = { ecmwf: "ECMWF", gfs: "GFS", icon: "ICON" };
function sesgoModelos(err, ahora = Date.now()) {
  const desde7 = new Date(ahora - 7 * 864e5).toISOString().slice(0, 10);
  const de = (m) => {
    const fs = (err ?? []).filter((e) => e.modelo === m && e.dia >= desde7 && e.horas_comparadas > 0);
    const n = fs.reduce((x, f) => x + f.horas_comparadas, 0);
    return n ? { ses: fs.reduce((x, f) => x + f.error_medio * f.horas_comparadas, 0) / n, dias: new Set(fs.map((f) => f.dia)).size } : null;
  };
  const p = de("promedio");
  if (!p || p.dias < SESGO_MIN_DIAS || Math.round(Math.abs(p.ses) * 10) / 10 < SESGO_MIN_KN) return null;
  return { ...p, modelos: Object.keys(NOM_MOD).map((m) => [m, de(m)]).filter(([, x]) => x) };
}
function notaSesgo(err) {
  const s = sesgoModelos(err);
  if (!s) return "";
  const det = s.modelos.map(([m, x]) => `${NOM_MOD[m]} ${x.ses >= 0 ? "+" : "−"}${n1(Math.abs(x.ses))}`).join(" · ");
  return `<p class="nota-sesgo">${ic("alerta")}<span>Últimos 7 días: los modelos pronosticaron en promedio <strong>${n1(Math.abs(s.ses))} kn ${s.ses < 0 ? "menos" : "más"}</strong> que lo medido en Norden. ${info("sesgo", det, s.dias)}</span></p>`;
}
function pronostico(filas, config, vis, err) {
  const punto = config?.find((c) => c.clave === "punto_pronostico")?.valor;
  const vm = visMapa(vis);
  const ph = porHora(filas).filter((p) => p.t >= Date.now() - 3600e3).map((p) => ({ ...p, vis: vm.get(p.t) ?? null }));
  if (!ph.length) return `<section class="tarjeta"><h2 class="titulo">Pronóstico</h2><p class="nota">Sin pronóstico disponible.</p></section>`;
  const prox = ph.slice(0, 24);
  const dias = new Map();
  const hoy = fDiaClave.format(new Date());
  for (const p of ph) { const k = fDiaClave.format(new Date(p.t)); if (k !== hoy) (dias.get(k) ?? dias.set(k, []).get(k)).push(p); }
  // Renglones por dia desde manana (hoy ya esta en la tira de 24 h), cerrados de entrada.
  const filasDia = [...dias.entries()].slice(0, 4).map(([k, hs], i) => {
    const vMax = Math.max(...hs.map((p) => p.v ?? 0)), gMax = Math.max(...hs.map((p) => p.g ?? 0));
    const conDir = hs.filter((p) => p.dir != null);
    const dir = dirMedia(conDir.map((p) => p.dir), conDir.map((p) => p.v ?? 1)); // predominante, pesada por el viento
    const tor = hs.some(hayTormenta);
    const vs = hs.map((p) => p.vis).filter((x) => x != null), vMin = vs.length ? Math.min(...vs) : null;
    return `<details class="dia" data-clave="dia-${k}"><summary>
      <span class="nom">${i === 0 ? "Mañana" : esc(fD.format(new Date(hs[0].t)))}${hs.length < 20 ? `<small>hasta ${hora(hs.at(-1).t).slice(0, 2)} h</small>` : ""}${tor ? `<small class="tor-dia">${ic("tormenta")}tormenta</small>` : ""}</span>
      ${bf(vMax)}<span class="raf">r ${n0(gMax)}</span>
      <span class="dd">${flecha(dir)}${dir == null ? "" : cardinal(dir)}</span>
      <span class="vis-dia" title="visibilidad mínima del día"><small>vis mín</small>${chipVis(vMin, " km")}</span>
      <span class="chev">${ic("chev")}</span></summary>
      ${tiraHoras(hs, false)}</details>`;
  }).join("");
  const modelos = [...new Set(filas.map((f) => f.modelo))].sort();
  const corridas = modelos.map((mo) => { const c = filas.find((f) => f.modelo === mo)?.corrida; return `${mo.toUpperCase()} ${c ? fechaHora(c) : "?"}`; });
  const sinVis = !prox.some((p) => p.vis != null);
  // De que corrida sale la visibilidad (va dentro de la (i)). Atrasada = mas de 18 h (se perdio al menos una corrida).
  const cv = [...new Set((vis ?? []).map((f) => f.modelo))].sort().map((mo) => {
    const c = (vis ?? []).filter((f) => f.modelo === mo).map((f) => f.corrida).sort().pop();
    return { mo: mo === "ecmwf" ? "ECMWF" : mo.toUpperCase(), c, atrasada: minDesde(c) > VIS_CORRIDA_ATRASADA_H * 60 };
  });
  const corrVis = cv.map((x) => `${x.mo} de las ${hora(x.c)}${fDiaClave.format(new Date(x.c)) !== fDiaClave.format(new Date()) ? ` del ${fD.format(new Date(x.c))}` : ""}${x.atrasada ? " (atrasada)" : ""}`).join(" · ");
  const atrasadas = cv.filter((x) => x.atrasada).map((x) => x.mo);
  return `<section class="tarjeta" id="sec-pron">
    <h2 class="titulo">Pronóstico <span>próximas 24 h · ${esc(punto?.nombre ?? "Norden")}</span></h2>
    ${notaSesgo(err)}${tiraHoras(prox, true)}
    ${pausaNota("niebla")}<p class="nota nota-vis">${sinVis ? "<strong>Visibilidad: sin dato.</strong>" : "Visibilidad pronosticada, no medida"}${atrasadas.length ? ` · <span class="corrida-vieja">${atrasadas.join(" y ")} atrasada${atrasadas.length > 1 ? "s" : ""}</span>` : ""} ${info("vis", corrVis)}</p>
    <div class="dias">${filasDia}</div>
    <p class="nota">Promedio de los modelos · ${corridas.join(" · ")} ${info("pronostico")}</p>
  </section>`;
}

// ---------- grafico de lineas en SVG (sin librerias) ----------
const graficos = {};
function grafico(id, lecturaId, { series, banda, zonas = [], t0, t1, fmtV, H = 190 }) {
  const G = { W: 360, H, iz: 34, de: 8, ar: 8, ab: 22 };
  const todos = series.flatMap((s) => s.puntos.map((p) => p[1])).concat(banda ? banda.flatMap((p) => [p[1], p[2]]) : []).filter((x) => x != null);
  if (!todos.length) return `<p class="nota">Sin datos en las últimas 24 h.</p>`;
  // La escala incluye el limite de las zonas (tu minimo del rio) para que se vea la linea de corte.
  const lims = zonas.flatMap((z) => [z.y0, z.y1]).filter((x) => x != null);
  let y0 = Math.min(...todos, ...lims), y1 = Math.max(...todos, ...lims);
  const pad = Math.max((y1 - y0) * 0.1, 0.05); y0 -= pad; y1 += pad;
  const X = (t) => G.iz + (t - t0) / (t1 - t0) * (G.W - G.iz - G.de), Y = (v) => G.ar + (1 - (v - y0) / (y1 - y0)) * (G.H - G.ar - G.ab);
  const camino = (pts, cortar) => { let d = "", a = null; for (const [t, v] of pts) { if (v == null) { a = null; continue; } d += `${a == null || t - a > cortar ? "M" : "L"}${X(t).toFixed(1)},${Y(v).toFixed(1)}`; a = t; } return d; };
  let s = `<svg viewBox="0 0 ${G.W} ${G.H}" role="img" aria-label="gráfico" data-graf="${id}">`;
  for (const z of zonas) { const a = Math.max(z.y0 ?? y0, y0), b = Math.min(z.y1 ?? y1, y1); if (b > a) s += `<rect x="${G.iz}" width="${G.W - G.iz - G.de}" y="${Y(b)}" height="${Y(a) - Y(b)}" style="fill:${z.relleno}"/>`; }
  const bruto = (y1 - y0) / 4, pot = 10 ** Math.floor(Math.log10(bruto)), paso = [1, 2, 2.5, 5, 10].map((k) => k * pot).find((k) => k >= bruto);
  for (let v = Math.ceil(y0 / paso) * paso; v <= y1; v += paso) s += `<line class="eje" x1="${G.iz}" x2="${G.W - G.de}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${G.iz - 4}" y="${Y(v) + 3}" text-anchor="end">${fmtV(Math.round(v / paso) * paso + 0)}</text>`;
  for (let t = Math.ceil(t0 / 108e5) * 108e5; t <= t1; t += 108e5) s += `<text x="${X(t)}" y="${G.H - 6}" text-anchor="middle">${hora(t).slice(0, 2)}h</text>`;
  if (banda?.length) s += `<polygon points="${banda.map(([t, , hi]) => `${X(t).toFixed(1)},${Y(hi).toFixed(1)}`).concat(banda.slice().reverse().map(([t, lo]) => `${X(t).toFixed(1)},${Y(lo).toFixed(1)}`)).join(" ")}" style="fill:var(--serie2);opacity:.18"/>`;
  for (const se of series) s += `<path d="${camino(se.puntos, se.cortarMin * 60000)}" fill="none" style="stroke:${se.color};stroke-width:${se.ancho ?? 2};stroke-linecap:round;stroke-linejoin:round${se.punteada ? ";stroke-dasharray:5 4" : ""}"/>`;
  s += `<line class="cruz" x1="0" x2="0" y1="${G.ar}" y2="${G.H - G.ab}" style="display:none"/></svg>`;
  graficos[id] = { series, t0, t1, X, G, fmtV, lecturaId };
  return s;
}
// Lectura al tocar o pasar el dedo: el valor mas cercano de cada serie.
function tocarGrafico(ev) {
  const el = ev.target.closest?.("svg[data-graf]"); if (!el) return;
  const g = graficos[el.dataset.graf], r = el.getBoundingClientRect();
  const x = (ev.clientX - r.left) / r.width * g.G.W, t = g.t0 + (x - g.G.iz) / (g.G.W - g.G.iz - g.G.de) * (g.t1 - g.t0);
  if (t < g.t0 || t > g.t1) return;
  const cruz = el.querySelector(".cruz"); cruz.setAttribute("x1", g.X(t)); cruz.setAttribute("x2", g.X(t)); cruz.style.display = "";
  document.getElementById(g.lecturaId).textContent = g.series.map((s) => {
    let b = null; for (const p of s.puntos) if (p[1] != null && (!b || Math.abs(p[0] - t) < Math.abs(b[0] - t))) b = p;
    return b && Math.abs(b[0] - t) < s.cortarMin * 60000 ? `${s.nombre} ${g.fmtV(b[1])} (${hora(b[0])})` : `${s.nombre} sin dato`;
  }).join(" · ");
}

// ---------- marea 24 h ----------
const EST_MAREA = { colonia: "Colonia", conchillas: "Conchillas", carmelo: "Carmelo" };
function marea(l24) {
  const t1 = Date.now(), t0 = t1 - 864e5;
  const serie = (id) => l24.filter((l) => l.estacion === id && l.marea_m != null).map((l) => [new Date(l.ts).getTime(), l.marea_m]);
  const series = [{ nombre: "Norden", puntos: serie("norden"), color: "var(--acento)", ancho: 2.5, cortarMin: 20 }];
  if (mareaExtra) series.push({ nombre: EST_MAREA[mareaExtra], puntos: serie(mareaExtra), color: "var(--serie2)", ancho: 1.5, punteada: true, cortarMin: 20 });
  const zonas = lim.rioMin == null ? [] : [
    { y0: null, y1: lim.rioMin, relleno: "color-mix(in srgb, var(--l-rojo) 16%, transparent)" },
    { y0: lim.rioMin, y1: lim.rioMin + MARGEN_RIO, relleno: "color-mix(in srgb, var(--l-amarillo) 16%, transparent)" }];
  return `<section class="tarjeta" id="sec-marea">
    <h2 class="titulo">Marea últimas 24 h <span>m sobre LIMB</span></h2>
    <div class="botonera">${Object.entries(EST_MAREA).map(([id, n]) => `<button type="button" data-marea="${id}" aria-pressed="${mareaExtra === id}">+ ${n}</button>`).join("")}</div>
    <div class="lectura" id="lec-marea">Tocá el gráfico para ver cada valor.</div>
    <div class="grafico">${grafico("marea", "lec-marea", { series, zonas, t0, t1, fmtV: m2, H: 140 })}</div>
    <div class="leyenda"><span><i style="background:var(--acento)"></i>Norden</span>${mareaExtra ? `<span><i style="background:var(--serie2)"></i>${EST_MAREA[mareaExtra]} (punteada)</span>` : ""}${lim.rioMin != null ? `<span>Rojo: debajo de tu mínimo (${m2(lim.rioMin)} m) · amarillo: hasta +0,2 m</span>` : ""}<span>Línea cortada = sin datos</span></div>
  </section>`;
}

// ---------- otras estaciones ----------
function otras(ix, nombre) {
  const filas = ["colonia", "conchillas", "carmelo"].map((id) => {
    const [w, wA] = ix[id]?.viento ?? [], [m, mA] = ix[id]?.marea ?? [];
    const vv = esViejo(w?.ts), mv = esViejo(m?.ts);
    // v29: el viento viejo va en gris y con su edad pegada al numero; la marea al dia mantiene su color.
    const sub = w && !vv ? `${hora(w.ts)} · ${hace(w.ts)}` : m && !mv ? `marea ${hora(m.ts)} · ${hace(m.ts)}` : w ? `sin dato nuevo` : "sin viento";
    const viento = !w ? `<span class="v vieja">–<small> kn</small></span><span class="r"></span>`
      : vv ? `<span class="v vieja v-edad"><span class="num">${n0(w.viento_kn)}<small> kn</small></span><small class="edad">${haceDe(w.ts)}</small></span>`
      : `<span class="v ${limV(w.viento_kn)}">${n0(w.viento_kn)}<small> kn</small></span><span class="r ${limG(w.rafaga_kn)}" style="color:var(--num, var(--suave))">r ${n0(w.rafaga_kn)}</span>`;
    return `<details class="fila" data-clave="fila-${id}"><summary>
      <span class="nombre">${esc(nombre[id] ?? id)}<small>${sub}</small></span>
      ${viento}
      <span class="m ${mv ? "vieja" : limR(m?.marea_m)}" style="color:var(--num, var(--texto))">${flecha(w?.dir_grados)}${m2(m?.marea_m)}<small style="color:var(--suave)">m</small></span></summary>
      <div class="detalle">Viento ${n1(w?.viento_kn)} kn${tend(w?.viento_kn, wA?.viento_kn, 0.5)} · ráfaga ${n1(w?.rafaga_kn)} kn · ${dirTexto(w?.dir_grados)} — ${w ? `${hora(w.ts)} (${hace(w.ts)})` : "sin dato"}<br>
      Marea ${m2(m?.marea_m)} m${tend(m?.marea_m, mA?.marea_m, 0.005)} — ${m ? `${hora(m.ts)} (${hace(m.ts)})` : "sin dato"}${vv || mv ? `<br><strong>${vv && mv ? "Viento y marea viejos" : vv ? "Viento viejo" : "Marea vieja"} (más de ${VIEJO_MIN} min): no se compara con lo de ahora.</strong>` : ""}</div></details>`;
  }).join("");
  const [a, aA] = ix.colonia_armada?.ambiente ?? [], [wa] = ix.colonia_armada?.viento ?? [];
  const av = esViejo(a?.ts), wav = esViejo(wa?.ts);
  const armada = `<details class="fila ${av ? "viejo" : ""}" data-clave="fila-armada"><summary>
    <span class="nombre">Colonia (Armada)<small>en tierra · ${a ? `${hora(a.ts)} · ${hace(a.ts)}` : "sin dato"}${wa && wav ? ` · viento ${haceDe(wa.ts)}` : ""}</small></span>
    <span class="v ${wav ? "vieja" : limV(wa?.viento_kn)}">${n0(wa?.viento_kn)}<small> kn</small></span><span class="r">${n1(a?.temp_c)}°</span>
    <span class="m" style="font-size:.85rem">${n0(a?.presion_hpa)}<small style="color:var(--suave)">hPa</small></span></summary>
    <div class="detalle">Presión ${n1(a?.presion_hpa)} hPa${tend(a?.presion_hpa, aA?.presion_hpa, 0.2)} · temperatura ${n1(a?.temp_c)} °C · humedad ${n0(a?.humedad_pct)} %<br>
    Viento ${n1(wa?.viento_kn)} kn · ${dirTexto(wa?.dir_grados)} (sin ráfagas) — ${a ? `${hora(a.ts)} (${hace(a.ts)})` : "sin dato"}</div></details>`;
  return `<section class="tarjeta"><h2 class="titulo">Otras estaciones <span>viento · ráfaga · marea</span></h2>${filas}${armada}</section>`;
}

// ---------- desplegables (cerrados de entrada; recuerda cuales dejaste abiertos) ----------
const plegable = (id, titulo, resumen, cuerpo, { forzarAbierta = false, marcada = false } = {}) =>
  `<details class="tarjeta plegable ${marcada ? "marcada" : ""}" id="${id}" ${forzarAbierta || abiertas.has(id) ? "open" : ""}><summary>
    <h2 class="titulo">${titulo}</h2><span class="res">${resumen}</span><span class="chev">${ic("chev")}</span></summary><div class="cuerpo">${cuerpo}</div></details>`;

const TRAMOS = { "BARRA DEL FARALLON": "Barra del Farallón", "PASO DEL FARALLON": "Paso del Farallón", "BARRA DE SAN PEDRO": "Barra de San Pedro", "PASO DE SAN JUAN": "Paso de San Juan", "POZOS DE SAN JUAN": "Pozos de San Juan", "CANAL NUEVO": "Canal Nuevo", "CANAL DEL INFIERNO": "Canal del Infierno", "CANAL DEL ESTE": "Canal del Este", "CANAL PRINCIPAL": "Canal Principal", "CANAL INTERMEDIO": "Canal Intermedio (otro kilometraje)" };
const tramoLindo = (t) => TRAMOS[t] ?? (t ? t.charAt(0) + t.slice(1).toLowerCase() : "");
// Estados: falta rojo; corrida/averiada naranja; apagada/luz no confiable amarillo; normalizada verde.
const colorEstado = (e = "") => /FALTA|HUNDIDA|DESTRUIDA/.test(e) ? "e-rojo" : /CORRIDA|AVERIADA|RETIRADA|REPOSICIONADA/.test(e) ? "e-naranja" : /APAGADA|NO CONFIABLE|AIS|TOPE/.test(e) ? "e-amarillo" : "e-gris";

function canal(d, cd) {
  const pdf = (d.pdfs ?? [])[0], sohma = (d.fuentes ?? []).find((f) => f.fuente === "sohma");
  const misNotas = notas();
  const nuevo = (n) => cd.nuevas.has(n.id) ? `<span class="etq e-nuevo">NUEVO</span> ` : "";
  const avisos = [];
  if (!pdf) avisos.push("Todavía no se leyó ningún PDF del SOHMA.");
  else {
    if (!pdf.ok) avisos.push(`El PDF del SOHMA (${esc(pdf.archivo)}) no se pudo leer bien: se muestran las últimas novedades que sí se leyeron.`);
    for (const p of pdf.problemas ?? []) if (/MENCIONAR EL CANAL/.test(p)) avisos.push(esc(p));
  }
  if (sohma?.ultimo_error && (!sohma.ultimo_ok || sohma.ultimo_error > sohma.ultimo_ok)) avisos.push(`Error al revisar el SOHMA: ${esc(sohma.mensaje_error)}`);
  if (sohma?.ultimo_ok && minDesde(sohma.ultimo_ok) > 26 * 60) avisos.push(`El robot no pudo revisar el SOHMA desde ${fechaHora(sohma.ultimo_ok)}.`);

  const tipoCorto = (n) => esc((n.descripcion ?? "").replace(/\s*KM\s*[\d.,]+/i, "").toLowerCase().replace(/^boya |^baliza /, (m) => m).trim());
  const fila = (n, esNorm) => `<details class="baliza-d" data-clave="baliza-${esc(n.id)}"><summary>
    <span class="km">${n.km != null ? `km ${String(n.km).replace(".", ",")}` : "–"}</span>
    <span class="b-nom">${nuevo(n)}Nº ${esc(n.clave)} · ${tipoCorto(n)}${misNotas[n.clave] ? ` <span class="tiene-nota" title="tiene nota tuya">${ic("lapiz")}</span>` : ""}</span>
    <span class="etq ${esNorm ? "e-verde" : colorEstado(n.estado)}">${esNorm ? "NORMALIZADA" : esc(n.estado)}</span></summary>
    <div class="detalle">${esc(tramoLindo(n.tramo))} · ${esNorm ? `normalizada ${fechaHora(n.normalizada_en)}` : `visto desde ${fechaHora(n.primera_vez)}`}${n.texto ? `<br>${esc(n.texto)}` : ""}
    <div class="nota-mia">${misNotas[n.clave]
      ? `<strong>Tu nota</strong> · solo en este celular · ${fechaHora(misNotas[n.clave].fecha)}: ${esc(misNotas[n.clave].texto)} <button type="button" class="btn-nota" data-nota="${esc(n.clave)}">${ic("lapiz")}editar</button>`
      : `<button type="button" class="btn-nota" data-nota="${esc(n.clave)}">${ic("lapiz")}agregar nota</button>`}</div></div></details>`;

  const cuerpo = `${cd.nuevas.size ? `<div class="ya-lo-vi"><span class="nota" style="margin:0">Hay ${cd.nuevas.size} novedad${cd.nuevas.size > 1 ? "es" : ""} desde tu última visita (marcadas NUEVO).</span><button type="button" class="primario" id="btn-visto">Ya lo vi</button></div>` : ""}
    ${avisos.map((a) => `<div class="aviso-int">${a}</div>`).join("")}
    <p class="nota" style="margin-top:0">${pdf ? `SOHMA: aviso del ${esc(pdf.lista_emitido ?? "?")} · leído ${fechaHora(pdf.leido_en)}` : ""} ${info("sohma")}</p>
    <h3 class="sub">Radioavisos</h3>${cd.radio.length ? cd.radio.map((n) => `<details class="radioaviso" data-clave="avur-${esc(n.clave)}" ${cd.nuevas.has(n.id) ? "open" : ""}><summary>${nuevo(n)}AVUR ${esc(n.clave)} · ${esc((n.descripcion ?? "").replace(/^CANALES A MARTIN GARCIA · /, "").toLowerCase())}</summary><p>${esc(n.texto)}</p><p class="nota">Emitido ${esc(n.emitido ?? "?")}${n.anula ? ` · anula ${esc(n.anula)}` : ""} · hasta ${fechaHora(n.vigente_hasta)} · visto desde ${fechaHora(n.primera_vez)}</p></details>`).join("") : `<p class="nota" style="margin-top:0">Sin radioavisos vigentes para el canal.</p>`}
    <h3 class="sub">Balizamiento (${cd.balizas.length})</h3>${cd.balizas.map((n) => fila(n)).join("") || `<p class="nota" style="margin-top:0">Sin novedades de balizamiento en el canal.</p>`}
    <details class="normalizadas" data-clave="normalizadas"><summary><h3 class="sub">Normalizadas en los últimos 7 días (${cd.normalizadas.length})</h3>${ic("chev")}</summary>${cd.normalizadas.map((n) => fila(n, true)).join("") || `<p class="nota" style="margin-top:0">Ninguna.</p>`}</details>`;
  const res = `${cd.nuevas.size ? '<span class="punto"></span> ' : ""}${cd.radio.length} radioaviso${cd.radio.length === 1 ? "" : "s"} · ${cd.balizas.length} baliza${cd.balizas.length === 1 ? "" : "s"}`;
  return `<section class="tarjeta ${cd.radioNuevo ? "marcada" : ""}" id="sec-novedades"><h2 class="titulo">Novedades del canal <span>${res}</span></h2>${pausaNota("canal")}${cuerpo}</section>`;
}

const SEVERIDAD = { Minor: ["menor", "--l-amarillo"], Moderate: ["moderada", "--l-amarillo"], Severe: ["severa", "--l-naranja"], Extreme: ["extrema", "--l-rojo"] };
function alertasSec(d) {
  const al = d.alertas ?? [], smn = (d.fuentes ?? []).find((f) => f.fuente === "smn_alertas"), pend = smn?.detalle?.pendientes ?? 0;
  const html = al.map((a) => {
    const [sev, c] = SEVERIDAD[a.severidad] ?? [a.severidad ?? "", "--l-amarillo"];
    const donde = [a.toca_norden && "Norden", a.toca_martin_garcia && "Isla Martín García"].filter(Boolean).join(" y ");
    return `<div class="alerta" style="--c:var(${c})"><h3>${esc(a.evento)} <small>(${esc(sev)})</small></h3>
      <div class="nota" style="margin:0 0 4px">Afecta: ${esc(donde)} · desde ${fechaHora(a.desde)} hasta ${fechaHora(a.hasta)}</div><div>${esc(a.descripcion ?? "")}</div></div>`;
  }).join("");
  return plegable("sec-alertas", "Alertas SMN", al.length ? `${al.length} vigente${al.length > 1 ? "s" : ""}` : "sin alertas",
    pausaNota("smn") + (html || `<p class="nota" style="margin-top:0">Sin alertas vigentes para Norden ni para la Isla Martín García.</p>`) + (pend > 0 ? `<p class="nota">Todavía revisando avisos del SMN (faltan ${pend}).</p>` : ""));
}

function realVsPron(d) {
  const t1 = Date.now(), t0 = t1 - 864e5;
  const real = (d.l24 ?? []).filter((l) => l.estacion === "norden" && l.viento_kn != null).map((l) => [new Date(l.ts).getTime(), l.viento_kn]);
  const ph = porHora(d.pron6 ?? []).filter((p) => p.t >= t0 && p.t <= t1);
  const graf = grafico("rvp", "lec-rvp", { t0, t1, fmtV: n1, H: 170,
    series: [{ nombre: "Real", puntos: real, color: "var(--acento)", ancho: 2, cortarMin: 20 }, { nombre: "Pronóstico", puntos: ph.map((p) => [p.t, p.v]), color: "var(--serie2)", ancho: 2, cortarMin: 65 }],
    banda: ph.filter((p) => p.n > 1).map((p) => [p.t, p.vMin, p.vMax]) });
  // Ranking con el resumen diario (pronosticos de 0 a 24 h de anticipacion)
  const NOM = { ecmwf: "ECMWF", gfs: "GFS", icon: "ICON", promedio: "Promedio de los 3" };
  const err = d.errores ?? [], desde7 = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10), dias = new Set(err.map((e) => e.dia)).size;
  const res = (fs) => { const n = fs.reduce((s, f) => s + f.horas_comparadas, 0); return n ? { abs: fs.reduce((s, f) => s + f.error_abs_medio * f.horas_comparadas, 0) / n, ses: fs.reduce((s, f) => s + f.error_medio * f.horas_comparadas, 0) / n } : null; };
  const filas = Object.keys(NOM).map((m) => ({ m, d7: res(err.filter((e) => e.modelo === m && e.dia >= desde7)), d30: res(err.filter((e) => e.modelo === m)) }));
  const mejor = filas.filter((f) => f.d30).sort((a, b) => a.d30.abs - b.d30.abs)[0]?.m;
  const celda = (r) => r ? `${n1(r.abs)} kn <small style="color:var(--suave)">(${r.ses >= 0 ? "+" : ""}${n1(r.ses)})</small>` : "–";
  const ranking = !err.length ? `<p class="nota" style="margin-top:0">Todavía no hay días completos para comparar. El resumen se arma cada madrugada a las 3:30.</p>`
    : `${dias < 3 ? `<p class="nota" style="margin-top:0"><strong>Todavía pocos datos (${dias} día${dias > 1 ? "s" : ""}).</strong> No sacar conclusiones hasta tener al menos una semana.</p>` : ""}
      <table class="ranking"><thead><tr><th>Modelo</th><th>Últimos 7 días</th><th>Últimos 30 días</th></tr></thead><tbody>
      ${filas.map((f) => `<tr style="${f.m === mejor && dias >= 3 ? "font-weight:700" : ""}"><td>${NOM[f.m]}</td><td>${celda(f.d7)}</td><td>${celda(f.d30)}</td></tr>`).join("")}</tbody></table>
      <p class="nota">Error promedio del viento medio en Norden, pronósticos de hasta 24 h. Entre paréntesis: − = pronosticó menos viento del que hubo · + = pronosticó más.</p>`;
  return plegable("sec-rvp", "Real contra pronóstico", "gráfico y modelos", `<p class="nota" style="margin-top:0">Pronóstico = el que ya estaba disponible 6 horas antes de cada hora.</p>
    <div class="lectura" id="lec-rvp">Tocá el gráfico para ver cada valor.</div><div class="grafico">${graf}</div>
    <div class="leyenda"><span><i style="background:var(--acento)"></i>Real (Norden, nudos)</span><span><i style="background:var(--serie2)"></i>Pronóstico (promedio)</span><span><i style="background:var(--serie2);opacity:.3;height:10px"></i>Margen entre modelos</span></div>
    <h3 class="sub">¿Qué modelo acierta más en Norden?</h3>${ranking}`);
}

const NOMBRE_FUENTE = { carp: "CARP (4 estaciones)", armada_colonia: "Armada Colonia", open_meteo: "Open-Meteo", smn_alertas: "Alertas SMN", sohma: "Avisos SOHMA (cada hora)", carp_tramos: "Tabla de tramos CARP (lunes 9 h)", visibilidad: "Visibilidad (Open-Meteo: ECMWF 9 km y GFS)", comparar_marea: "Comparación de marea SHN / PronUy (prueba)", avisos: "Robot de avisos al celular (cada 5 min)" };
// Cuanto puede pasar sin lectura buena antes de marcar problema (minutos).
const PLAZO_FUENTE = { sohma: 90, carp_tramos: 8 * 24 * 60, comparar_marea: 120, avisos: ROBOT_AVISOS_MIN };
// Renglon de la comparacion de marea (robot de prueba de 4 semanas). PronUy caido es solo una nota: no pone rojo.
const conSigno = (x) => x == null ? "–" : `${x > 0 ? "+" : x < 0 ? "−" : ""}${m2(Math.abs(x))}`;
function resumenComparacion(d) {
  if (!d) return "";
  if (d.terminado) return `Terminada el ${fechaHora(d.terminado_en)} (4 semanas). Datos guardados; informe pendiente.`;
  const p = [];
  if (d.dia) p.push(`día ${d.dia} de ${d.de}`);
  const A = d.A;
  if (A?.n) {
    const salto = A.saltos?.length ? A.saltos[A.saltos.length - 1] : null;
    p.push(`Norden SHN−CARP ${conSigno(A.actual)} m (dispersión ${m2(A.dispersion)}${salto ? `; ⚠ salto de ${conSigno(salto.antes)} a ${conSigno(salto.despues)} el ${fechaHora(salto.t)}` : ""})`);
  }
  const B = d.B ?? {}, nC = Object.values(d.C ?? {}).reduce((s, x) => s + (x?.n ?? 0), 0);
  const b = (x, nom) => x?.n ? `${nom} ${conSigno(x.altura_media)} m / ${conSigno(x.hora_media_h)} h (${x.n})` : null;
  const bs = [b(B.san_fernando, "S. Fernando"), b(B.buenos_aires, "Bs. As.")].filter(Boolean);
  p.push(bs.length ? `pronóstico SHN contra lo medido: ${bs.join(" · ")}` : "pronóstico SHN: todavía sin pleamares/bajamares para comparar");
  if (nC) p.push(`${nC} comparaciones contra Norden/Colonia`);
  p.push(d.pronuy?.estado === "responde" ? `PronUy: responde (${d.pronuy.guardadas} guardadas)` : `PronUy: sin conexión desde ${fechaHora(d.pronuy?.desde)}`);
  return p.join(" · ");
}
function robot(d) {
  const f = d.fuentes ?? [];
  const er = estadoRobot();
  if (er !== "fresco") { // v29: sin el dato fresco no se dice ni verde ni rojo
    const txt = er === "sinSenal" ? "sin señal: no se puede comprobar" : er === "noSePudo" ? `No se pudo comprobar el estado · ${estadoT ? hora(estadoT) : "nunca"}` : "comprobando…";
    const cl = er === "noSePudo" ? "duda" : "gris";
    return plegable("sec-robot", "Estado del robot", txt,
      `${er === "noSePudo" ? `<p class="nota" style="margin-top:0">Hay señal pero no se pudo traer el estado del robot${estadoT ? ` (última vez comprobado: ${hora(estadoT)})` : ""}. Se sigue intentando cada 2 minutos.</p>` : ""}<ul class="fuentes">${f.map((x) => `<li><span class="${cl}">${ic(er === "noSePudo" ? "alerta" : "reloj")}</span><span>${esc(NOMBRE_FUENTE[x.fuente] ?? x.fuente)}: ${er === "noSePudo" ? "sin comprobar" : txt}</span></li>`).join("")}</ul>`);
  }
  const mal = malFuente;
  const malas = f.filter(mal).length;
  return plegable("sec-robot", "Estado del robot", malas ? `${malas} con problemas` : "todo en orden",
    `<ul class="fuentes">${f.map((x) => `<li><span class="${mal(x) ? "mal" : "ok"}">${ic(mal(x) ? "alerta" : "ok")}</span><span>${esc(NOMBRE_FUENTE[x.fuente] ?? x.fuente)}: ${x.ultimo_ok ? `leída ${hora(x.ultimo_ok)}` : "nunca"}${x.ultimo_error && (!x.ultimo_ok || x.ultimo_error > x.ultimo_ok) ? ` — error: ${esc(x.mensaje_error)}` : ""}${x.fuente === "comparar_marea" && x.detalle ? `<small class="det-fuente">${esc(resumenComparacion(x.detalle))}</small>` : ""}${x.fuente === "avisos" && x.detalle ? `<small class="det-fuente">${x.detalle.celulares} celular${x.detalle.celulares === 1 ? "" : "es"} anotado${x.detalle.celulares === 1 ? "" : "s"}</small>` : ""}</span></li>`).join("")}</ul>`);
}

function fuentesSec() {
  return plegable("sec-fuentes", "Fuentes y aclaraciones", `Versión ${VERSION_APP} · LIMB, cálculos, fuentes`,
    `<p class="nota" style="margin-top:0"><strong>Versión ${VERSION_APP}</strong> de Tu Faro.</p>` + Object.values(INFO).map(([t, f]) => `<h3 class="sub">${esc(t)}</h3><p class="nota" style="margin-top:0">${esc(f())}</p>`).join("") +
    `<h3 class="sub">Mapa</h3><p class="nota" style="margin-top:0">No se usa la carta colaborativa OpenSeaMap: en el canal sus datos son viejos (2014–2019) y varias posiciones no coinciden con las señales actuales.</p>` +
    `<h3 class="sub">Aviso de uso</h3><p class="nota" style="margin-top:0">${avisoAceptado() ? `Aceptado el ${fechaHora(avisoAceptado().fecha)}` : "Todavía no aceptado"}: es una ayuda, no reemplaza al práctico ni a la información oficial. El agua por tramo es una estimación.</p>`);
}
const malFuente = (x) => x.detalle?.terminado ? false : (x.ultimo_error && (!x.ultimo_ok || x.ultimo_error > x.ultimo_ok)) || !x.ultimo_ok || minDesde(x.ultimo_ok) > (PLAZO_FUENTE[x.fuente] ?? VIEJO_MIN);

// ---------- pestanas ----------
const PESTANAS = [["tiempo", "Tiempo"], ["canal", "Canal"], ["mapa", "Mapa"], ["mas", "Más"]];
let pestana = PESTANAS.some(([p]) => p === leerLocal("pestana")) ? leerLocal("pestana") : "tiempo";
// Mapa: ocupa todo entre la barra y las pestanas (no se desliza). Al salir de la pestana el GPS SIGUE andando si lo prendiste.
// "Atras" del celular estando en Mapa vuelve a la pestana de antes (como antes cerraba el mapa).
// pasoMapa: hay un paso "mapa" nuestro en el historial (se lleva la cuenta aca: el "atras" del navegador llega despues, no al instante).
let pestanaAntesDelMapa = null, pasoMapa = !!history.state?.mapa, ignorarAtras = 0;
try { history.scrollRestoration = "manual"; } catch {} // al sacar el paso "mapa" el navegador no tiene que mover la pantalla
function verPestana(p, { arriba = true, desdeAtras = false } = {}) {
  const antes = pestana;
  pestana = p; guardarLocal("pestana", p);
  document.documentElement.classList.toggle("en-mapa", p === "mapa");
  for (const el of raiz.querySelectorAll(".pestana")) el.hidden = el.dataset.p !== p;
  for (const b of raiz.querySelectorAll(".pestanas button")) b.setAttribute("aria-current", b.dataset.pestana === p ? "page" : "false");
  if (p === "mapa") {
    if (antes !== "mapa" && !desdeAtras) { pestanaAntesDelMapa = antes; if (!pasoMapa && !ignorarAtras) { history.pushState({ mapa: 1 }, ""); pasoMapa = true; } } // con un "atras" en camino, se agrega cuando llegue
    window.scrollTo(0, 0);
    if (typeof mostrarMapa === "function") mostrarMapa();
  } else {
    if (antes === "mapa" && !desdeAtras && pasoMapa) { pasoMapa = false; ignorarAtras++; history.back(); } // saca el paso "mapa" del historial
    if (typeof ocultarMapa === "function") ocultarMapa();
    if (arriba) window.scrollTo(0, 0);
  }
  medirAltos();
}
window.addEventListener("popstate", () => {
  if (ignorarAtras > 0) {
    ignorarAtras--;
    if (!ignorarAtras && pestana === "mapa" && !pasoMapa) { history.pushState({ mapa: 1 }, ""); pasoMapa = true; } // volviste al mapa mientras tanto
    return;
  }
  if (!pasoMapa) return;
  pasoMapa = false;
  if (pestana === "mapa") verPestana(pestanaAntesDelMapa && pestanaAntesDelMapa !== "mapa" ? pestanaAntesDelMapa : "canal", { desdeAtras: true });
});
// Alto de la barra de arriba (cambia con los carteles) y de las pestanas: el mapa ocupa lo que queda en el medio.
function medirAltos() {
  const b = raiz.querySelector(".barra"), n = raiz.querySelector(".pestanas"), r = document.documentElement.style;
  if (b) r.setProperty("--alto-barra", b.getBoundingClientRect().height + "px");
  if (n) r.setProperty("--alto-pestanas", n.getBoundingClientRect().height + "px");
  if (pestana === "mapa" && typeof MAPA !== "undefined") MAPA?.map?.invalidateSize();
}
addEventListener("resize", medirAltos);
// Puntito en la pestana Mapa mientras el GPS esta prendido (se ve desde cualquier pestana).
function marcarGps() {
  const on = typeof GPS !== "undefined" && GPS.watch != null;
  const b = raiz.querySelector('.pestanas button[data-pestana="mapa"]'); if (!b) return;
  b.querySelector(".punto-gps")?.remove();
  if (on) b.insertAdjacentHTML("beforeend", '<i class="punto-gps" title="GPS prendido"></i>');
  b.setAttribute("aria-label", on ? "Mapa (GPS prendido)" : "Mapa");
}
// Ir a una seccion (desde un cartel o un renglon): cambia de pestana, la abre y la muestra debajo de la barra.
function irA(id) {
  const el = document.getElementById(id); if (!el) return;
  const p = el.closest(".pestana")?.dataset.p;
  if (p && p !== pestana) verPestana(p, { arriba: false });
  if (el.tagName === "DETAILS") el.open = true;
  const alto = raiz.querySelector(".barra")?.offsetHeight ?? 0;
  window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - alto - 8, behavior: "smooth" });
}

// ---------- todo ----------
function render(d) {
  ultimos = d;
  // Recordar lo abierto y lo desplazado para que la actualizacion cada 2 minutos no lo cierre.
  const abiertosAhora = new Set([...raiz.querySelectorAll("details[data-clave][open]")].map((x) => x.dataset.clave));
  const cerradosAhora = new Set([...raiz.querySelectorAll("details.radioaviso[data-clave]:not([open])")].map((x) => x.dataset.clave));
  const ix = indexar(d.ultimas ?? []);
  PZ = estadoRobot() === "fresco" ? pausasDatos(d) : {};
  const nombre = Object.fromEntries((d.estaciones ?? []).map((e) => [e.id, e.nombre]));
  const cd = canalDatos(d);
  const ag = canalAgua(d, ix, aguaAj, cd);
  const er = estadoRobot(), robotMal = robotConProblema(d), robotDuda = er === "noSePudo";
  if (ajustesNodo.isConnected) ajustesNodo.remove(); // el formulario se conserva entre actualizaciones (no se pierde lo que estas escribiendo)
  raiz.innerHTML = barra(d, cd, ag.c) + `<main>
    <div class="pestana" data-p="tiempo">${norden(ix, d.pron6 ?? [])}${pronostico(d.pronostico ?? [], d.config, d.vis ?? [], d.errores ?? [])}${realVsPron(d)}${marea(d.l24 ?? [])}${otras(ix, nombre)}${alertasSec(d)}</div>
    <div class="pestana" data-p="canal">${ag.resumen}<button type="button" class="ver-mapa" data-pestana="mapa">Ver en el mapa →</button>${ag.tramos}${canal(d, cd)}${remagaSecs(d, ix, aguaAj)}</div>
    <div class="pestana" data-p="mapa"></div>
    <div class="pestana" data-p="mas"><div id="hueco-ajustes"></div>${robot(d)}${fuentesSec()}</div></main>
    <nav class="pestanas" aria-label="Secciones">${PESTANAS.map(([p, n]) => `<button type="button" data-pestana="${p}" aria-current="${p === pestana ? "page" : "false"}">${ic(p)}<span>${n}</span>${p === "mas" && robotMal ? '<i class="punto-mas" title="El robot tiene un problema"></i>' : p === "mas" && robotDuda ? '<i class="punto-mas amarillo" title="No se pudo comprobar el estado del robot"></i>' : ""}</button>`).join("")}</nav>`;
  raiz.querySelector("#hueco-ajustes").replaceWith(ajustesNodo);
  pintarPausasAjustes();
  verPestana(pestana, { arriba: false });
  marcarGps();
  if (typeof dibujarMapa === "function" && document.getElementById("panel-mapa") && !document.getElementById("panel-mapa").hidden) dibujarMapa(d);
  for (const el of raiz.querySelectorAll("details[data-clave]")) {
    if (abiertosAhora.has(el.dataset.clave)) el.open = true;
    if (cerradosAhora.has(el.dataset.clave)) el.open = false;
  }
}

raiz.addEventListener("pointerdown", tocarGrafico);
raiz.addEventListener("pointermove", tocarGrafico);
raiz.addEventListener("toggle", (ev) => {
  const el = ev.target;
  if (!el.classList?.contains("plegable")) return;
  if (el.open) abiertas.add(el.id); else abiertas.delete(el.id);
  guardarLocal("secciones_abiertas", [...abiertas]);
}, true);
raiz.addEventListener("click", (ev) => {
  const reac = ev.target.closest("[data-reactivar-avisos]");
  if (reac) { reactivarAvisos(); return; }
  const b = ev.target.closest("button, [data-ir]");
  if (!b) return;
  if (b.dataset.marea) { mareaExtra = mareaExtra === b.dataset.marea ? null : b.dataset.marea; guardarLocal("marea_extra", mareaExtra); render(ultimos); return; }
  if (b.dataset.info) { const t = b.nextElementSibling, abrir = t.hidden; t.hidden = !abrir; b.setAttribute("aria-expanded", String(abrir)); return; }
  if (b.dataset.carteles) { cartelesAbiertos = !cartelesAbiertos; render(ultimos); return; }
  if (b.dataset.pestana) { verPestana(b.dataset.pestana); return; }
  if (b.dataset.ir) { irA(b.dataset.ir); return; }
  if (b.dataset.abrirAjustes) { irA("ajustes"); setTimeout(() => form.elements.calado.focus({ preventScroll: true }), 400); return; }
  if (b.id === "btn-relev-visto") { guardarLocal("relevamiento_visto", ultimoCambioCarp(ultimos)); render(ultimos); return; }
  if (b.id === "btn-visto") {
    const cd = canalDatos(ultimos), s = vistas();
    for (const n of [...cd.radio, ...cd.balizas, ...cd.normalizadas]) s.add(claveVista(n));
    guardarLocal("canal_vistas", [...s].slice(-500));
    render(ultimos); return;
  }
  if (b.dataset.nota) {
    const senal = b.dataset.nota, todas = notas();
    const texto = prompt(`Nota para la señal Nº ${senal}\nSolo la ves vos, en este celular. No es oficial y tus compañeros no la ven.\nDejala vacía para borrarla.`, todas[senal]?.texto ?? "");
    if (texto === null) return;
    if (texto.trim()) todas[senal] = { texto: texto.trim(), fecha: new Date().toISOString() }; else delete todas[senal];
    guardarLocal("notas_senal", todas);
    render(ultimos);
  }
});

// ---------- ciclo ----------
// Al volver a la app con el estado viejo: "comprobando…" enseguida (no queda a la vista el verde/rojo de antes).
function comprobandoAlVolver() { if (ultimos && estadoRobot() !== "fresco") render(ultimos); }
let esperaTimer = null;
async function actualizar() {
  // v29: si el estado no es fresco, se empieza a contar la espera; al minuto, si no llego, pasa a "No se pudo comprobar".
  if (estadoRobot() !== "fresco" && esperaDesde == null) esperaDesde = Date.now();
  clearTimeout(esperaTimer);
  esperaTimer = setTimeout(() => { if (ultimos && estadoRobot() === "noSePudo") render(ultimos); }, ESTADO_ESPERA_MS + 500);
  try {
    const d = await bajarTodo();
    sinRed = false;
    if (estadoLlego) { estadoT = Date.now(); esperaDesde = null; clearTimeout(esperaTimer); }
    guardarLocal("ultimos_datos", { t: Date.now(), d });
    sinSenal = null;
    render(d);
  } catch (e) {
    // Sin señal de verdad (el pedido ni salio) vs. señal pero Supabase no contesta / da error.
    sinRed = e instanceof TypeError || navigator.onLine === false;
    const c = leerLocal("ultimos_datos");
    sinSenal = c ? c.t : Date.now();
    if (c) render(c.d);
    else raiz.innerHTML = `<p style="padding:16px">${sinRed ? "Sin señal" : "No se pueden traer datos (el servidor no responde)"} y sin datos guardados todavía.</p>`;
  }
}

// ---------- ajustes (pestana Mas) ----------
const ajustesNodo = document.getElementById("ajustes"), form = document.getElementById("form-ajustes");
const llenarForm = (v) => { for (const [k, x] of Object.entries(v)) if (form.elements[k]) form.elements[k].value = x ?? ""; };
const errorAgua = document.getElementById("error-agua"), guardado = document.getElementById("guardado");
function cargarAjustes() {
  llenarForm(lim); llenarForm(aguaAj); errorAgua.hidden = true;
  form.elements.noche.checked = document.documentElement.dataset.tema === "noche";
}
document.getElementById("btn-defecto").onclick = () => { llenarForm(DEFECTO); llenarForm({ margen: AGUA_DEFECTO.margen, colchon: AGUA_DEFECTO.colchon }); };
// Al cambiar metros/pies, se pasa el calado cargado a la otra unidad.
form.elements.unidad.addEventListener("change", (ev) => {
  const x = form.elements.calado.value.trim();
  if (x !== "") form.elements.calado.value = String(Math.round((ev.target.value === "ft" ? Number(x) / PIE : Number(x) * PIE) * 100) / 100);
});
// Guardar: margen menor que 0,60 (u otro valor que no va) no se guarda.
form.addEventListener("submit", (ev) => {
  ev.preventDefault();
  const r = revisarAgua({ calado: form.elements.calado.value.trim(), unidad: form.elements.unidad.value, margen: form.elements.margen.value.trim(), colchon: form.elements.colchon.value.trim(), eslora: form.elements.eslora.value.trim(), manga: form.elements.manga.value.trim() });
  errorAgua.hidden = !r.error; errorAgua.textContent = r.error ?? "";
  if (r.error) { errorAgua.scrollIntoView({ block: "nearest" }); return; }
  aguaAj = r.valores;
  guardarLocal("agua_canal", aguaAj);
  const nuevo = {};
  for (const k of Object.keys(DEFECTO)) { const x = form.elements[k].value.trim(); nuevo[k] = x === "" ? DEFECTO[k] : Number(x); }
  lim = nuevo;
  guardarLocal("limites", lim);
  const noche = form.elements.noche.checked;
  guardarLocal("modo_noche", noche);
  if (noche) document.documentElement.dataset.tema = "noche"; else delete document.documentElement.dataset.tema;
  colorBarraCelular();
  guardado.hidden = false; setTimeout(() => { guardado.hidden = true; }, 2500);
  if (ultimos) render(ultimos);
  pintarAvisos(); sincronizarAvisos(); // el robot de avisos usa el calado, el minimo y los limites de este celular
});
cargarAjustes();

// ---------- avisos al celular (web push, sin cuenta) ----------
// El celular se anota en la funcion "avisos" de Supabase con una llave al azar que solo guarda el celular.
// Las tablas de avisos no se pueden leer ni tocar desde afuera: todo pasa por la funcion, que controla los datos.
const AVISOS_URL = `${SUPABASE_URL}/functions/v1/avisos`;
const VAPID_PUBLICA = "BJ07gW8O0BpfHfF1mApsuiLQRgRQnx1gOEZdXzn2Qs53u03PTDNzle5Fw7Q3y5pZZdeu52DAa_GGNbsO3xmMHKg";
const TIPOS_AVISO = ["smn", "canal", "niebla", "marea", "tramo", "viento"];
const AV_DEFECTO = { avisos: Object.fromEntries(TIPOS_AVISO.map((t) => [t, false])), nivelViento: "rojo", silencio: null };
let avCfg = { ...AV_DEFECTO, ...(leerLocal("avisos_cfg") ?? {}) };
let avReg = leerLocal("avisos_reg"); // { endpoint, llave } si este celular esta anotado
// Lo que ELIGIO la persona: se borra solo con "Desactivar avisos". Si quiere avisos y el celular ya no esta anotado,
// la app lo dice ("Tus avisos al celular se desactivaron") en vez de apagarlos en silencio.
let avQuiere = leerLocal("avisos_quiere") ?? (avReg ? true : false); if (avReg) guardarLocal("avisos_quiere", true);
let avCaido = leerLocal("avisos_caidos"); // { motivo: "bloqueado" | "sin_permiso" | "sin_suscripcion" | "servicio", desde }
// v28: la direccion y la llave tambien quedan en una cajita (IndexedDB) que el sw puede leer, para volver a anotarse
// solo si el navegador cambia la suscripcion con la app cerrada (sw.js, "pushsubscriptionchange").
function kv(modo, hacer) {
  return new Promise((ok, mal) => {
    const r = indexedDB.open("tu-faro", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onerror = () => mal(r.error);
    r.onsuccess = () => { const db = r.result, t = db.transaction("kv", modo), q = hacer(t.objectStore("kv")); t.oncomplete = () => { db.close(); ok(q.result); }; t.onerror = () => { db.close(); mal(t.error); }; };
  });
}
function guardarReg(r) {
  avReg = r; guardarLocal("avisos_reg", r);
  if ("indexedDB" in window) kv("readwrite", (st) => r ? st.put({ endpoint: r.endpoint, llave: r.llave, url: AVISOS_URL, vapid: VAPID_PUBLICA }, "avisos") : st.delete("avisos")).catch(() => {});
}
function avisosSeCayeron(motivo) {
  guardarReg(null);
  if (avQuiere) { avCaido = { motivo, desde: avCaido?.desde ?? new Date().toISOString() }; guardarLocal("avisos_caidos", avCaido); }
  if (ultimos) render(ultimos);
}
const avisosDesactivados = () => avQuiere && !avReg && !!avCaido && soportaPush();
const esIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const instalada = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const soportaPush = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const enCompu = ["127.0.0.1", "localhost"].includes(location.hostname); // probado en la compu = celular de PRUEBA (no recibe avisos reales)
const avEl = (id) => document.getElementById(id);
const b64aBytes = (s) => { const t = s.replace(/-/g, "+").replace(/_/g, "/"); return Uint8Array.from(atob(t + "===".slice((t.length + 3) % 4)), (c) => c.charCodeAt(0)); };

function prefsAvisos() {
  const cal = caladoM(aguaAj);
  return { avisos: { ...avCfg.avisos }, calado: cal == null ? null : cm(cal), margen: Math.max(MARGEN_MIN, aguaAj.margen ?? MARGEN_MIN), colchon: Math.max(0, aguaAj.colchon ?? 0),
    rioMin: lim.rioMin, vAmar: lim.vAmar, vNar: lim.vNar, vRojo: lim.vRojo, gAmar: lim.gAmar, gRojo: lim.gRojo, nivelViento: avCfg.nivelViento, silencio: avCfg.silencio };
}
async function llamarAvisos(cuerpo) {
  const r = await fetch(AVISOS_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, estado: r.status, ...j };
}
const avMsj = (txt, mal = false) => { const e = avEl("av-estado"); e.textContent = txt; e.classList.toggle("error-form", mal); };

function pintarAvisos() {
  const ios = esIOS && !instalada();
  avEl("av-ios").hidden = !ios;
  const anotado = !!avReg;
  avEl("av-activar-caja").hidden = anotado || ios || !soportaPush();
  avEl("av-opciones").hidden = !anotado;
  if (!soportaPush() && !ios) avMsj("Este navegador no permite avisos. En Android usá Chrome; en iPhone, Safari con Tu Faro en la pantalla de inicio.");
  else if (ios && !anotado) avMsj("");
  else if (anotado && Notification.permission === "denied") avMsj("Los avisos están bloqueados en este celular. Habilitalos en los ajustes del celular (ver \"¿No te llegan?\").", true);
  else if (anotado) {
    const ra = leerLocal("avisos_reanotada"), reciente = ra && Date.now() - new Date(ra.cuando).getTime() < 30 * 864e5;
    avMsj(`Avisos activados en este celular${enCompu ? " (modo prueba: solo recibe avisos de prueba)" : ""}.${reciente ? ` Se volvió a anotar sola el ${fDM.format(new Date(ra.cuando))} a las ${hora(ra.cuando)} (${MOTIVO_CORTO[ra.motivo] ?? ra.motivo}).` : ""}`);
  }
  else if (avisosDesactivados()) avMsj(avCaido.motivo === "bloqueado" ? "Tus avisos se desactivaron: el celular bloqueó las notificaciones de Tu Faro. Habilitalas en los ajustes del celular (ver \"¿No te llegan?\") y tocá \"Activar avisos\"."
    : avCaido.motivo === "sin_permiso" ? "Tus avisos se desactivaron: el navegador le sacó el permiso de notificaciones a Tu Faro. Tocá \"Activar avisos\" y aceptá el permiso: quedan las mismas opciones que tenías."
    : `Tus avisos se desactivaron solos${avCaido.motivo === "servicio" ? " (el servicio de avisos dijo que la suscripción de este celular ya no existe)" : " (el celular borró la suscripción)"}. Tocá "Activar avisos": quedan las mismas opciones que tenías.`, true);
  else if (!avEl("av-estado").classList.contains("error-form")) avMsj("Apagados. Tocá \"Activar avisos\" para elegir cuáles querés.");
  for (const c of document.querySelectorAll("[data-av]")) c.checked = !!avCfg.avisos[c.dataset.av];
  const sinMin = lim.rioMin == null, sinCal = aguaAj.calado == null;
  const cm_ = document.querySelector('[data-av="marea"]'), ct = document.querySelector('[data-av="tramo"]');
  cm_.disabled = sinMin; ct.disabled = sinCal;
  avEl("av-marea-nota").textContent = sinMin ? "primero cargá tu mínimo en \"Altura del río\" (arriba)" : `avisa si Norden baja de ${m2(lim.rioMin)} m`;
  avEl("av-tramo-nota").textContent = sinCal ? "primero cargá el calado en \"Mi buque\" (arriba)" : `con calado ${m2(caladoM(aguaAj))} m y margen ${m2(Math.max(MARGEN_MIN, aguaAj.margen))} m`;
  avEl("av-nivel").value = avCfg.nivelViento;
  pintarPausasAjustes();
  avEl("av-sil").checked = !!avCfg.silencio; avEl("av-horas").hidden = !avCfg.silencio;
  if (avCfg.silencio) { avEl("av-desde").value = avCfg.silencio.desde; avEl("av-hasta").value = avCfg.silencio.hasta; }
}

async function suscripcion() {
  const reg = await navigator.serviceWorker.ready;
  return { reg, sub: await reg.pushManager.getSubscription() };
}
const contexto = () => instalada() ? "app" : "navegador";
async function altaAvisos(sub, motivo) {
  const j = sub.toJSON();
  const r = await llamarAvisos({ accion: "alta", endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, prefs: prefsAvisos(), ...(enCompu ? { prueba: true } : {}), ...(motivo ? { motivo, contexto: contexto() } : {}) });
  if (!r.ok) throw new Error(r.error ?? `error ${r.estado}`);
  guardarReg({ endpoint: j.endpoint, llave: r.llave });
  avQuiere = true; guardarLocal("avisos_quiere", true); avCaido = null; guardarLocal("avisos_caidos", null);
  if (ultimos) render(ultimos);
}
async function activarAvisos() {
  const b = avEl("btn-av-activar"); b.disabled = true;
  try {
    if (Notification.permission === "denied") throw new Error("Los avisos están bloqueados para Tu Faro. Habilitalos en los ajustes del celular (ver \"¿No te llegan?\") y probá de nuevo.");
    if (await Notification.requestPermission() !== "granted") throw new Error("No diste permiso para los avisos.");
    avMsj("Anotando este celular…");
    let { reg, sub } = await suscripcion();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64aBytes(VAPID_PUBLICA) });
    await altaAvisos(sub, avCaido ? "activada_de_nuevo" : "primera_vez");
    avMsj("");
  } catch (e) { avMsj(e.message ?? "No se pudo activar.", true); }
  b.disabled = false; pintarAvisos();
}
let avTimer = null;
// Cartel "Tus avisos al celular se desactivaron": con un toque se vuelven a activar con las MISMAS opciones de antes.
async function reactivarAvisos() {
  irA("avisos");
  if (Notification.permission === "denied") { const ay = document.querySelector(".av-ayuda"); if (ay) ay.open = true; avMsj("El celular bloqueó las notificaciones de Tu Faro. Habilitalas en los ajustes del celular (ver \"¿No te llegan?\") y tocá \"Activar avisos\".", true); return; }
  await activarAvisos();
}
function sincronizarAvisos() { // al cambiar algo, se actualiza en Supabase (con una pausita para juntar cambios)
  if (!avReg) return;
  clearTimeout(avTimer);
  avTimer = setTimeout(async () => {
    try {
      avReg = leerLocal("avisos_reg"); if (!avReg) { pintarAvisos(); return; } // otra ventana de la app ya la cambio
      const r = await llamarAvisos({ accion: "actualizar", endpoint: avReg.endpoint, llave: avReg.llave, prefs: prefsAvisos() });
      if (r.estado === 410 || r.estado === 403) await conCerrojo(() => caida(r.estado === 410 ? "servicio_410" : "servidor_no_la_tenia"));
      else if (!r.ok) throw new Error(r.error);
      pintarAvisos();
    } catch (e) { avMsj(`No se pudo guardar el cambio en el servidor (${e.message ?? "sin conexión"}). Se reintenta al abrir la app.`, true); }
  }, 600);
}
function guardarAvCfg() { guardarLocal("avisos_cfg", avCfg); pintarAvisos(); sincronizarAvisos(); }
avEl("btn-av-activar").addEventListener("click", activarAvisos);
for (const c of document.querySelectorAll("[data-av]")) c.addEventListener("change", () => { avCfg = { ...avCfg, avisos: { ...avCfg.avisos, [c.dataset.av]: c.checked } }; guardarAvCfg(); });
avEl("av-nivel").addEventListener("change", (ev) => { avCfg.nivelViento = ev.target.value === "amarillo" ? "amarillo" : "rojo"; guardarAvCfg(); });
const leerSilencio = () => avEl("av-sil").checked && avEl("av-desde").value && avEl("av-hasta").value && avEl("av-desde").value !== avEl("av-hasta").value
  ? { desde: avEl("av-desde").value, hasta: avEl("av-hasta").value } : null;
avEl("av-sil").addEventListener("change", () => { avEl("av-horas").hidden = !avEl("av-sil").checked; avCfg.silencio = leerSilencio(); guardarAvCfg(); });
for (const id of ["av-desde", "av-hasta"]) avEl(id).addEventListener("change", () => { avCfg.silencio = leerSilencio(); guardarAvCfg(); });
avEl("btn-av-probar").addEventListener("click", async (ev) => {
  ev.target.disabled = true; avMsj("Mandando un aviso de prueba…");
  try {
    avReg = leerLocal("avisos_reg"); if (!avReg) throw new Error("Este celular ya no está anotado: activá los avisos de nuevo.");
    const r = await llamarAvisos({ accion: "probar", endpoint: avReg.endpoint, llave: avReg.llave });
    if (r.estado === 410 || r.estado === 403) {
      const ok = await conCerrojo(() => caida(r.estado === 410 ? "servicio_410" : "servidor_no_la_tenia"));
      throw new Error(ok ? "La suscripción de este celular se había caído y se volvió a anotar sola. Tocá \"Probar\" de nuevo." : (r.error ?? "Este celular ya no está anotado: activá los avisos de nuevo."));
    }
    if (!r.ok) throw new Error(r.error);
    avMsj("Aviso de prueba enviado: debería llegar en unos segundos.");
  } catch (e) { avMsj(e.message ?? "No se pudo mandar.", true); }
  ev.target.disabled = false; if (!avReg) pintarAvisos();
});
avEl("btn-av-baja").addEventListener("click", async (ev) => {
  ev.target.disabled = true;
  try { await llamarAvisos({ accion: "baja", endpoint: avReg.endpoint, llave: avReg.llave }); } catch { /* si no hay conexion, igual se borra solo cuando el robot vea que no existe */ }
  try { const { sub } = await suscripcion(); await sub?.unsubscribe(); } catch { /* nada */ }
  guardarReg(null); guardarLocal("avisos_reanotada", null); avCfg = { ...AV_DEFECTO }; guardarLocal("avisos_cfg", avCfg);
  avQuiere = false; guardarLocal("avisos_quiere", false); avCaido = null; guardarLocal("avisos_caidos", null); // desactivado A PROPOSITO: sin cartel
  ev.target.disabled = false; avMsj("Avisos desactivados en este celular."); pintarAvisos(); if (ultimos) render(ultimos);
});
// ---------- v28: volver a anotarse SOLA ----------
// Si la persona quiere avisos y el permiso de notificaciones sigue dado, la app se vuelve a anotar sola (mismas opciones,
// sin preguntar nada) cuando: el celular perdio la suscripcion, el servicio de avisos (Google/Mozilla/Apple) la dio de
// baja (410), el navegador la cambio, o el servidor no tenia este celular. Se revisa al abrir y al volver a la app.
// Si el permiso NO esta dado, no se puede (el navegador exige un toque): queda el cartel "Tus avisos ... se desactivaron".
// Dos ventanas (o el sw) nunca a la vez; y si el servicio de avisos se cuelga, a los 45 s se suelta (se reintenta la proxima vez).
const conTope = (pr, ms) => Promise.race([pr, new Promise((_, mal) => setTimeout(() => mal(new Error("el servicio de avisos no contestó")), ms))]);
const conCerrojo = (f) => navigator.locks?.request ? navigator.locks.request("tu-faro-avisos", () => conTope(f(), 45000)) : conTope(f(), 45000);
const MOTIVO_CORTO = { sin_suscripcion: "el celular había perdido la suscripción", servicio_410: "el servicio de avisos la había dado de baja",
  cambio_navegador: "el navegador la cambió", servidor_no_la_tenia: "el servidor no tenía este celular" };
async function reanotar(motivo, viejo, tirar) {
  const { reg } = await suscripcion();
  let sub = await reg.pushManager.getSubscription();
  if (sub && tirar && sub.endpoint === tirar) { await sub.unsubscribe().catch(() => {}); sub = null; } // SOLO la que murio (nunca otra)
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64aBytes(VAPID_PUBLICA) });
  const j = sub.toJSON();
  let hecho = false;
  if (viejo?.llave) { // con la llave de la anterior: el servidor pasa todo a la nueva (opciones, lo ya avisado, la pausa)
    const r = await llamarAvisos({ accion: "cambio", endpoint: viejo.endpoint, llave: viejo.llave, nuevo: { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }, motivo, contexto: contexto() });
    if (r.ok && r.llave) { guardarReg({ endpoint: j.endpoint, llave: r.llave }); hecho = true; }
    else if (r.estado !== 403 && r.estado !== 400) throw new Error(r.error ?? `error ${r.estado}`);
  }
  if (!hecho) await altaAvisos(sub, motivo);
  avQuiere = true; guardarLocal("avisos_quiere", true); avCaido = null; guardarLocal("avisos_caidos", null);
  guardarLocal("avisos_reanotada", { cuando: new Date().toISOString(), motivo });
  return true;
}
// El servidor dijo que esta suscripcion no va mas (410) o no la conoce (403): con permiso, se anota sola; si no, cartel.
async function caida(motivo) {
  const viejo = leerLocal("avisos_reg");
  if (Notification.permission === "granted" && avQuiere) {
    await reanotar(motivo, motivo === "servidor_no_la_tenia" ? null : viejo, motivo === "servicio_410" ? viejo?.endpoint : null);
    pintarAvisos(); if (ultimos) render(ultimos); return true;
  }
  avisosSeCayeron(Notification.permission === "denied" ? "bloqueado" : motivo === "servicio_410" ? "servicio" : "sin_permiso");
  return false;
}
let revisadaEn = 0, revisando = false;
async function revisarSuscripcion() {
  if (!soportaPush() || revisando) return;
  revisando = true; revisadaEn = Date.now();
  try {
    await conCerrojo(async () => {
      avReg = leerLocal("avisos_reg"); avQuiere = leerLocal("avisos_quiere") ?? !!avReg; avCaido = leerLocal("avisos_caidos"); // pudo cambiarlo otra ventana
      if (!avQuiere) return;
      const { sub } = await suscripcion();
      // Si el sw ya se volvio a anotar con la app cerrada, se toma lo que dejo.
      const k = "indexedDB" in window ? await kv("readonly", (st) => st.get("avisos")).catch(() => null) : null;
      if (k?.endpoint && k.llave && sub?.endpoint === k.endpoint && avReg?.endpoint !== k.endpoint) {
        guardarReg({ endpoint: k.endpoint, llave: k.llave }); avCaido = null; guardarLocal("avisos_caidos", null);
        if (k.reanotada) guardarLocal("avisos_reanotada", k.reanotada);
      } else if (avReg && !k && "indexedDB" in window) guardarReg(avReg); // celulares que venian de la v27: se llena la cajita
      const perm = Notification.permission;
      if (perm !== "granted") { // sin permiso no se puede volver a anotar sola: se anota en el registro y queda el cartel
        if (avReg) { llamarAvisos({ accion: "permiso", endpoint: avReg.endpoint, llave: avReg.llave, estado: perm, contexto: contexto() }).catch(() => {}); avisosSeCayeron(perm === "denied" ? "bloqueado" : "sin_permiso"); }
        return;
      }
      if (!avReg) { // se habia caido antes (o con una version vieja): se anota sola
        const serv = avCaido?.motivo === "servicio";
        await reanotar(serv ? "servicio_410" : "sin_suscripcion", null, serv ? sub?.endpoint : null); return;
      }
      if (!sub) { await reanotar("sin_suscripcion", avReg); return; }
      if (sub.endpoint !== avReg.endpoint) { await reanotar("cambio_navegador", avReg); return; }
      const r = await llamarAvisos({ accion: "actualizar", endpoint: avReg.endpoint, llave: avReg.llave, prefs: prefsAvisos() });
      if (r.estado === 410) await reanotar("servicio_410", avReg, avReg.endpoint);
      else if (r.estado === 403) await reanotar("servidor_no_la_tenia", null);
    });
  } catch { // sin conexion u otro problema: se reintenta al volver a la app. Si quedo SIN suscripcion, que se vea (cartel).
    try { const { sub } = await suscripcion(); if (!sub && leerLocal("avisos_reg")) avisosSeCayeron("sin_suscripcion"); } catch { /* nada */ }
  }
  revisando = false;
  pintarAvisos(); if (ultimos) render(ultimos);
}
// Tocar un aviso abre la app en la seccion que corresponde.
function irDesdeAviso(id) {
  if (!/^(sec-[a-z-]+|ajustes)$/.test(id)) return;
  const intentar = (n) => { if (document.getElementById(id) && ultimos) irA(id); else if (n > 0) setTimeout(() => intentar(n - 1), 400); };
  intentar(25);
}
pintarAvisos();

// Color de la barra del celular: negra en modo noche.
function colorBarraCelular() {
  const noche = document.documentElement.dataset.tema === "noche";
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => { m.dataset.normal ??= m.content; m.content = noche ? "#000000" : m.dataset.normal; });
}

// ---------- aviso de responsabilidad (primera vez) ----------
const AVISO_VERSION = 1; // si se cambia el texto del aviso, subir este numero: todos lo vuelven a ver y aceptar
const avisoDlg = document.getElementById("aviso-inicial");
const avisoAceptado = () => { const a = leerLocal("aviso_aceptado"); return a && a.v === AVISO_VERSION ? a : null; };
function mostrarAvisoSiHaceFalta() { if (!avisoAceptado() && !avisoDlg.open) avisoDlg.showModal(); }
avisoDlg.addEventListener("cancel", (ev) => ev.preventDefault()); // no se cierra con "atras" ni tocando afuera: hay que aceptar
document.getElementById("btn-aviso-ok").addEventListener("click", () => {
  guardarLocal("aviso_aceptado", { v: AVISO_VERSION, fecha: new Date().toISOString() });
  avisoDlg.close();
  if (ultimos) render(ultimos);
});

// ---------- arranque ----------
colorBarraCelular();
if (!window.MODO_PRUEBA) { // la pagina de pruebas (solo en la compu) usa las funciones sin bajar datos
  mostrarAvisoSiHaceFalta();
  if (location.hash === "#mapa") { history.replaceState(null, "", location.pathname + location.search); pestana = "mapa"; guardarLocal("pestana", "mapa"); } // enlaces viejos al mapa
  const irHash = () => { const irH = location.hash.match(/^#ir=([a-z-]+)$/); if (irH) { history.replaceState(null, "", location.pathname + location.search); irDesdeAviso(irH[1]); } };
  irHash(); window.addEventListener("hashchange", irHash);
  if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", (ev) => { if (typeof ev.data?.ir === "string") irDesdeAviso(ev.data.ir); });
  const cache = leerLocal("ultimos_datos");
  if (cache) render(cache.d);
  actualizar();
  setInterval(() => { if (document.visibilityState === "visible") actualizar(); }, REFRESCO_MS);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { comprobandoAlVolver(); actualizar(); if (Date.now() - revisadaEn > 10 * 60000) revisarSuscripcion(); } });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((reg) => { revisarSuscripcion(); vigilarVersion(reg); }).catch(() => {});
}

// ---------- version nueva de la app ----------
// La app abre con los archivos guardados; por detras pregunta si hay version nueva (sin esperar ni mostrar errores si no hay señal).
// Cuando la nueva esta bajada entera: si recien abriste y no tocaste nada, se actualiza sola; si no, cartel y elegis vos.
// Los datos guardados (calado, buque, ajustes, notas, avisos, GPS) no se tocan: estan aparte de los archivos.
const RECIEN_ABIERTA_MS = 15000;
let abiertaEn = Date.now(), tocada = false, recargando = false;
for (const ev of ["pointerdown", "keydown", "wheel", "touchstart"]) addEventListener(ev, () => { tocada = true; }, { capture: true, passive: true });
const gpsPrendido = () => typeof GPS !== "undefined" && GPS.watch != null;
const enUso = () => tocada || Date.now() - abiertaEn > RECIEN_ABIERTA_MS
  || document.getElementById("panel-mapa")?.hidden === false || (typeof GPS !== "undefined" && GPS.watch != null);
function aplicarVersion(sw) { if (gpsPrendido()) { cartelVersion(sw); return; } recargando = true; sw.postMessage("actualizar"); }
// Con el GPS prendido (en cualquier pestana) el cartel NO recarga: avisa que se actualiza cuando lo apagues.
let swNuevo = null;
function cartelVersion(sw) {
  if (sw) swNuevo = sw;
  if (!swNuevo || recargando) return;
  let b = document.getElementById("cartel-version");
  if (!b) {
    b = document.createElement("button"); b.type = "button"; b.id = "cartel-version"; b.className = "cartel-version";
    (document.querySelector(".app") ? document.body : document.documentElement).appendChild(b);
  }
  const gps = gpsPrendido();
  b.classList.toggle("espera", gps);
  b.innerHTML = `${ic("campana")}<span>${gps ? "Hay una versión nueva · se actualiza cuando apagues el GPS" : "Hay una versión nueva · <strong>Tocá para actualizar</strong>"}</span>`;
  b.onclick = () => {
    if (gpsPrendido()) { cartelVersion(); return; } // nunca recargar con el GPS andando
    b.disabled = true; b.querySelector("span").textContent = "Actualizando…";
    if (swNuevo.state === "activated") location.reload(); else aplicarVersion(swNuevo); // ya quedo instalada: solo falta recargar
  };
}
function vigilarVersion(reg) {
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!recargando) return;
    if (gpsPrendido()) { recargando = false; cartelVersion(); return; } // prendiste el GPS justo en ese momento: no recarga, queda el cartel
    location.reload();
  });
  const lista = (sw) => { if (!navigator.serviceWorker.controller) return; enUso() ? cartelVersion(sw) : aplicarVersion(sw); };
  const esperar = (sw) => sw && sw.addEventListener("statechange", () => { if (sw.state === "installed") lista(sw); });
  if (reg.waiting) lista(reg.waiting);
  esperar(reg.installing);
  reg.addEventListener("updatefound", () => esperar(reg.installing));
  const preguntar = () => reg.update().catch(() => {}); // sin señal: no pasa nada, se vuelve a preguntar la proxima vez
  preguntar();
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { abiertaEn = Date.now(); tocada = false; preguntar(); } });
}
