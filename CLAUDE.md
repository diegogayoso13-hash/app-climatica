# Tu Faro (app-climatica)

## Cómo hablar con el usuario
- Responder siempre en español rioplatense, claro y sin tecnicismos; el usuario no es programador.

## Reglas de la app (no romper)
- No cambiar NUNCA el nombre ni la ubicación de `docs/sw.js` (ni el alcance con que se registra). La suscripción a los avisos al celular está atada a ese archivo: si cambia, se pierden las suscripciones de todos los celulares.
- En cada versión nueva: subir `VERSION` en `docs/sw.js` y `VERSION_APP` en `docs/app.js` con el mismo número, y probar antes de publicar que la suscripción a avisos sigue igual después de actualizar.
- Pestañas de abajo: Tiempo · Canal · Mapa · Más. El mapa es una pestaña propia y ocupa todo entre la barra de arriba y las pestañas (no se desliza).
- GPS: se prende SOLO con el botón del pin (nunca solo al abrir la app ni el mapa). El pin nunca lo apaga: prendido, centra en tu posición. Se apaga solo con el botón "Apagar GPS" del detalle del cartel de posición, o al cerrar la app. Sigue andando al cambiar de pestaña (puntito en la pestaña Mapa).
- Con el GPS prendido la app nunca se recarga para actualizarse (ni sola ni tocando el cartel de versión nueva).
- Avisos (desde v28): si la persona quiere avisos y el permiso sigue dado, la app se vuelve a anotar sola (al abrir, al volver y con "pushsubscriptionchange" en docs/sw.js). Como máximo 1 aviso de "en pausa" cada 3 h; los avisos de verdad no tienen límite. En pruebas usar SOLO celulares de prueba: nunca tocar las suscripciones reales (hay usuarios reales además de Diego).
- Para publicar un cambio del robot de avisos: primero respaldo del robot puesto en `respaldos/robot-avisos-antes-de-vNN/` (+ etiqueta git) y probarlo en una copia; después robot, después app.
- Estado del robot (desde v29): rojo SOLO con el estado recién traído (menos de 3 min) y un problema confirmado. Mientras no llega: "comprobando…" gris; sin señal: gris; con señal pero 1 min sin poder traerlo: amarillo "No se pudo comprobar el estado · HH:MM" (HH:MM = última vez comprobado bien). El cartel de arriba distingue "Sin señal" (rojo, celular sin internet) de "No se pueden traer datos nuevos" (amarillo, el servidor no contesta o da error).
- Prueba de modelos (robot aparte "prueba_modelos", NO se muestra en la app; "recolectar" no se toca): ICON "sea", ECMWF 9 km y Met Office 10 km, guardados en tablas cerradas al público. Empezó el 27/11/2026 y termina sola el 11/12/2026 (se borra su programación). El informe (contra el promedio horario de Norden) va el 16/12 junto con el informe final del B2 (comparación de marea). No sumar ni sacar modelos sin OK.
- Volver atrás la v28: decir "Volvé el robot de avisos al respaldo de antes de la v28" (sube `respaldos/robot-avisos-antes-de-v28/` como función "avisos", verify_jwt false) y volver la app a la v27 (etiqueta git `robot-avisos-antes-de-v28`, carpeta docs/). La base no se toca.
