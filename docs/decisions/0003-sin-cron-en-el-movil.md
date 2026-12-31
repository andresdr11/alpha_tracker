# 0003 — No hay cron en el móvil: auto-sync al abrir

**Fecha:** 2026-08-18 · **Estado:** vigente

## Contexto

Objetivo: abrir la app en el iPhone y ver datos frescos sin pulsar nada.

iOS no ofrece a las web apps ningún planificador en segundo plano. No hay
Background Sync ni Periodic Background Sync en Safari, tampoco para una PWA
instalada. Un cron en el dispositivo no es posible, punto.

## Decisión

Dos mecanismos del lado servidor y cliente:

1. Cron de GitHub Actions cada 6 horas: cuando se abre la app, los datos ya
   suelen estar frescos.
2. `SyncButton` lanza un sync al montarse y en `visibilitychange` (el evento que
   dispara la PWA al volver a primer plano), **sólo si el último sync correcto
   tiene más de 6 horas**.

## Consecuencias

- El guard de staleness no es opcional: sin él, cada vistazo al móvil dispararía
  una ejecución del pipeline y SnapTrade responde con 429. Ese throttling ya
  tumbó tres syncs.
- El botón y el disparo automático comparten código y un guard de "una a la vez".
- `/api/sync` pasa a estar en el camino crítico de abrir la app: si el
  `GITHUB_TOKEN` caduca, el usuario ve un error nada más entrar.
