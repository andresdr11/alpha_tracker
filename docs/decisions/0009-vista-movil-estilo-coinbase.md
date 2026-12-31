# 0009: Vista móvil al estilo de la app de Coinbase para iOS

**Fecha:** 2026-12-03 · **Estado:** vigente en alcance y reglas. El aspecto
(colores, fondo, chasis, barra, tarjetas) es el de `0013-orbita.md` desde el
27/12/2026: lo de abajo sobre Aurora, verde azulado o negro es historia

## Contexto

Alpha Tracker se usa sobre todo instalada como PWA en el iPhone, pero todo su
sistema de presentación está pensado para un portátil: paleta oscura de tres
planos, Space Grotesk, KPIs centrados, tarjetas con respuesta al hover, la
geometría heredada de Orion y un gráfico con relleno dual y anillos de sonar.
En el teléfono eso se lee como la web de escritorio encogida.

El autor quiere que en el móvil se sienta como una app nativa de primer nivel y ha
elegido como referencia la app de Coinbase para iOS (las capturas de referencia
son de esa marca y no se incluyen en la copia pública del repositorio):
valor grande, gráfico de borde a borde con scrub táctil, chips de rango, fila de
acciones rápidas y listas de activos limpias.

La rama `ios-pwa` (01/12/2026) adaptaba el escritorio al teléfono (tema claro B,
cabecera en una fila, bienvenida con Face ID). Esta decisión va más allá: una
vista móvil propia. Se reutilizan sus aprendizajes de iOS (barra de estado
`default` con un tema claro, campos a 16px para que iOS no haga zoom,
`touch-action: pan-y` en el gráfico para poder desplazar la página desde encima).
Qué hacer con esa rama (fusionarla, descartarla o quedarse con partes) está sin
decidir.

## Decisión

1. **Por debajo de 768px (el `md` de Tailwind) hay una vista móvil** inspirada en
   la app de Coinbase. Inspiración en estructura, jerarquía, gestos y ritmo
   visual, no un clon: no se usan su nombre, su logo, sus iconos ni sus
   tipografías. La marca sigue siendo Alpha.
2. **Mismas rutas y mismos datos.** Nada de ruta `/m`. La vista se activa por
   ancho; el escritorio queda intacto.
3. **Alcance:** Overview (Home), ficha de posición (`/position/[ticker]`) y
   Performance. Income y Planning solo heredan los tokens y la barra inferior.
4. **Alpha Tracker no opera.** Donde Coinbase pone Comprar, Vender o Convertir,
   la fila de acciones rápidas lleva Add transaction, Portfolios (cambiar de
   cartera), vs Index (comparar con un índice) y Sync.
5. **Estilo Aurora** (cambio del autor del mismo 03/12/2026, sobre su
   referencia `aurora-reference.html`; sustituye a la paleta clara tipo
   Coinbase de las tandas 1 y 2): fondo azul noche con resplandores (degradado
   radial de `#1e2a7a` a `#07070f`), tarjetas de cristal (blanco al 6 %, borde
   al 12 %, radios 26, 22 y 16), acento `#60A5FA`, ganancias `#2FE08B` y
   pérdidas `#FF4D6A` (rojo igual de intenso que el verde). Un solo tema, oscuro. Todos los colores en el primer
   bloque de `src/app/movil.css`; los de escritorio no se tocan.

### Reglas de presentación que se levantan solo en móvil

En escritorio siguen vigentes. Detalle en `docs/design-system.md` → "Vista móvil".

- Paleta oscura de tres planos y "token nuevo solo con significado".
- Tipografía: otra fuente, otros pesos, cifra héroe a 48px o más; la escala de
  10 a 17px no es un límite.
- La firma de sección (marca verde de 2x12px).
- KPIs centrados.
- Chasis: tarjetas con degradado, radios, sombras y efectos de hover.
- Estilo de gráfico: sin relleno dual ni anillos de sonar; se conserva la lógica.
- Listas con scroll interno y siete filas fijas.
- Las "Medidas de Orion" y la espera a la tanda 6 para el pase de iOS.
- Movimiento: se permiten transiciones de navegación (hojas inferiores, cabecera
  que colapsa). Siguen las tres curvas; un muelle sería un token nuevo con motivo.

### Reglas que no se levantan nunca

- Las cifras no se calculan en el frontend ni se duplican: salen de `revalue()`,
  `posicionesAMostrar()`, `cifrasVivas()`, `seriesVivas()`, `filasVivas()`,
  `dayChange` y `compararConIndice()`. Un solo reloj y un solo payload; KPI y
  gráfico al céntimo. Ni `notebook/`, ni `supabase/`, ni `scripts/`, ni
  migraciones.
- Formato con `src/lib/calc.ts`, dos decimales como máximo, `nombreCorto()`.
- `ScrubChart` en SVG a mano, adaptado para táctil; ni Chart.js ni librerías de
  gráficos.
- `useCountUp` con el valor definitivo, `arranque = listo && montado` y el primer
  pintado definitivo.
- `--pos`/`--neg` solo para rendimiento; la composición nunca en verde o rojo.
- Nada solo en hover; pointer events cuando el gesto lleva datos; 44px de área
  táctil; nada pegado en estado activo tras un tap; accesibilidad completa y
  `prefers-reduced-motion` también en JS.
- Claves de React con prefijo por cartera (`claves.test.mjs`) y `npm test` en
  verde.
- Refrescar (gesto o botón) solo pide cotizaciones y datos (`router.refresh()`);
  el pipeline solo se lanza con la guarda de 6 horas de `SyncButton` (0003).
- Credenciales y RLS de Supabase intactas: nada de `broker_connections` en el
  navegador.
- Sin dependencias nuevas sin preguntar; iconos como SVG en línea.
- Textos de la interfaz en inglés.

### Cuando una regla del repo choca con la vista móvil

Si es de presentación y seguirla empeora el móvil, no se sigue: la desviación se
limita a menos de 768px y se anota abajo, en "Desviaciones", con la regla y el
motivo. Si es de datos, seguridad o sincronización, no se salta: se busca la
solución dentro de la regla y, si no la hay, se pregunta al autor con el
conflicto y dos o tres opciones. Ante la duda, una regla es de datos.

## La fuente: Hanken Grotesk

Desde el 04/12/2026 la fuente de TODA la vista móvil es **Hanken Grotesk**
(licencia OFL, `next/font/google`, variable con todos los pesos). Antes era Inter.
El autor probó tres grotescos libres al lado del prototipo del gráfico estilo
Robinhood (Hanken Grotesk, Host Grotesk e Instrument Sans) y eligió esta. La de
Robinhood, Capsule Sans, es propietaria y no se puede incrustar.

Es la regla: todo texto y todo número de la vista móvil (Overview, Performance,
Income, Planning, la ficha de posición, botones, hojas y barra inferior) sale de
las variables `--font-space-grotesk` y `--font-dm-sans`, que dentro de la media
query móvil apuntan a `--font-hanken` (`movil.css`). Un componente nuevo no declara
su `font-family`: usa `font-display` o `font-sans` y hereda esto. Nada fija una
fuente a mano.

- **Cifras tabulares** (`tnum`), de las que depende toda la app: un número que
  cambia no baila. Hanken Grotesk las trae.
- **Cifras grandes en peso medio (500)**, como el prototipo aprobado: la cifra de
  Home, el rendimiento tuyo en Performance, el resumen de Returns y el total del
  podio. Las etiquetas y los títulos siguen en 700/800.

**Sin penalizar el escritorio:** se declara con `preload: false` y solo la usa CSS
dentro de la media query móvil, así que el escritorio no descarga el fichero. El
escritorio sigue en Space Grotesk y DM Sans.

Inter (la elección original: grotesco neutro, cifras tabulares, eje `opsz`) se
quitó de `layout.tsx`. Las menciones a Inter más abajo son el histórico de por qué
se levantaron las reglas de tipografía, que sigue valiendo con la fuente nueva.

## Consecuencias

- Dos sistemas de presentación en un código: la frontera es 768px. Los datos y
  los formatos son compartidos, así que las cifras no pueden divergir entre
  vistas.
- `CLAUDE.md` y `docs/design-system.md` dicen "en escritorio" en sus reglas de
  presentación y tienen una sección "Vista móvil".
- **Un componente con efectos no se monta dos veces aunque una copia esté oculta
  con CSS.** `SyncButton` sincroniza solo al abrir y escucha `alpha:sync-now`:
  dos copias montadas son dos syncs. Donde la estructura difiere entre vistas,
  se elige qué montar, no qué esconder.

## Desviaciones

Cada regla de presentación que la vista móvil se salta, con su motivo. Todas
solo por debajo de 768px.

**Tanda 0** (documentación): ninguna.

**Tanda 1** (tokens y armazón):

- "Paleta oscura de tres planos": en móvil, superficies claras por defecto y
  oscuras según el sistema. Es la decisión 5.
- "Space Grotesk y DM Sans": Inter, por lo dicho arriba.
- "Chasis" (degradado, sombra, hover): tarjetas planas, también en Income y
  Planning, que heredan los tokens.
- "El selector de cartera es una píldora que despliega hacia la derecha":
  píldora y hoja inferior propias (`components/movil/Carteras.tsx`). La hoja de
  `AccountTabs` no se arrastra ni atrapa el foco.
- "El ámbar es la firma" (pestaña activa, foco): en móvil el acento es el azul
  `--accent`; `--alpha` queda para los avisos.
- Barra de estado de iOS `default` en vez de `black-translucent`: con tema claro
  la hora salía en blanco. Hay que volver a añadir la app a la pantalla de inicio.

- La tira de índices toma el fondo de la página en vez de negro.

Los estilos viven en `src/app/movil.css`, aparte de `globals.css`.

(La paleta clara y la barra de estado `default` de esta tanda quedaron
sustituidas por el estilo Aurora: ver abajo.)

**Tanda 2** (Home, parte de arriba):

- "KPIs centrados" y "escala de 10 a 17px": el valor va a la izquierda, en Inter
  a 48px o más, con el cambio debajo como "↗ +€24,13 (+0,09%) 1D" en vez de la
  píldora "▲ % · € · periodo". Son las mismas cifras: `ValuePnlChart` las
  calcula una vez y `movil/ValorMovil.tsx` solo las pinta.
- "Estilo de gráfico": línea azul limpia de borde a borde, sin relleno dual, sin
  sonar y sin caja flotante (`ScrubChart limpio`). Al recorrer la curva con el
  dedo la cabecera pasa a decir el valor, el cambio y la fecha del punto, y la
  línea de debajo lo invertido en ese punto. El lector de pantalla sigue
  leyendo las filas de `tooltip()`.
- El azul de la línea no es rendimiento; el verde y el rojo siguen solo en la
  cifra del cambio.
- En móvil las posiciones van justo después de las acciones rápidas, antes del
  reparto.
- Tirar hacia abajo para refrescar solo hace `router.refresh()`; el botón Sync de
  la fila de acciones lanza el mismo evento que el de escritorio
  (`alpha:sync-now`) y lo atiende el único `SyncButton` montado.

**Aurora** (rediseño pedido por el autor, sustituye el aspecto de las tandas 1 y 2):

- Un solo tema oscuro en vez de claro con modo oscuro. La barra de estado vuelve
  a `black-translucent` (hora en blanco) y la página pinta su propia franja
  bajo el reloj.
- "Estilo de gráfico": relleno suave bajo la línea y trazo en degradado
  (`ScrubChart aurora`); sin resplandor desde el 04/12/2026 (el autor lo quitó:
  la línea va limpia); sigue sin relleno dual, sin sonar y sin caja flotante. La línea va verde si el rango va en ganancia y roja si va en
  pérdida, nunca azul: es rendimiento.
- El interruptor Value / P&L es el título de la cabecera y se recuerda en una
  cookie (`alpha-modo`, `lib/modo.ts`) que lee el servidor: el primer pintado
  ya es el modo elegido. P&L enseña lo mismo que el escritorio (beneficio total
  arriba, lo ganado en el rango y el TWR debajo).
- Cifra héroe en Inter 800 con tracking −0,035em: en móvil se levanta "cero
  tracking negativo en números" (la referencia lo pide y las cifras tabulares
  siguen alineadas).
- Acciones rápidas como botones rectangulares de cristal; Add en el degradado
  azul.
- Lista de posiciones propia (`movil/ListaMovil.tsx`): logo redondo, nombre,
  ticker con la cantidad y el cambio de hoy con ▲ ▼, el mismo triángulo del gráfico. La tabla de escritorio no
  se pinta en móvil.
- Barra inferior de cuatro pestañas (las secciones que existen), iconos llenos
  al estilo de iOS.
- La tira de índices se aparta al bajar por la página y vuelve al subir.
- Con todas las carteras, la píldora de la cabecera solo enseña los logos.

- Distribution es otra pieza en móvil: burbujas (`movil/BurbujasMovil.tsx`),
  elegidas por el autor entre varias maquetas. Una por posición y el efectivo, con
  el logo entero, un anillo de color de composición (violeta, azul, turquesa,
  oro, nunca verde ni rojo) y una cinta de cristal abajo con el peso. El área es
  el peso (`repartoCartera`, la misma cuenta que la vista Position de escritorio)
  y el sitio de reposo sale de `colocarBurbujas` (`lib/burbujas.ts`, pura y con
  pruebas): las grandes arriba a la izquierda, las pequeñas abajo a la derecha.
  Se cogen manteniendo el dedo un momento, empujan a las demás y al soltarlas
  vuelven solas; un toque abre la ficha y un deslizamiento mueve la página. En
  móvil no hay panel de noticias. (Las vistas por grupos llegaron el 25/12/2026: ver
  "Distribution en cinco vistas".)
- Activity en móvil: icono redondo por tipo (colores de composición), nombre,
  tipo y fecha, importe; filtros en una fila que se desliza.
- "Today" (o el rango, o la fecha del punto) va del color del cambio, como la
  cifra y la línea.

**Performance en Aurora** (referencia del autor `Performance 61`):

- Arriba, un bento en vez de la franja de KPIs: beneficio total grande con su
  evolución en miniatura (la serie de P&L de `seriesVivas`), no realizado y
  dividendos. Mismas cifras que `KpiStrip` (`cifras` y el resumen del sync).
- La tarjeta del rendimiento (`movil/RendimientoMovil.tsx`) pinta la tabla de
  `compararConIndice` que calcula `PerformanceHero`. Desde el 11/12/2026 tiene el
  mismo estilo que la del valor en Home (pedido del autor) y conserva su
  distribución cara a cara: arriba "Time-weighted return" y el interruptor (sin
  título propio, que ya lo dice la cabecera de la página), "You" en cifra grande
  y neutra a la izquierda y el índice en ámbar a la derecha, y debajo la
  diferencia en verde o rojo con el periodo;
  y el gráfico de línea fina de borde a
  borde (verde o rojo según el rango), con el índice en ámbar continuo dentro de
  la misma escala, la punteada en el 0%, la fecha sobre el cursor y el toque
  háptico al empezar a recorrerlo. El índice es un interruptor con punto de
  estado. Al apagarlo desaparece todo lo del índice y el botón pasa a
  "Benchmark", que abre una hoja con los índices para elegir.
- Ámbar `#F2B84B` para el índice, los dividendos y los avisos en móvil.
- Cristal al 7 % con borde al 14 %. Rangos y filtros con esquinas de 10 a 12px,
  no píldoras: solo los avatares son círculos. Título de sección a 34px/800.
- El resto de secciones (calendario, atribución, Income, Planning) toman el
  mismo lenguaje solo con CSS: títulos a 18px/700 con la barra de acento,
  cifras en Inter 800, cajas interiores de cristal, interruptores y filtros
  activos en el degradado del acento. En móvil la lista de contribuciones no
  tiene scroll propio.
- En móvil, Performance no enseña CAGR, Sharpe, drawdown ni volatilidad (el autor no
  los quiere ahí). En escritorio siguen.
- Returns en móvil (referencia del autor `Returns calendar 74`): en vez del mapa
  de calor, un interruptor % Return / € Profit, una tarjeta con el acumulado y
  el mes medio, mejor y peor, un selector de año y los doce meses como barras que
  salen del cero; tocar un mes lo abre con su rentabilidad, su beneficio y lo
  acumulado en el año. Mismos meses que el calendario de escritorio
  (`monthlyReturns`); los resúmenes, de `lib/meses.ts` (pura y con pruebas: en %
  se encadena, en € se suma). Va como sección dentro de Performance, no como
  pantalla propia.
- Attribution en móvil (referencia `Attribution podio 107`): total, selector de
  parte (Unrealized, Realized, Dividends, Fees) y un podio de oro, plata y bronce
  con las tres posiciones que más pesan en esa parte; el resto en una lista. Las
  partes y las filas son las de escritorio (`ReturnAttribution`, en vivo con
  `filasVivas`) y el orden, el mismo: por importe sin mirar el signo. Las
  comisiones llegan como un solo total, sin reparto por posición: en Fees se
  enseña el total y se dice, sin podio.
- 04/12/2026, dos ajustes sobre Aurora pedidos por el autor (el resto del estilo
  no se toca): la línea del gráfico pierde el resplandor (el desenfoque de
  `ScrubChart aurora`, también en Performance), y la cifra grande de Home en modo
  P&L es neutra (`--text`), sin "+" y solo con "−" si es negativa. El verde y el
  rojo siguen en el cambio de debajo, que es rendimiento.
- 04/12/2026, el gráfico de Home al estilo Robinhood (referencia: el prototipo 113
  del lienzo de diseño). Solo la tarjeta del valor (`ValorMovil`: cifra, cambio,
  gráfico y rangos); de las acciones rápidas hacia abajo no cambia nada. Es una
  desviación de presentación, limitada a menos de 768px y a esta tarjeta:
  - Tipografía: Hanken Grotesk (`--font-hanken`). La de Robinhood, Capsule Sans, es
    propietaria y no se puede incrustar; esta es la libre más cercana que probó
    el autor. La cifra grande pasa de 800 a 500. Ese mismo día se extiende a toda la
    vista móvil (ver "La fuente").
  - Color: dentro de la tarjeta `--pos` es `#5AC53A` (el verde de Robinhood). Las
    pérdidas siguen en el rojo de Alpha y el resto de la app no cambia.
  - Línea fina y limpia, sin relleno ni degradado, de borde a borde. La punteada
    del cierre anterior solo en 1D. La línea conserva el color de todo el rango
    mientras se recorre; el cambio de debajo sí sigue el signo del punto tocado. La
    cifra grande es blanca siempre.
  - Al recorrer la curva sale una línea vertical con su hora o fecha encima
    (`etiquetaCursor`, `lib/cursor.ts`): 1D la hora, 1W hora y día, el resto el día
    con el año. En 1W el día tocado se queda a todo color y el resto al 50%, y se
    vibra al pasar de un día a otro (`lib/haptico.ts`; es un detalle que puede no
    sonar).
  - Háptica en iPhone (11/12/2026): desde iOS 26.5 pulsar un interruptor por código
    ya no suena. Encima del gráfico va un `<input switch>` invisible que recibe el
    dedo y, en cada cambio de sesión o de día, se desliza para que el dedo cruce su
    mitad, que es el único toque que WebKit da sin un gesto nuevo. También suena al
    empezar a recorrer el gráfico, en todos los rangos: un toque rápido al levantar
    el dedo y un arrastre con el primer movimiento pasados 250 ms (antes el iPhone
    no deja). Android usa `navigator.vibrate`.
  - Escala siempre lineal, el mismo alto de 214px (el autor no quiere que crezca) y poco margen
    (11/12/2026). Antes Max iba en logarítmica; el autor la vio plana y quiere que
    se note la volatilidad, también a años vista.
  - Se quita la leyenda de debajo (Invested / Profit at start / Previous close) y
    la línea de capital aportado. Fuera quedan también los hover con el texto
    largo en la cabecera: la fecha del punto ya la dice la etiqueta del cursor.
  - **En móvil, el 1D dibuja la jornada ampliada** (04/12/2026), como Robinhood:
    el after-hours de la sesión anterior, el pre-market, la sesión regular y el
    after-hours de hoy. Al tocar una sesión se ilumina y las demás se atenúan; la
    línea de debajo cambia a sol (Pre-market) o luna (After-hours) en un hueco de
    altura fija, para que el gráfico no se mueva (10/12/2026), y vibra al
    cruzar de una a otra. El dato es el mismo de siempre: `buildCurve` con
    `conExtendido` (la misma cuenta, unidades x precio) usa las velas de 5 minutos
    de fuera de la sesión regular que trae `/api/intraday` (`bars.ext`, y
    `bars.periodo` con las ventanas de Yahoo) y su último punto es el total del KPI
    TAL CUAL, sin sumarle el movimiento extendido aparte (`extendidoEnCurva`). La
    sesión de cada punto sale de las ventanas de la posición de más peso
    (`periodoReferencia`, `sesionesCurva`). **El escritorio no cambia**: sigue con
    `sinExtendido: true`, la curva solo regular y el movimiento extendido como
    cifra. Límites: el after-hours anterior se deduce de la ventana de hoy menos
    un día (tres en lunes), así que un festivo o un cambio de hora puede dejarlo
    sin pintar; y en el 1W la curva sigue sin lo extendido de los días pasados.

## La barra inferior: cápsula flotante estilo Robinhood (04/12/2026)

El autor grabó la barra de Robinhood y eligió la variante 116 de los prototipos (la
más fiel). Es una desviación de presentación, solo por debajo de 768px; el
escritorio sigue con su menú a la izquierda.

- **Forma:** cápsula flotante de 56px con 19px de margen a cada lado, a
  `max(12px, safe-area - 12px)` del borde, gris `#1a1a1a` con borde de 1px
  (`--dock-*` en el primer bloque de `movil.css`). Sustituye a la franja a todo el
  ancho con texto bajo cada icono.
- **Iconos sólidos y sin texto** (casa, barras, cartera, calendario). El nombre va en
  `aria-label` y la sección activa en `aria-current="page"`. Cada botón mide 48px
  de alto y un cuarto del ancho: el área táctil de 44px se cumple de sobra.
- **Activa:** una pastilla `#333` de 1/n del ancho que se DESLIZA con `--ease-snap`
  (420ms). Es el único sitio donde se permite el rebote. Con
  `prefers-reduced-motion` salta sin transición; no hay animación en JS.
- Al pulsar, el icono se encoge a 0,9.
- El contenido sube su relleno inferior a 112px (más el área segura) para que la
  cápsula no tape la última fila.
- **No se añadió** la píldora blanca de acción que Robinhood pone encima: el "Add
  transaction" ya vive en la fila de acciones rápidas de Home.

## Verde azulado con brillo (10/12/2026)

El autor eligió esta variante en el lienzo de diseño. Sustituye al cielo Aurora
(índigo con resplandores) en toda la vista móvil; el escritorio no cambia.

- **Fondo:** degradado vertical en px de página, de cian `#4cd5e7` arriba a casi
  negro `#020d11` a los 1500px (`--cielo`), muestreado de sus capturas.
- **Tarjetas:** relleno oscuro `--caja` (el gráfico se lee sobre oscuro aunque
  arriba el fondo sea claro), radio 24px y un reflejo suave arriba. La variante
  elegida llevaba filo cian y halo; el autor los quitó antes de publicar. Sin
  borde: abajo las separa del fondo un tinte plano.
- **Brillo:** acento y botones con la mitad superior más clara
  (`--degradado-accent`, `--vidrio-boton`), y el mismo brillo en logos y burbujas.
- **Barra inferior:** la cápsula Robinhood pasa a cristal verde azulado.
- Texto suelto sobre la parte clara: blanco con sombra (`.m-sobre-cielo`).
- Verde, rojo, ámbar y los metales del podio no cambian.

## Negro (17/12/2026)

El autor eligió la variante "186 · Negro" del lienzo de diseño. Sustituye los
colores del verde azulado; la forma, el brillo y las medidas se quedan.

- **Fondo:** gris `#30343d` arriba que cae a negro puro (mismas paradas en px).
- **Tarjetas:** gris casi negro. Sin borde.
- **Acento:** blanco. Botón principal, rango y pestaña activos, con texto negro
  y sin sombra de texto.
- Los colores se muestrearon de la imagen del lienzo, que no llevaba CSS.
- Verde, rojo, ámbar, la rampa de las burbujas y el escritorio no cambian.

## Performance: cifras ligadas al periodo (17/12/2026, retirado el mismo día)

Hubo unas cifras de beneficio bajo la tarjeta del rendimiento (variante "Profit
ancho": Profit del periodo, Unrealized y Dividends). El autor las quitó el mismo
día por la tarjeta plegable de los meses (siguiente sección). Se borraron el
componente, su CSS, `beneficioDelPeriodo()` y la prop `debajo` de
`PerformanceHero`. En móvil esas tres cifras ya no salen; en escritorio siguen
en el KpiStrip.

## Performance: "Monthly returns" plegable (17/12/2026)

Pegada bajo la tarjeta del rendimiento, solo en móvil (`RetornosMovil`).

- **Plegada:** "Monthly returns" (17px, 600), debajo "2026 · +1,53%" (el total del
  año elegido, `totalDelAño()` = `acumuladoAnual(..., 12, modo)`; en el año en
  curso es el TWR de YTD de arriba, comprobado al céntimo) y doce barritas de
  84x34px, altura por |valor| / mayor del año y color por signo; un mes sin dato
  es un punto tenue. Todo el bloque es un botón con `aria-expanded`.
- **Desplegada:** selector de año (solo años con datos; oculto si hay uno) e
  interruptor % | €, cuadrícula 4x3 con el fondo teñido por magnitud y signo
  (los meses sin dato, neutros con "·" y deshabilitados), detalle del mes tocado
  ("<Mes> return", "Profit", "Year to date") y Avg / Best / Worst del año con
  3 meses o más.
- **Desviaciones de presentación** (solo <768px): la cifra de la casilla va sin
  "+" (el color y el fondo ya dicen el signo; el detalle y la etiqueta accesible
  lo llevan); la casilla pinta su fondo con `--pos`/`--neg`, que siguen siendo
  rendimiento. Entra con `--ease-enter`, el chevron gira con `--ease-work`, y sin
  movimiento con `prefers-reduced-motion`.
- Las cuentas son las de `lib/meses.ts` (con pruebas): el frontend no calcula
  rentabilidades nuevas, agrega los meses que ya da `monthlyReturns`.
- **Animación de despliegue en cascada (17/12/2026, a petición del autor).** El
  cuerpo ya no se monta y desmonta: está siempre en el DOM y se pliega de verdad
  (`grid-template-rows` de 0fr a 1fr, 420ms con `--ease-work`), `inert` y oculto
  mientras está cerrado. Ya abierto entra en cascada con `--ease-enter`, igual que
  las tiles de KPI y las celdas de rejilla del sistema: primero los controles, las
  casillas en diagonal (fila + columna, 70ms + 45ms por escalón, 380ms cada una; la
  última arranca a 295ms, bajo el techo de 900ms) y al final el pie. Al cambiar de
  año las casillas se remontan y repiten la cascada. Al plegar, las barritas vuelven
  a crecer desde su línea central, de izquierda a derecha, pero no en el primer
  pintado (ahí ya son las definitivas). Al abrir, la tarjeta se desplaza para quedar
  entera sobre la barra inferior (`scroll-margin-bottom: 128px`, tras el pliegue).
  Sin movimiento con `prefers-reduced-motion`, también en el scroll.

## Home: dos posiciones enteras sobre la barra (17/12/2026)

En el iPhone del autor (430x932) la barra inferior cortaba la segunda posición.
Ahora el gráfico de Home (`.m-valor .m-grafico`) mide lo que sobra de la
pantalla, entre 150 y 214px (`--sobre-filas`, medido): en ese iPhone sale de
161px, las dos primeras posiciones quedan enteras y la barra empieza en la línea
que separa la segunda de la tercera. Los botones de acción conservan sus 66px: el hueco lo cede solo el gráfico (17/12, el autor).

Lo que pasa por los lados y por debajo de la barra se funde con el fondo
(`main::after`). Sin la tira de índices las filas suben 28px y asoma más; en
pantallas más bajas manda el mínimo de 150px. Performance no cambia.

## Performance: la línea del índice sin barrido (17/12/2026)

La línea del índice en Performance (móvil) entra sin la animación de recorte
(`chart-reveal`, un `clip-path` sobre un `<g>` del SVG): en el iPhone del autor
no aparecía al elegir Nasdaq o Dow Jones, aunque en Chromium sí. En escritorio
sigue entrando con su barrido. El autor confirmó en su iPhone que con eso vuelve a verse.

## Performance: Attribution plegable y ordenada con signo (17/12/2026)

Variante "C" del lienzo del autor: bajo "Monthly returns", otra tarjeta plegable con
la misma cabecera ("Attribution", debajo "All time · +2.904 EUR" con el beneficio
total del KPI, las caras de las tres primeras y el chevron). Desplegada, el podio
y la lista de siempre, con el mismo pliegue (`m-ret-envoltorio`, `inert` cerrada).
Sin el título de sección ni la cifra grande de "Total return", que ya dice la
cabecera, y sin el % "on invested".

**El orden es por importe CON signo**, de la que más suma a la que más resta.
Antes era por |importe|: una pérdida de -290 EUR (ServiceNow) salía segunda del
podio, por encima de ganancias de +557 y +296. Es una regla de datos: el podio
son los que MÁS aportan. El escritorio sigue ordenando por magnitud.

## Monthly returns con el verde del gráfico, y la página sin scroll de sobra (17/12/2026)

- **Colores de los meses.** El autor los veía apagados (verde y rojo mezclados con
  el fondo, un 44% como mucho). Ahora el mes más grande del año lleva el color
  ENTERO: el verde de la línea del gráfico (`--pos-grafico`, #5ac53a, el mismo
  que pinta `.m-rh`) o el rojo de las posiciones en pérdidas (`--neg`). Los demás
  llevan ese color aclarado hacia el blanco según su tamaño (del 100% al 40%), con
  la cifra en oscuro. Toda la tarjeta de los meses usa ese verde (`.m-ret-meses`).
  El mes tocado lleva un aro blanco y negro por dentro: se ve sobre cualquier tono.
- **Scroll de sobra.** Con todo plegado, Performance cabe entera y aun así se
  desplazaba 93px: el contenedor medía `min-h-dvh` (la pantalla entera) y el body
  le sumaba el notch y el indicador de inicio. Ahora mide la pantalla menos esas
  dos zonas, y el hueco bajo `main` es el justo para que lo último quede 14px por
  encima de la barra inferior (antes 112px + indicador, que el body ya reservaba).
  Medido a 430x932: plegada, la página mide 932 (sin scroll); en Home la barra
  sigue empezando en la línea entre la segunda y la tercera posición.

## Attribution sube hasta arriba al desplegarse (17/12/2026)

Como "Monthly returns", que al abrirse se asegura de quedar entera sobre la barra,
Attribution al abrirse lleva la pantalla hasta su cabecera (`scrollIntoView` con
`block: "start"`, bajo el notch y la tira: `scroll-margin-top`): se ve solo
Attribution, con el podio entero. Espera a que el pliegue abra (440ms) y sin
animación con `prefers-reduced-motion`. Medido a 430x932: la tarjeta queda a 99px.

## Income: pila de pagadores y línea vertical del próximo pago (19/12/2026)

Por debajo de 768px la pestaña Income deja de ser la de escritorio (fila de
KPIs, barras mensuales, ranking de yield on cost, próximos pagos) y pasa a
`PagadoresMovil`: una cifra héroe ("Dividends per year") y una pila de tarjetas
solapadas, una por pagador, de mayor a menor ingreso anual. Al tocar una se
abre su detalle: cuenta atrás en días hasta el próximo pago y una línea vertical
con lo cobrado (ámbar) y lo previsto. Escritorio no cambia (`max-md:hidden` /
`md:hidden`; el componente de móvil no monta nada en escritorio).

Reglas de presentación que se desvían de escritorio, solo en móvil:

- Tarjetas teñidas con la rampa violeta-azul-turquesa de la composición, por
  posición en el ranking. Nunca verde/rojo (eso es rendimiento). El ámbar
  (`--alpha`) es el color de los dividendos.
- Las fechas son fechas ex-dividendo y los importes futuros son estimaciones:
  de ahí el "~" delante de lo previsto, el "+" delante de lo cobrado y la nota
  al pie del detalle.
- "a month" del héroe es el proyectado anual entre 12. No es el "Monthly avg" de escritorio (ese es trailing 12 meses); es
  una división, no un cálculo financiero nuevo. La lógica pura vive en `src/lib/pagadores.ts`
  con pruebas, y lee `dividends`, `transactions` y `summary` tal cual.
- Al abrir un detalle la página sube arriba; "Done" devuelve al scroll previo.
  Con `prefers-reduced-motion` no hay scroll suave ni animaciones.
- El gráfico mensual, el ranking de yield on cost y la lista de próximos pagos
  no se muestran en móvil. Si se echan en falta, el gráfico mensual puede volver
  como bloque plegable.

## Burbuja de Cash con billetes (19/12/2026)

La burbuja de Cash de Distribution (móvil) ya no es un círculo gris con la
palabra "Cash": lleva un dibujo de billetes verdes a pleno
(`public/logos/efectivo.jpg`, 600x600), igual que las demás burbujas llevan su
logo. El anillo sigue gris (`GRIS_CAJA`): el verde del dibujo es ilustración, no
rendimiento, y la composición no usa `--pos`/`--neg`. En las burbujas grandes la
cinta vuelve a decir "Cash" encima del peso, porque ahora hay imagen. Los
billetes son genéricos, no la copia de uno real.

## Dividends como tercera pastilla de Performance (19/12/2026)

En móvil ya no hay pestaña Income: la barra inferior queda en tres (Home,
Performance, Planning) y los dividendos son una tercera pastilla plegable de
Performance, después de Monthly returns y Attribution (mismo patrón
`.m-ret`). Con un solo pagador de peso, una pantalla entera para esto era mucho
hueco. En escritorio no cambia nada: Income sigue siendo su página.

- La pastilla cerrada dice el proyectado anual y la próxima fecha, con hasta tres
  caras de pagadores. Abierta lleva el héroe, la pila de pagadores y el detalle
  de la línea vertical (`PagadoresMovil`, sin cambios de lógica).
- Al abrirla, y al abrir o cerrar un detalle, la pastilla sube arriba de la
  pantalla. Plegarla vuelve a la lista de pagadores.
- Dividends solo existe en la vista de todas las cuentas: en una cartera
  concreta la pastilla sale desactivada con "Not split by account yet".
- El título de la pestaña sigue siendo "Performance". Llamarla "Analytics" es
  cambiar una palabra si más adelante entra algo más que rendimiento.
- Si en móvil se llega con `section=income` (o se ensancha y se estrecha la
  ventana), cae a Performance. Dentro de la pastilla las tarjetas se ensanchan
  12px por lado para que el nombre no se corte.

## Primera pantalla sin cortes (19/12/2026)

Al entrar, la barra inferior cortaba a mitad la tercera posición de Home y la
pastilla de Dividends en Performance. Medido sobre una captura real de un iPhone
de 430x932 con las bolsas cerradas (sin tira de índices):

- **Home.** El gráfico ocupa lo que queda entre la cabecera y la barra y se
  redondea a múltiplos del paso de una fila (66px: 65px de alto fijo más su línea)
  con `mod()`, de modo que la barra cae siempre en la línea entre dos posiciones y
  nunca parte una. En 430x932 salen tres enteras (gráfico de 131px); en pantallas
  más bajas, dos. El gráfico mide entre 110 y 176px. La tira de índices
  (`--tira-h`) lo empuja: cede lo mismo que ocupa. `--sobre-filas` pasa de 690
  (que incluía la tira) a 651 más `--tira-h`. Las filas pasan de `min-height: 62px`
  a `height: 65px` para que el paso sea el mismo en todos los móviles.
- **Performance.** El gráfico pasa de 214px fijos a un `clamp(112px, ..., 214px)`
  que deja las tres pastillas enteras encima de la barra con unos 15px de aire en
  430x932. En pantallas bajas llega al mínimo y la última pastilla puede asomar
  bajo la barra, como cualquier contenido que sigue.
- Si cambia la altura de la cabecera o de una fila hay que recalibrar las
  constantes (`--sobre-filas`, `--sobre-pastillas`) con una captura real.


## Posiciones de Home al estilo DEGIRO (21/12/2026)

Cada fila de Positions copia la cartera de DEGIRO: a la izquierda el nombre y
"ticker | precio × títulos" (precio en la moneda del instrumento, `precioEn`; sin
ticker cuando es un ISIN); a la derecha el valor en euros y debajo lo ganado o
perdido hoy en euros y en %, como "+€37.22 (+1.43%)", en `--pos`/`--neg` (es
rendimiento). Sin flecha ni píldora de cantidad. Las cifras son las de
`posicionesAMostrar()` (`day_eur`, `day_pct`, `price`), nada se calcula aquí. Con
las bolsas cerradas y sin cotización en vivo no hay cambio del día y la línea no
sale. No se muestra el mercado (NDQ, NSY) porque no lo tenemos como dato.

## 21/12/2026: orden de Positions y 1D con horario extendido (solo móvil)

**Positions en Home va de mejor a peor en el día, con al final los fondos sin precio en vivo (+0,00%); un ETF que cotiza, como GDX.MI, se ordena como una acción.** Los fondos
no cotizan en tiempo real y casi siempre dicen +0,00%, así que no informan; el resto se
ordena por el `day_pct` que ya trae cada fila (no se calcula nada nuevo) y los fondos
(`kind === 'fund'` o ISIN) van detrás, por valor entre ellos. Antes era por valor.

**El 1D del móvil pliega los huecos sin operar.** Con `conExtendido` la rejilla de
`buildCurve` era continua de 5 en 5 minutos, así que el hueco entre el after-hours del
viernes y el pre-market del lunes (unas 60 horas) salía como una raya plana de más del
80% del ancho, con la subida de hoy aplastada a la derecha. Ahora solo hay punto en los
instantes en los que alguna posición tiene vela (más el punto de ahora): el eje X es
"tiempo de mercado". También pliega la noche de entre semana. El último punto sigue
siendo el KPI al céntimo, y `sesionesCurva` y el scrub no cambian (X ya iba por índice).
Escritorio no cambia: sigue dibujando solo la sesión regular.

**Mercado 23/5 (Nasdaq, NYSE Arca, Cboe EDGX, MEMX y 24X desde el 6/12/2026: de domingo
21:00 ET a viernes 20:00 ET, con parón de 20:00 a 21:00 ET entre semana).** El gráfico de
Yahoo con `includePrePost=true` se documenta solo hasta 04:00 a 20:00 ET; si devuelve velas
de la sesión nocturna no se ha podido comprobar desde aquí (sin acceso a Yahoo). El código
no depende de ello: si llegan, entran como cualquier otra vela; si no, la noche se pliega.
Pendiente de mirar con datos reales: el precio nocturno de la cotización de Yahoo
(`overnightMarketPrice`), que sería un añadido aparte, como pre/post.

**La línea de 1D se dibuja una vez.** Con la bolsa abierta y la curva de hoy sin llegar,
el móvil pintaba las velas guardadas del sync (otra forma) y se redibujaba al llegar las
de Yahoo ("al entrar me muestra otra línea y luego termina en esa"). Ahora, en 1D y solo
en móvil, el hueco del gráfico espera a la curva definitiva (tope de 6 s, después se
enseña lo que haya, como antes). Es presentación: ninguna cifra cambia.

## 22/12/2026: pantalla de arranque con el logo (solo móvil)

Al abrir la app, la α se dibuja en blanco sobre negro, se rellena, sube el nombre y se
funde con la cartera ya cargada (`Arranque.tsx`, `lib/arranque.ts`, `.m-arranque`). En
blanco y no en ámbar: es una app en blanco y negro (decisión del autor).

- **Dura al menos 1,15 s** desde el primer pintado, aunque los datos lleguen antes. La
  primera versión se iba con los datos y con buena conexión no llegaba a verse.
- **Espera también a que la cartera esté lista** (`listo` en Dashboard, con su tope de
  siempre). Las cifras y la línea arrancan cuando el logo empieza a irse, no tapadas.
- **La entrada es CSS puro** y empieza sin esperar al JavaScript. Si este fallara, el logo
  se quita solo a los 9 s.
- **Solo al abrir.** Cambiar de cartera o volver de una ficha, no (`sec-fetch-dest` en
  `page.tsx`). Con movimiento reducido sale quieto. El escritorio no lo enseña.
- **Sin imágenes de arranque de iOS** (se probaron y se quitaron): son fijas, así que el
  logo saldría entero para volver a dibujarse, y solo se actualizan reinstalando la app.

1. **La imagen de iOS** (`public/arranque/`, lista en `src/lib/arranque.ts`), desde que se
   toca el icono. iOS la lee al AÑADIR la app a la pantalla de inicio y exige el tamaño
   exacto de cada modelo: un iPhone con una pantalla nueva se añade a la lista.
2. **`Arranque.tsx`**, que el servidor manda al instante mientras trae la cartera. El
   Dashboard llega entero detrás (`Suspense` en `page.tsx`): se pinta una sola vez y ya
   definitivo, como siempre.

Solo al abrir. Cambiar de cartera o volver de una ficha espera con la pantalla anterior
puesta (se distingue por `sec-fetch-dest`). El escritorio no lo enseña. Si se cambia la
marca o sus medidas: `python tools/arranque.py`.

## Planning: la próxima parada (22/12/2026)

En móvil, la parte de arriba de Planning (`PlanMovil`) deja de ser la calculadora de
escritorio. Variante "La próxima parada", elegida por el autor: el titular es la siguiente
cifra redonda y su fecha, no la meta final. Debajo van los tramos hasta el objetivo, la
curva, las paradas con su fecha y los controles. Escritorio no cambia de diseño.

- **Lo vivido en continuo, lo previsto a trazos, el objetivo en ámbar.** Lo previsto usa
  tokens propios (`--plan`, `--plan-aro`, `--plan-lejos`), azules de composición: una
  proyección no es rendimiento y no va en verde ni en rojo.
- **No se calcula nada de la cartera.** El valor de partida es el del KPI
  (`cifras.totalEur`) y la serie, la de Home. La proyección vive en `src/lib/plan.ts` con
  pruebas, y `valorFuturo()` es la misma función en escritorio y en móvil.
- **La media mensual cuenta los meses sin aportación** (`aportacionMedia`), en las dos
  vistas. Antes dividía solo entre los meses con movimiento y salía inflada.
- Objetivo y aportación se recuerdan en este navegador, uno por cartera
  (`alpha-plan-<cuenta>`). Son supuestos, no datos.
- La rentabilidad es fija, 7% anual (`RENTABILIDAD` en `plan.ts`), y el texto la dice. Tuvo
  un control propio unas horas: el autor no entendía qué hacía ahí y se quitó.
- La curva cede altura (`--sobre-plan`) para que los controles queden enteros sobre la
  barra inferior. En pantallas bajas llega a su mínimo y se hace scroll. Si cambia lo que
  la rodea, recalibrar.
- La proyección no descuenta la inflación.

## Contributions (22/12/2026)

En móvil, `AportacionesMovil` sustituye a `Contributions` debajo del plan. Responde a una
sola pregunta, cuánto se metió cada mes, sin compararlo con el plan (se probó y sobraba).
Escritorio sigue con la suya.

- **La misma tarjeta plegable que Monthly returns** (`.m-ret`): plegada, total del año y
  doce barritas; desplegada, doce casillas en tres columnas. Tocar una abre sus días, con
  lo que entró y lo que salió, en el mismo hueco.
- **Azul entra, rojo sale, con tokens propios** (`--entra*`, `--sale*`). No son
  `--pos`/`--neg`: meter dinero no es ganarlo, y en verde se confundía con Monthly returns.
  El rojo de salida es una excepción pedida por el autor a "rojo solo para pérdidas".
- **Tres intensidades contra el mes más grande del año**, cada una con su tinta.
- **Solo agrupa y suma** los ingresos y retiradas que ya lista el escritorio
  (`src/lib/aportaciones.ts`, con pruebas): el mes es la suma de sus días.
- **El movimiento dice de dónde viene cada cosa.** Al abrir, la cascada diagonal de Monthly
  returns; el detalle crece desde la casilla tocada; al pasar de mes entra por el lado al
  que se va; al volver, la cascada sale de la casilla que se deja. La tarjeta anima su alto.
  Con movimiento reducido no se anima nada.

## Distribution en cinco vistas (25/12/2026)

Position, Type, Sector, Currency y Country, con las mismas burbujas. Elegido por el autor
entre maquetas animadas: el cambio de vista de "Gotas" con el toque de "Foco".

- **Cambiar de vista:** todo se funde en una gota y se separa en los grupos nuevos,
  estirando un cuello hasta que se rompe. Dice que son las mismas posiciones repartidas de
  otra forma.
- **Tocar un grupo** lo abre en grande con el nombre y el peso de cada posición; los demás
  quedan debajo como lunas y se puede saltar a ellas. Dentro, un toque en una burbuja abre
  su ficha; en el círculo, vuelve.
- **Sitios puros, movimiento aparte.** `lib/burbujas.ts` (con pruebas) dice dónde va cada
  cosa: el área es el peso, a la misma escala en todos los grupos. `motor-burbujas.ts` solo
  va de un sitio a otro. No se calcula nada de la cartera: se suman los pesos que ya hay.
- **El cristal es un `<canvas>`**, no SVG ni CSS: los cuellos cambian de forma en cada
  fotograma. La regla de "SVG a mano" es de los gráficos y sigue igual.
- **Los porcentajes de los grupos cuentan desde cero** al nacer el grupo, no con
  `useCountUp`: van con el mismo reloj que las gotas. Si llega un precio, se deslizan.
- **Muelles propios** (rigidez y freno en el motor), como los que ya tenía el arrastre. Las
  tres curvas siguen siendo las de CSS.
- **Flotan 14 s tras cada gesto y se paran**, y nunca fuera de pantalla: quietas no gastan
  batería. Con movimiento reducido todo salta a su sitio.
- **Divisa es en la que se compra**, no la exposición real, y el pie lo dice. El efectivo
  cuenta como euro, que es como lo da el resumen.
- **País:** `notebook/paises.py`. Cash es su propio grupo.
- Escritorio no cambia.

## Por qué se mueve hoy (27/12/2026)

En Home, en 1D, el cambio del día se toca y abre una hoja con lo que ha sumado y restado
cada posición. Elegida por el autor entre tres maquetas (lista con barras, escalera de ayer
a ahora y cuatro frases).

- **La divisa va en su propia fila.** La fila de una acción es solo su precio; al tocarla
  dice también lo que da con la divisa, que es lo que pone en Positions.
- **Las barras comparten el cero**, colocado donde piden la mayor subida y la mayor bajada.
- **En after-hours hay dos vistas**, Session y After-hours: la cifra de Home pasa a contar,
  de las americanas, solo lo de después del cierre, y la del aviso de las 22:15 es la de la sesión. El aviso abre la suya.
- **Solo en 1D.** En los demás rangos el cambio no se toca.
