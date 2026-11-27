// Guarda los archivos de la app (pantallas y codigo) para que abra al instante, con o sin señal.
// Los datos NO pasan por aca (vienen de Supabase, otro sitio): se piden frescos siempre y, si son viejos, la app los muestra en gris con su hora.
// Version nueva: al publicar, subir VERSION (y VERSION_APP en app.js, con el mismo numero).
const VERSION = 28;
const CACHE = `tu-faro-v${VERSION}`;
const ARCHIVOS = ["./", "index.html", "estilos.css", "app.js", "manifest.webmanifest", "icono-192.png", "icono-512.png", "icono.svg", "mapa.js", "senales.json", "vendor/leaflet/leaflet.js", "vendor/leaflet/leaflet.css"];

// Instalar: baja TODOS los archivos de nuevo, salteando la memoria del navegador (asi nunca guarda archivos de la version anterior).
// No se activa sola: la app decide cuando (recien abierta sin tocar nada, o cuando tocas el cartel "Hay una versión nueva").
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARCHIVOS.map((u) => new Request(u, { cache: "reload" })))));
});
self.addEventListener("message", (e) => { if (e.data === "actualizar") self.skipWaiting(); });

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// Archivos propios: lo guardado de ESTA version, al instante (sin esperar a la red). Solo si falta algo, se pide a la red.
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  e.respondWith(caches.open(CACHE).then(async (c) =>
    (await c.match(e.request, { ignoreSearch: true })) ?? (e.request.mode === "navigate" ? await c.match("index.html") : null) ?? fetch(e.request)));
});

// Avisos al celular: el robot de Supabase manda { titulo, cuerpo, ir, tipo } cifrado; aca se muestra.
self.addEventListener("push", (e) => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch { m = { cuerpo: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(m.titulo || "Tu Faro", {
    body: m.cuerpo || "", icon: "icono-192.png", badge: "icono-192.png", lang: "es-UY",
    tag: m.tipo || "tu-faro", renotify: !m.silencioso, silent: m.silencioso === true, // "en pausa" / "activo de nuevo": sin sonido ni vibracion
    data: { ir: typeof m.ir === "string" ? m.ir : "" },
  }));
});
// Tocar el aviso: abre Tu Faro (o la trae al frente) en la seccion que corresponde.
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const ir = /^(sec-[a-z-]+|ajustes)$/.test(e.notification.data?.ir ?? "") ? e.notification.data.ir : "";
  const url = new URL(ir ? `./#ir=${ir}` : "./", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => {
    const c = cs.find((x) => x.url.startsWith(self.registration.scope));
    if (c) { if (ir) c.postMessage({ ir }); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});

// v28: si el navegador CAMBIA la suscripcion de avisos (evento "pushsubscriptionchange"), se vuelve a anotar solo,
// aunque la app este cerrada, con las mismas opciones. La app le deja aca (IndexedDB) la direccion y la llave del celular.
function kv(modo, hacer) {
  return new Promise((ok, mal) => {
    const r = indexedDB.open("tu-faro", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onerror = () => mal(r.error);
    r.onsuccess = () => { const db = r.result, t = db.transaction("kv", modo), q = hacer(t.objectStore("kv")); t.oncomplete = () => { db.close(); ok(q.result); }; t.onerror = () => { db.close(); mal(t.error); }; };
  });
}
const b64aBytes = (s) => { const t = s.replace(/-/g, "+").replace(/_/g, "/"); return Uint8Array.from(atob(t + "===".slice((t.length + 3) % 4)), (c) => c.charCodeAt(0)); };
// que la app y el sw no se anoten a la vez; si el servicio de avisos se cuelga, a los 45 s se suelta
const conTope = (pr, ms) => Promise.race([pr, new Promise((_, mal) => setTimeout(() => mal(new Error("sin respuesta")), ms))]);
const conCerrojo = (f) => self.navigator?.locks?.request ? self.navigator.locks.request("tu-faro-avisos", () => conTope(f(), 45000)) : conTope(f(), 45000);
self.addEventListener("pushsubscriptionchange", (e) => {
  e.waitUntil(conCerrojo(async () => {
    const a = await kv("readonly", (s) => s.get("avisos")); // { endpoint, llave, url, vapid }
    if (!a?.endpoint || !a.llave || !a.url || !a.vapid) return; // este celular no tiene avisos activados
    let sub = e.newSubscription ?? await self.registration.pushManager.getSubscription();
    if (sub?.endpoint === a.endpoint) return; // sigue la misma: nada que hacer
    if (!sub) sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64aBytes(a.vapid) });
    const j = sub.toJSON();
    const r = await fetch(a.url, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accion: "cambio", endpoint: a.endpoint, llave: a.llave, nuevo: { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }, motivo: "cambio_navegador", contexto: "sw" }) });
    const x = await r.json().catch(() => ({}));
    if (r.ok && x.llave) await kv("readwrite", (s) => s.put({ ...a, endpoint: j.endpoint, llave: x.llave, reanotada: { cuando: new Date().toISOString(), motivo: "cambio_navegador" } }, "avisos"));
  }).catch(() => { /* sin conexion: la app lo arregla la proxima vez que se abra */ }));
});
