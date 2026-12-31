# Documentación

El mapa del proyecto está en [`../CLAUDE.md`](../CLAUDE.md).

| Documento | Para qué |
|---|---|
| [`architecture.md`](architecture.md) | Cómo fluyen los datos, del broker a la interfaz |
| [`runbook.md`](runbook.md) | Procedimientos operativos: sync, rebuild, reconexión |
| [`design-system.md`](design-system.md) | Color, tipografía, movimiento e interacción |

## Decisiones

| Decisión |
|---|
| 0001 Notebook como motor de cálculo |
| 0002 Sync incremental con rebuild completo |
| 0003 Sin cron en el móvil |
| 0004 Un solo repositorio |
| 0005 Lenguaje de interacción heredado de Orion |
| 0006 Precio actual desde Yahoo, no SnapTrade |
| 0007 Guardarraíles contra fallos silenciosos |
| 0008 Alpha Tracker sustituye a Orion |

Una decisión nueva se añade en [`decisions/`](decisions/) con el siguiente número.
