# 0008 — Alpha Tracker sustituye a Orion

**Fecha:** 2026-08-26 · **Estado:** vigente ·
**Registrada a posteriori:** la decisión se tomó alrededor del 2026-08-02, con
el primer commit de la app. Nadie la escribió entonces; esto reconstruye el
porqué a partir de lo que quedó archivado, porque el autor preguntó y no
había dónde mirarlo.

## Contexto

El dashboard anterior se llamaba `Orion` y hoy está archivado
fuera de este repositorio. Estuvo en producción de abril a junio
de 2026 como el proyecto `portfolio-test-website` en Vercel.

Funcionaba, y su diseño de interacción era mejor que el de lo que vino después.
Pero tenía tres problemas que no se arreglaban desde dentro:

**Había que desplegarlo a mano.** Era un `portfolio.html` de 9.447 líneas y
450 KB generado desde el notebook, con el CSS, el JS y los datos dentro. El
ciclo era: ejecutar el notebook, mover el JSON, lanzar `deploy.bat`. Cada vez
que querías ver el dato de hoy. Un tracker que exige un despliegue manual para
estar al día deja de usarse en dos semanas.

**La cartera entera era pública.** `portfolio_data.json` estaba trackeado en git
y no había `.vercelignore`, así que se servía como fichero estático junto al
HTML. Cualquiera con la URL se descargaba posiciones, movimientos y cantidades.
El HTML no tenía ninguna capa de autenticación propia.

**Un fichero de 9.447 líneas se rompe.** La prueba está en el propio directorio:
`portfolio_broken_backup.html`, 435 KB. La estrategia de copia de seguridad era
duplicar el fichero entero.

## Decisión

Se reconstruye como aplicación: Next.js en Vercel, datos en Supabase con RLS,
autenticación propia y un pipeline en GitHub Actions cada 6 horas.

Los tres problemas desaparecen: el sync es automático, los datos van detrás de
un login, y el código se puede tocar por partes sin arriesgar el conjunto.

**El coste fue el carácter.** Orion tenía 16 `@keyframes`, 117 transiciones y 37
puntos de interacción conectados entre sí. La primera versión de Alpha Tracker
nació con 0 keyframes y 2 handlers. Resolvió lo importante y dejó atrás lo único
que Orion hacía mejor: un dato que cambiaba no se veía cambiar.

Eso **no era parte de la decisión, sino una deuda que quedó pendiente**, y es lo
que se está saldando desde el 22-08-2026 según `docs/design-system.md` y la
decisión 0005.

## Consecuencias

- El sync corre solo. Ver `0002` y `0003`.
- Los datos requieren sesión. RLS por usuario, y la clave de servicio solo la
  usa el pipeline.
- Se puede iterar sin miedo: cada componente es un fichero, y el despliegue va
  por git con rollback instantáneo en Vercel.
- El notebook no cambió de papel: sigue siendo el motor de cálculo (`0001`).
- **Orion no se borra.** Su archivo es la referencia: si un valor de diseño no
  está en `design-system.md`, estaba en su `portfolio.html`.

## Pendiente

`portfolio-test-website` **sigue publicado en Vercel** con los datos de junio
accesibles sin autenticación. Archivarlo en local no lo despublica; hay que
borrar el proyecto en Vercel. Está en la lista de `CLAUDE.md` desde el 18-08.
