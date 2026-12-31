# 0011. Avisos en el móvil: pocos, con la cifra de la app y disparados desde la base de datos

25/12/2026. Aceptada.

## Contexto

Si no se abría la app, no había forma de enterarse de nada: ni de un cierre, ni de que el
sync llevaba horas fallando (pasó el 23 y el 24 de diciembre). El autor pidió
notificaciones en el iPhone, lo más profesionales y directas posible.

## Decisión

**Avisos web, no una app nativa.** iOS los admite desde la 16.4 en las webs añadidas a la
pantalla de inicio, que es como se usa Alpha. El icono, el «from Alpha» y el aspecto los
pone iOS; solo se controla el texto. Dependencia nueva: `web-push` (Mozilla), que firma y
cifra. Hacerlo a mano era criptografía propia sin motivo.

**El reloj es pg_cron, en Supabase.** Vercel gratis solo deja un cron al día y el de GitHub
Actions se retrasa decenas de minutos. Llama a los minutos 5, 15, 25...: el cierre de Nueva
York (22:00 en Madrid) sale a las 22:15. El secreto con el que se identifica y las claves
de firma nacen en la base de datos: montarlo es pegar una migración, sin variables nuevas.

**Cinco avisos:** cierre del día, movimiento fuerte (3, 5 o 10%), hito, dividendo y sync
caído.

- Como mucho dos de movimientos al día, y varios a la vez son uno solo.
- Nada de 23:00 a 08:00, hora de quien recibe.
- El hito es cada 5.000 € hasta 100.000, y solo la primera vez que se pasa. Las paradas de
  Planning no sirven: viven en el navegador y dependen del objetivo elegido.
- El sync se avisa a las 12 h sin uno bueno, no en el primer fallo: casi todos se arreglan solos.
- Sin euros mientras no se activen: la pantalla bloqueada la ve cualquiera.

**Una sola hoja, solo en móvil:** interruptores y, debajo, los últimos avisos. Se diseñó
antes con cuatro pantallas (bienvenida, permiso, ajustes y campana), iconos y un aviso de
muestra. El autor lo vio recargado: se quitó todo lo que no fuera el interruptor o el aviso.

## Consecuencias

- No son al segundo: hasta 10 minutos de retraso.
- Si Yahoo falla en una posición, esa vuelta no avisa de precios. Mejor callar que decir
  una cifra que no es.
- Un aviso que Apple no acepta se borra y se reintenta en la vuelta siguiente.
- De paso, la llamada mantiene despierto el proyecto de Supabase.
