// Solo avisos. No guarda paginas ni datos: la app se carga siempre de la red.
self.addEventListener("push", (e) => {
  let m = {};
  try {
    m = e.data ? e.data.json() : {};
  } catch {
    // iOS retira el permiso si llega un aviso y no se enseña nada: se enseña igual.
  }
  e.waitUntil(
    self.registration.showNotification(m.titulo || "Alpha", {
      body: m.cuerpo || "",
      tag: m.clave,
      icon: "/icon-192.png",
      data: { url: m.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  // Solo dentro de la app, venga lo que venga en el mensaje.
  const destino = new URL((e.notification.data && e.notification.data.url) || "/", self.location.origin);
  const url = destino.origin === self.location.origin ? destino.href : self.location.origin;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (ventanas) => {
      const v = ventanas[0];
      if (!v) return self.clients.openWindow(url);
      await v.focus();
      return v.navigate(url).catch(() => self.clients.openWindow(url));
    }),
  );
});
