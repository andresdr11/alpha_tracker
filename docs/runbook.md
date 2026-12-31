# Runbook

Qué hacer cuando hay que hacer algo. Ordenado por frecuencia real.

## Lanzar un sync a mano

Desde la app: botón **Sync now**. Desde la terminal:

```bash
gh workflow run sync.yml -f mode=incremental
gh run list --workflow sync.yml --limit 3
```

La app además se sincroniza sola al abrirla si los datos tienen más de 6 horas.

## Forzar un rebuild completo del histórico

Necesario **siempre que se cambie una fórmula del notebook**: el modo
incremental sólo reescribe los últimos 30 días, así que el pasado se quedaría
calculado con la fórmula vieja.

```bash
gh workflow run sync.yml -f mode=full
```

También corre solo los domingos a las 04:30 UTC, como autorreparación.

## El sync ha fallado

```bash
id=$(gh run list --workflow sync.yml \
     --limit 1 --json databaseId --jq '.[0].databaseId')
gh run view $id --log | grep -iE "error|traceback"
```

Ojo: **el stdout del notebook no sale en el log de CI**, va dentro del artefacto
`analytics_executed.ipynb`. Para ver qué imprimió una celda:

```bash
gh run download $id -n portfolio-data
```

Causas por orden de probabilidad:

| Síntoma | Causa | Solución |
|---|---|---|
| `Request was throttled ... 429` | Rate limit de SnapTrade | Ya se reintenta solo. Si agota los 5 intentos, esperar y relanzar |
| `getaddrinfo failed` hacia Supabase | Proyecto pausado por inactividad | Dashboard de Supabase → Restore. Tarda 1-2 min |
| Datos vacíos o desactualizados en la app | Conexión con DEGIRO caducada | `python tools/reconnect.py` y abrir el link |
| Cabecera en rojo: «Sync failing since…» | El notebook abortó. El motivo va en el `title` del propio aviso y en `sync_runs.error_message` | Según el motivo. Si dice DESACTIVADA: `python tools/reconnect.py` |
| «Sync now» responde `DEGIRO disconnected` | La sesión que emite DEGIRO caduca a los minutos de reconectar | Reconectar. Da un tirón de datos; es limitación de la integración, no del pipeline |
| `Tipo de cambio X->EUR no encontrado` | fx_rates incompleto | Es un fallo deliberado: mejor eso que valorar a paridad. Relanzar |

## Reconectar DEGIRO

SnapTrade pierde la conexión cada cierto tiempo y los datos se congelan sin dar
error.

```bash
python tools/reconnect.py     # imprime un link
```

Abrir el link en el navegador y completar el login de DEGIRO. Después, lanzar un
sync para traer los datos frescos.

## Cambiar algo en el notebook y no romper los números

1. Guardar el baseline del último run correcto:
   `gh run download <id> -n portfolio-data -D baseline/`
2. Hacer el cambio, commit, push, lanzar el workflow.
3. Descargar el nuevo artefacto y hacer un diff numérico: series punto a punto,
   KPIs, longitud de cada colección.
4. **Si aparecen diferencias, antes de asumir una regresión**, comparar dos runs
   de la versión *anterior* entre sí. Yahoo no es determinista y produce
   diferencias de ~2 € que se parecen mucho a un bug.
5. Si el cambio afecta a datos históricos, terminar con un `mode=full`.

## Perfilar dónde tarda el sync

Sale en el log de cada sync (`tools/perfil.py` y las líneas `[t]`):

```bash
gh run view <id> --log | grep -E "celda |\[t\]"
```

## Comprobar que incremental y completo dan lo mismo

```bash
gh workflow run sync.yml --ref main -f verificar=true
```

Hace el sync normal y después lo calcula todo desde cero, sin escribirlo, y compara
las series punto a punto. El run acaba en rojo si algo anterior a hoy difiere.

Si se sospecha de lo guardado, `mode=full` lo ignora y lo rehace.

## Cambiar la base de datos

1. Fichero nuevo en `supabase/migrations/`. Si crea una tabla, lleva RLS **y sus `grant`**:
   desde 2026 Supabase no abre a la API las tablas nuevas (ver `0020_permisos.sql`).
2. `python tools/sql_unico.py` regenera `supabase/setup.sql`, el que pega quien instala de
   cero. El CI falla si está desfasado.
3. En una base que ya existe se pega solo el fichero nuevo.

## Claves nuevas de Supabase

Supabase retira `anon` y `service_role` a principios de 2027. Las nuevas se sacan de
*Settings → API Keys* y van en las MISMAS variables: la `publishable` en
`NEXT_PUBLIC_SUPABASE_ANON_KEY` (Vercel) y la `secret` en `SUPABASE_SERVICE_ROLE_KEY`
(Vercel, secretos de GitHub y `.env.local`). Después, redesplegar y lanzar un sync. Las
antiguas se desactivan solo cuando todo lo anterior va. Las llamadas sin librería pasan por
`notebook/supabase_rest.py`: una clave nueva no puede ir en `Authorization`.

## Avisos en el móvil

**Montarlo (una vez):** pegar `supabase/migrations/0018_avisos.sql` entero en Supabase →
SQL Editor → Run. No hay variables que poner en Vercel: las claves nacen en la base de
datos. Hasta entonces la hoja dice «Not set up yet».

**¿Está corriendo?** En el SQL Editor:

```sql
select start_time, status, return_message from cron.job_run_details order by start_time desc limit 5;
select created, status_code, content from net._http_response order by created desc limit 5;
```

La segunda da lo que contestó la app: `{"personas":1,"enviados":0,"fallos":0}` es lo
normal. Un 401 es que el secreto no coincide, un 503 que falta la migración, un 500 está
en los logs de Vercel (`vigilante: ...`). Sin ningún móvil dado de alta no llama.

**Pararlos para todos:** `select cron.unschedule('avisos-vigilar');`. Volver a lanzar la
migración los pone otra vez.

## Impuestos

Montarlo: pegar `supabase/migrations/0019_impuestos.sql` en Supabase > SQL Editor > Run y
lanzar un sync. Hasta entonces el sync lo salta y lo dice en su log.

Si la tarjeta no se actualiza, buscar `AVISO: sin impuestos` en `analytics_executed.ipynb`
(artefacto del run): dice qué valor no cuadra. Ahí también sale cada venta con su coste.

Una vez al año, en enero: repasar los tramos (`ESCALA` en `notebook/impuestos.py`).

## Rotar el GITHUB_TOKEN

Rotado el 07/09/2026. Lo que había no era un PAT acotado: era un token OAuth
de la CLI de GitHub (`gho_`) con scopes `repo, workflow, gist, read:org`, es
decir **escritura en los 18 repositorios**, no sólo en éste. Comprobar el
prefijo antes de dar por hecho el alcance de lo que se está rotando.

1. GitHub → Settings → Developer settings → Personal access tokens →
   Fine-grained. Repositorio: sólo `alpha-tracker`. Permiso:
   **Actions: Read and write** — `Read-only` NO vale: "Sync now" hace un
   `workflow_dispatch`, que es una escritura, y devuelve 403.
2. Sustituirlo en `.env.local`.
3. **Verificar el token nuevo ANTES de revocar el viejo**, que aún sirve de red:

   ```bash
   set -a && . ./.env.local && set +a
   # debe dar 403: ya no puede escribir en otros repos
   curl -o /dev/null -w '%{http_code}
' -X POST      -H "Authorization: Bearer $GITHUB_TOKEN"      https://api.github.com/repos/<propietario>/<otro-repo>/actions/workflows/x.yml/dispatches -d '{"ref":"main"}'
   # debe dar 204: sí puede lanzar el sync
   curl -o /dev/null -w '%{http_code}
' -X POST      -H "Authorization: Bearer $GITHUB_TOKEN"      https://api.github.com/repos/<propietario>/<repo>/actions/workflows/sync.yml/dispatches -d '{"ref":"main"}'
   ```

   Un token fine-grained lista los 18 repos igualmente: incluye lectura de los
   **públicos**, que la tiene cualquiera. Lo que importa es el 403 de escritura.
4. Vercel → Settings → Environment Variables, **los tres entornos**. Preview se
   olvida siempre y es lo que deja las previews con
   `MIDDLEWARE_INVOCATION_FAILED`. Desde la CLI:

   ```bash
   vercel env rm GITHUB_TOKEN production -y
   printf '%s' "$GITHUB_TOKEN" | vercel env add GITHUB_TOKEN production
   ```

   (Preview la CLI la pide por rama y se atasca; ésa, por el dashboard.)
5. **Confirmar que la variable se guardó de verdad**: `vercel env ls` y mirar la
   columna de antigüedad. Aquí se dio por guardada y seguía con `36d ago`; el
   redeploy republicó el token viejo y, ya revocado, la app respondió
   `GitHub dispatch failed (401)`. El 401 no fue el redeploy: fue una variable
   que nunca cambió.
6. Redeploy en Vercel (`vercel redeploy <url-de-produccion>`) o no toma el valor.
7. Revocar el viejo: GitHub → Settings → Applications → Authorized OAuth Apps →
   GitHub CLI → Revoke. Eso desloguea `gh` en la máquina; `gh auth login` lo
   recupera, y a partir de ahí `gh` y el sync dejan de compartir credencial.
8. Verificar pulsando "Sync now" en la app y comprobar que sale un run nuevo.
