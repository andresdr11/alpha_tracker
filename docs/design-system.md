# Sistema de diseño

Dos procedencias, y conviene no confundirlas:

- **Color, tipografía y formato de cifras son de Alpha Tracker.** Ya estaban
  resueltos y son el estándar. No se sustituyen por los de Orion.
- **El movimiento y la interacción vienen de Orion** (el dashboard anterior, hoy
  archivado fuera de este repositorio), que tenía un
  lenguaje completo. Se retiró el sitio, no el lenguaje.

Este fichero son las reglas.

**Estas reglas de presentación rigen en escritorio (768px o más, el `md` de
Tailwind).** Por debajo, la vista móvil levanta parte de ellas y tiene las
suyas: ver "Vista móvil (menos de 768px)" más abajo y
`decisions/0009-vista-movil-estilo-coinbase.md`. Lo que no es presentación
(formato de cifras, de dónde sale cada dato, accesibilidad, nada solo en hover)
vale en las dos vistas.

## La regla que manda aquí

**Un dashboard se opera, no se lee.** Todo lo de abajo existe para que un dato
que cambia se note, y para que lo que se puede pulsar parezca pulsable. Si una
animación no comunica un cambio de estado, sobra.

## Los seis patrones

Se aplican en todos los componentes. Son lo que hace que la interfaz parezca una
pieza y no una colección de widgets.

1. **Pulsar lo mismo dos veces lo suelta.** Nunca un botón de «quitar filtro»
   aparte.
2. **Atenuar, no ocultar** (0.10–0.30 de opacidad). Excepción deliberada: un
   dato que se vuelve *inválido* bajo el filtro sí se oculta del todo — la media
   anualizada con un solo mes seleccionado, por ejemplo.
3. **Toda relación es bidireccional.** Leyenda ↔ gráfico, tile ↔ segmento,
   fila ↔ columna.
4. **Los controles aparecen cuando sirven.** El botón de limpiar solo existe si
   hay filtro; el de expandir solo si hay filas de sobra; el cursor solo cambia
   sobre lo que tiene destino.
5. **Medir, luego animar.** Colocar sin transición y devolverla en el siguiente
   `requestAnimationFrame`. Posicionar con una clase, animar con otra.
6. **Cambiar el contenido con el elemento invisible.** Desvanecer → rellenar →
   reentrar. Nunca un fotograma con datos a medias.

## Movimiento

Tres curvas, cada una con significado. No añadir una cuarta sin motivo.

Están como tokens en `globals.css`. Usarlos, no escribir la curva a mano.

| Token | Curva | Para qué |
|---|---|---|
| `--ease-work` | `cubic-bezier(0.4, 0, 0.2, 1)` | Trabajo: anchos, blur, acordeones, barras |
| `--ease-enter` | `cubic-bezier(0.22, 1, 0.36, 1)` | Entradas: filas y tiles que aparecen |
| `--ease-snap` | `cubic-bezier(0.34, 1.4, 0.64, 1)` | Rebote: **solo** la píldora de las pestañas |

El rebote es una excepción de un solo elemento. Repetirlo lo convierte en un tic.

Desde Tailwind: `ease-[var(--ease-enter)]`. Duraciones también en tokens:
`--dur-flash` 320ms · `--dur-enter` 340ms · `--dur-pill` 240ms · `--dur-draw`
700ms · `--dur-count` 750ms.

**Clases ya disponibles**: `.dot-live` (latido de 2.4s), `.enter-up` (entrada de
fila/tile), `.flash-num` (cifra que cambia), `.flash-row` (fila actualizada tras
un sync), `.card` (contenedor con su respuesta al hover), `.chart-mark` (una
operacion sobre la linea: anillo del color de su tipo que entra al acabar el
barrido; la usa `ScrubChart` con `marcas`), `.esqueleto` (bloque de una pagina
que esta llegando, con un latido lento; ver `position/[ticker]/loading.tsx`).

**Una clase que no existe no avisa: simplemente no pinta.** Paso con
`border-border-strong` (el tema no exportaba ese color hasta que se añadio
`--color-border-strong`; el menu de cuenta y los campos enfocados se quedaban con
el borde normal), con `ease-work` (las curvas no estan en el tema: se escriben
`ease-[var(--ease-work)]`) y con `duration-[var(--dur-fast)]`, que si genera la
regla pero apunta a una variable que no existe y deja la transicion a 0s. Para un
hover, `duration-[120ms]`, como `.row-hoverable`. Ante la duda, compilar el CSS y
buscar el selector.

**Escalonados** — y sus dos topes, que no son opcionales:

```
filas de tabla   i < 8 ? i * 55ms : 0ms      // solo las 8 primeras
tiles de KPI     280 + i * 145ms             // más grandes, más lentas
celdas de rejilla Math.min(delay, 900)       // techo duro
```

Sin el corte a 8 filas y sin el `Math.min`, una tabla de 60 posiciones tarda
tres segundos en dibujarse.

**Duraciones**: destello 0.22–0.32s · entrada de fila 0.34s · píldora 0.24s ·
barrido de línea 0.70s · count-up 0.75s · barra que se llena 0.80s.

**Reiniciar una animación** exige forzar reflow, o el navegador agrupa los
cambios y no se reinicia:

```js
el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
```

**`prefers-reduced-motion`** apaga en tres niveles (entradas al estado final,
bucles infinitos parados, transiciones a 0.01ms) y **la bandera se pasa también
al JS**, no solo al CSS. Ya está el bloque CSS en `globals.css`.

## Color

**La paleta de `globals.css` es el estándar.** No se sustituye por la de Orion
ni por ninguna otra: el autor la prefiere y está bien calibrada.

| Token | Valor | Significado |
|---|---|---|
| `--pos` | `#2fd48a` | Rendimiento positivo. **Solo eso.** |
| `--neg` | `#f0616d` | Rendimiento negativo. **Solo eso.** |
| `--alpha` | `#e5b769` | Firma de marca: el logo, la insignia de alpha, dividendos |
| `--text` / `--text-muted` / `--text-dim` | `#e8eaf2` / `#8b92b8` / `#5a6180` | Tres niveles, no dos |
| `--bg` / `--surface` / `--surface-2` | `#0a0d16` / `#121725` / `#1a2032` | Tres planos |
| `--border` / `--border-strong` | blanco 7% / 12% | El fuerte es el estado hover |

Cada acento tiene su `-dim` al 14% para fondos de insignia. Nunca el color puro
como fondo.

**La regla que manda sobre el color:** verde y rojo significan rendimiento y
nada más; el oro es la firma. No usar `--pos` como acento decorativo ni
`--alpha` para marcar un dato positivo. Si hace falta un color nuevo para un
concepto nuevo, se añade un token con su significado — no se recicla uno.

Fondos por tipo de contenedor, ya establecidos: `.card` para tarjetas,
`bg-surface/60` para tiles de estadística, `bg-bg/30` para tiles dentro de una
tarjeta, `bg-bg/40` para controles e inputs.

Radios: `--radius` 16px en tarjetas, `--radius-sm` 10px en tiles, `rounded-lg`
en pistas de control, `rounded-md` en botones.

## Tipografía

**El estándar es el que ya está en el código.** Space Grotesk (`font-display`)
para títulos **y para todas las cifras**; DM Sans para el resto.

| Rol | Clases |
|---|---|
| Título de sección | `font-display text-lg font-600 text-text` |
| Cifra héroe | `font-display text-[clamp(1.9rem,4vw,2.6rem)] font-600 leading-none tnum` |
| Valor de tile | `font-display text-xl font-600 tnum` |
| Valor de estadística | `font-display text-lg font-600 tnum` |
| Etiqueta en caja alta | `text-[11px] font-600 uppercase tracking-[0.1em–0.13em] text-text-dim` |
| Subtítulo | `text-[11px] text-text-dim` |

Dos reglas que se deducen del código y hay que respetar:

- **`font-600` es el peso de trabajo.** 500 para texto secundario, 700 solo en
  el logotipo. No meter 800.
- **Cero tracking negativo en las cifras.** Space Grotesk ya viene ajustada; el
  único `letter-spacing` que se toca es el **positivo** de las etiquetas en caja
  alta. Esto es lo contrario de lo que hacía Orion, y aquí manda esto.

Tamaños de texto: la escala real es 10, 11, 12, 13, 14, 15, 17px y luego
`text-lg` / `text-xl` / `text-2xl`. Mantenerse en ella.

**Cifras tabulares: ya resuelto globalmente.** `body` lleva
`font-feature-settings: "tnum" 1`, que hereda a todo el árbol. La clase `.tnum`
existe para reforzarlo donde importa de verdad. No hace falta añadirla a cada
número.

## La firma de las secciones

Es el elemento de identidad propio de Alpha Tracker y aparece 7 veces. Se
mantiene y se usa en cualquier sección nueva:

```jsx
<span className="h-3 w-0.5 rounded-full" style={{ background: "var(--pos)" }} />
<h2 className="font-display text-lg font-600 text-text">Título</h2>
<span className="text-[11px] text-text-dim">Subtítulo en línea</span>
```

Una marca verde de 2×12px, el título en display, y el subtítulo o bien en línea
en gris, o bien debajo en caja alta con `pl-3` para alinear pasado el filo.

## Formato de cifras

Todo sale de `src/lib/calc.ts`. **No formatear a mano en un componente.**

| Función | Salida | Nota |
|---|---|---|
| `eur(n)` | `€148,302.65` | `Intl` en-IE, 2 decimales, opción `{decimals}` |
| `signedEur(n)` | `+€1,284.50` · `−€312.20` | signo delante del símbolo |
| `signedPct(n, d=2)` | `+12.40%` · `−6.64%` | signo explícito también en positivo |
| `signedPp(n)` | `+2.42 pp` | diferencia contra un índice, en puntos |
| `fmtDate(iso)` | `22 Aug 2026` | en-GB |

Tres cosas que ya están bien y no hay que tocar:

- El menos es **`−` (U+2212), no un guion**. Con cifras tabulares mide igual que
  el `+`, así que las columnas de positivos y negativos alinean.
- **El signo va delante del símbolo**: `−€312`, no `€−312`.
- **`—` (raya) es el marcador de ausencia**, no `0`, no `N/A`, no vacío. Todas
  las funciones lo devuelven ante `null`/`undefined`.

## Gráficos

`ScrubChart.tsx` dibuja SVG a mano. **No reintroducir Chart.js** para recuperar
estos efectos: ver `decisions/0005`. En SVG salen más baratos.

- **Aparición de la línea**: barrido de izquierda a derecha en 700ms con
  easeOutCubic (`stroke-dashoffset` o `clip-path`), no un fundido. Al añadir una
  serie de comparación, el barrido se acota a **esa serie sola** — la tuya se
  queda quieta.
- **Punto final**: dos anillos de sonar desfasados media fase, radio 5→19px,
  opacidad cayendo al cuadrado, ciclo de 1.4s. Se oculta al pasar el ratón y no
  aparece hasta terminar el barrido.
- **Relleno**: verde por encima de la línea base, rojo por debajo, **no
  simétricos** — el verde entra al 22% y el rojo al 10%. La pérdida no necesita
  gritar.
- **Crosshair**: línea vertical de **0.8px** al 14% de blanco (por debajo de un
  píxel, el navegador la suaviza), punto de r=5 con halo de r=9 y borde oscuro
  de 2.5px que lo separa de la línea.
- **Línea base** discontinua `[4, 8]` al 10%, con una pastilla flotante a la
  derecha con el valor de inicio del periodo.
- **Serie de comparación**: discontinua `[6, 3]`, 1.8px, ámbar. Más fina y
  punteada = secundaria. Sin leyenda que explicar.
- **Eje X**: el año solo se imprime cuando cambia.

## Chasis

- **Tarjeta**: fondo en degradado a 145° (3 puntos de opacidad entre esquinas,
  invisible como color pero la superficie deja de parecer muerta). Al hover
  responde **la tarjeta entera**: borde del 10% al 22% más tres sombras — anillo
  de 1px, caída de 32px, halo azul de 40px.
- **Barras de scroll**: 5px en la página, 4px en listas dentro de tarjetas,
  ninguna en listas cortas dentro de un gráfico.
- **Listas con scroll**: degradado en el borde inferior que **desaparece al
  llegar al final** (clase `at-bottom` con un listener de `scroll`). Te dice que
  hay más, y deja de decírtelo cuando ya no lo hay.
- **Tooltips**: siguen al cursor con +18/+14px y **se voltean** al otro lado
  cuando no caben. `pointer-events: none`, siempre.
- **Estados vacíos con texto accionable**, no en blanco: «sin resultados», «No
  results», o qué hacer para arreglarlo.

## Accesibilidad

Orion escribió la regla y no la cumplió: 2 `:focus-visible`, 0 `:active`, 0
`tabindex` en 9.447 líneas. Las piezas más interesantes eran `div` no
alcanzables con el tabulador.

**Aquí no.** Todo lo clicable es un `<button>` o lleva `tabindex` y `role`, con
`:focus-visible` visible. Los desplegables anuncian `aria-expanded`; las
pestañas, `aria-selected`. Y los atajos de teclado llevan siempre la guarda:

```js
const tag = document.activeElement?.tagName;
if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
```

Sin eso, escribir «Apple» en un buscador dispara el atajo de la `p`.

## Persistencia

Preferencias en `localStorage`; posición de navegación en `sessionStorage`.
Guardar la pestaña para siempre es molesto; olvidar el tema, también. Todos los
accesos en `try/catch`: en incógnito `localStorage` lanza excepción y tumbaría
el arranque.

## Dónde se valida

**El escritorio es la superficie de revisión.** El autor valida cada tanda en el
navegador, no en el móvil. Por eso el hover es terreno legítimo y merece
inversión.

Pero la app se usa **instalada como PWA en el iPhone**, y el hover ahí no
existe. La regla para no pintarse en una esquina:

> Ninguna información puede existir **solo** en un estado de hover.

El hover puede revelar antes, resaltar, o dar contexto. No puede ser la única
vía de acceso a un dato. Si un efecto de hover lleva información — el valor de
un punto del gráfico, el desglose de un segmento — tiene que haber un camino
táctil equivalente (un tap que fija, un valor visible por defecto).

En la práctica:

- `pointerdown`/`pointermove` cubren ratón y dedo a la vez. Preferirlos a
  `mouseenter`/`mouseleave` cuando el gesto transporta datos.
- El hover puramente decorativo (la sombra de `.card`, el filo de una fila) va
  dentro de `@media (hover: hover)` para que en táctil no se quede pegado.
- Un tap sobre algo que "solo hace hover" no debe dejar el elemento en estado
  activo permanente.

El repaso específico de iOS —áreas de toque, gestos, safe areas, comportamiento
instalado— es la tanda 6, y se hace al final con todo lo demás en su sitio.
En la vista móvil (menos de 768px) no espera: va dentro de cada tanda de esa
vista, ver "Vista móvil".

## Orden de trabajo

De más efecto por hora invertida a menos. La tanda 1 sola ya cambia la
sensación, y no tiene sentido atacar la 4 antes: el filtro cruzado de un
calendario sobre tipografía sin `tabular-nums` sigue pareciendo un prototipo.

1. ~~**Base**~~ — **hecha (2026-08-22).** Curvas y duraciones como tokens, las
   cuatro clases de movimiento, `.card` con gradiente y respuesta al hover
   aplicada en sus 15 sitios, barras de scroll, anillo de foco en oro, tracking
   negativo en las cifras del KPI strip, latido en los dos puntos «live».
   Las cifras tabulares y la paleta ya estaban resueltas de antes.
2. **Micro** — *en curso.* Hechos: píldora deslizante en los 4 selectores
   (`SegmentedTabs`), cascada de entrada y hover con filo en la tabla de
   posiciones, destello al cambiar de rango o de modo. Pendientes: destello de
   fila tras un sync, tooltip que sigue al cursor con volteo en los bordes.
3. **Gráfico** — barrido, crosshair, punto sonar, relleno dual, línea base.
4. **Sistemas** — donut con atenuación y drilldown, calendario con filtro
   cruzado, atribución bidireccional, count-up.
   **Descartado: modo privacidad** — el autor no lo quiere, no volver a proponerlo.
5. **Remate** — bordes de desvanecido en listas con scroll, estados vacíos con
   texto accionable, `focus-visible` repasado en todo lo clicable.
6. **Pase de iOS** — la app instalada en el móvil: equivalentes táctiles de lo
   que en escritorio es hover, áreas de toque, safe areas, y comprobar que nada
   se queda en estado activo pegado tras un tap.

## Vista móvil (menos de 768px)

Decidida por el autor el 03/12/2026: `decisions/0009-vista-movil-estilo-coinbase.md`.
Por debajo del `md` de Tailwind la app es una vista móvil inspirada en la app de
Coinbase para iOS: valor grande, gráfico de borde a borde con scrub táctil, chips
de rango, fila de acciones rápidas y listas limpias. La referencia de layout,
jerarquía y ritmo está en `docs/referencia-coinbase/` del repositorio privado
(son capturas de otra marca: no se incluyen en la copia pública).

- **Mismas rutas y mismos datos.** Nada de ruta `/m`: la vista se activa por
  ancho. El escritorio no cambia.
- **Alcance:** todo. El aspecto vigente es Órbita: `decisions/0013-orbita.md`.
- **Inspiración, no clon.** Estructura, jerarquía, gestos y ritmo visual. Ni el
  nombre, ni el logo, ni los iconos, ni las tipografías de Coinbase. La marca
  sigue siendo Alpha.
- **Alpha Tracker no opera.** Donde Coinbase pone Comprar, Vender o Convertir,
  aquí van acciones de seguimiento: Add transaction, Portfolios, vs Index y Sync.

### Reglas de este documento que se levantan en móvil

Solo por debajo de 768px. En escritorio siguen vigentes tal cual.

| Regla de escritorio | En la vista móvil |
|---|---|
| Paleta oscura de tres planos; token nuevo solo con significado | Órbita (0013): el planeta en WebGL detrás, cristal ahumado en las tarjetas, botón principal blanco, verde y rojo para rendimiento. Colores en el primer bloque de `src/app/movil.css`; cristal y piezas en `src/app/orbita.css`. Los valores de escritorio no se tocan |
| Space Grotesk y DM Sans; `font-600`; escala de 10 a 17px | Hanken Grotesk (ver 0009), otros pesos, cifra héroe a 48px o más |
| La firma de sección (marca verde de 2x12px) | No se usa |
| Los KPIs van centrados | La cifra grande, centrada sobre el cielo y sin caja |
| Chasis: `.card` con degradado y respuesta al hover | Tarjetas planas o sin tarjeta, otros radios y sombras, sin hover |
| Gráfico: relleno dual, anillos de sonar, pastilla de inicio | Línea limpia y gruesa. Se conserva la lógica (referencia, mismo número que el KPI), no el estilo |
| Listas con scroll interno y siete filas fijas | Sin scroll interno: la página hace scroll y las listas se ven completas |
| Medidas de Orion | Son geometría de escritorio y no aplican |
| El pase de iOS es la tanda 6 | Va dentro de cada tanda |
| Movimiento: solo lo que comunica un cambio de dato | Se permiten transiciones de navegación (hojas inferiores, cabecera que colapsa). Siguen las tres curvas; un muelle, si hace falta, es un token nuevo con su motivo |

### Lo que sigue valiendo en móvil

- Las cifras no se calculan en el frontend ni se duplican: `revalue()`,
  `posicionesAMostrar()`, `cifrasVivas()`, `seriesVivas()`, `filasVivas()`,
  `dayChange`, `compararConIndice()`. Un solo reloj y un solo payload; KPI y
  gráfico dicen el mismo número al céntimo.
- Formato de cifras: todo con `src/lib/calc.ts`, nunca más de dos decimales,
  nombres con `nombreCorto()`.
- `ScrubChart` sigue siendo SVG a mano: se adapta para táctil, no se reescribe.
- `useCountUp` con el valor definitivo, el pistoletazo (`arranque = listo &&
  montado`) y el primer pintado definitivo.
- `--pos` y `--neg` solo para rendimiento; la composición nunca en verde o rojo.
- Ninguna información solo en hover. Pointer events cuando el gesto lleva datos,
  hover decorativo dentro de `@media (hover: hover)`, áreas táctiles de 44px o
  más y nada que se quede activo tras un tap.
- Accesibilidad: lo clicable es `button` o lleva `role` y `tabindex`, con
  `focus-visible`; `aria-expanded` en desplegables y `aria-selected` en pestañas.
  `prefers-reduced-motion` apaga el movimiento también en JS.
- Las tres curvas de easing. Una clase que no existe no avisa: compilar y mirar.

### Cuando una regla choca con la vista móvil

- **De presentación** (color, tipografía, tamaños, espaciados, radios, sombras,
  estilo de gráfico, estructura de pantalla, orden de trabajo, filosofía de
  animación, geometría heredada de Orion, o cualquier otra regla de este
  documento que solo afecte a cómo se ve o se mueve algo): si seguirla empeora el
  móvil, no se sigue. La desviación se limita a menos de 768px y se anota en
  `decisions/0009` con la regla saltada y el motivo.
- **De datos, seguridad o sincronización** (de dónde sale una cifra y cómo se
  calcula, `calc.ts`, el motor, el reloj único de `revalue()`, la guarda de 6
  horas del sync, credenciales y RLS, claves por cartera, pruebas existentes):
  no se salta nunca. Se busca la solución dentro de la regla (leer el valor que
  ya existe en vez de recalcularlo); si no la hay, se pregunta al autor con el
  conflicto y dos o tres opciones.
- Ante la duda, una regla es de datos.

Tokens, patrones, la hoja inferior y el comportamiento táctil se documentan aquí
al terminar la construcción (tanda 6 de la rama `ios-coinbase`).

## Medidas de Orion, extraídas del HTML

Son geometría de escritorio: en la vista móvil no aplican (ver "Vista móvil").

Están aquí porque estimarlas a ojo ya ha costado tres regresiones. Todas
salen del `portfolio.html` archivado del dashboard anterior, con el
número de línea al lado. **Si vas a tocar un tamaño de esta zona, míralo aquí
primero.**

Lo que se copia de Orion es la **geometría**: alturas, paddings, anchos de
columna, cómo se reparte el espacio. Lo que **no** se copia es color ni
tipografía — eso es de Alpha Tracker y está más arriba en este documento. Las
filas marcadas «no» abajo son diferencias deliberadas, no pendientes.

### Los KPIs van centrados

Etiqueta, cifra y subtítulo, en las cinco franjas: Overview, Performance,
Income, Planning y las estadísticas del calendario. Es la disposición de Orion
(`.perf-kpi-tile { align-items: center; text-align: center }`) y ahora es
uniforme en toda la app, así que **si añades un KPI nuevo, va centrado**.

No se centra la prosa que vive dentro de una tarjeta — el bloque «Your plan»
de Planning es texto corrido y se lee alineado a la izquierda. Tampoco los
rótulos de sección («Top contributors», «Where your return came from»): son
encabezados, no KPIs, y se quedan en `--text-dim` a la izquierda.

Y **un KPI tiene un tamaño, no el que le venga bien a su tarjeta**:

```
filas          16px 28px 17px   +  gap-y 6px      → 74px de contenido
etiqueta       11px versales, tracking 0.13em, --text
cifra          24px si es la principal del panel, 20px el resto
                (font-display, font-600, leading-none, tnum)
subtítulo      12px / línea de 17px, --text-muted
```

La cifra de 24px es la mayor de la app — es la del `Portfolio Value`. Si un
panel se inventa una de 30px, esa tarjeta grita más fuerte que el valor total
de la cartera sin ser más importante. Pasó en Return Attribution.

«Franja» no quiere decir sólo la fila de arriba. En Return Attribution el
`Total return` y las cuatro partes —Unrealized, Realized, Dividends, Fees—
son KPIs con la misma pinta y llevan el mismo trato: etiqueta en `--text`,
versales de 11px con `tracking-[0.13em]`, y el conjunto centrado.

En la tabla de contribuyentes la columna de P&L también va centrada, cabecera
incluida. El coste es que las cifras dejan de alinear por el decimal; se acepta
porque todas son del mismo orden de magnitud y el rótulo pegado al borde
derecho se leía como un descuadre.

### La fila de Overview

```css
.overview-top {
  grid-template-columns: 1fr 360px;                    /* portfolio.html:336 */
  gap: 20px;
  height: clamp(340px, calc(100dvh - 185px), 455px);
}
```

Las dos cosas son deliberadas y son la razón de que el de Orion no se moviera
nunca. **La columna derecha va en píxeles**, no en `fr`: `1.5fr 1fr` implica
`minmax(auto, 1.5fr)`, y ese `auto` deja que el contenido empuje — al pasar de
Value a P&L cambia el ancho de la cifra y con ella la proporción de las dos
tarjetas. Y **la fila lleva altura explícita**; sin ella la decide la tarjeta
más alta, que es de dónde salían los estirones verticales.

Aquí son `minmax(0,1fr) 360px` y `455px` fijos a partir de `lg`. Y hay un
tercer detalle sin el cual nada de lo anterior sirve: **un item de grid tiene
`min-height: auto`** y se niega a encoger por debajo de su contenido, así que
las tarjetas desbordaban la fila de 455 hasta 619. Necesitan `min-h-0`, igual
que la columna necesita `minmax(0, …)`. Es la misma trampa en los dos ejes.

Dentro de la tarjeta del donut, la lista es la que tiene medida fija (178px,
seis filas) y el donut se queda con lo que sobre, escalando con
`preserveAspectRatio`. Al revés — donut fijo y lista flexible — la lista
acaba cortando filas cuando cambia la altura.

### Tarjeta del gráfico

| Cosa | Orion | Línea | ¿Se copia? |
|---|---|---|---|
| `.card-header` | `padding: 13px 20px`, borde inferior | 433 | geometría sí |
| `.card-header-title` | 12px/700, mayúsculas, `letter-spacing: .04em`, `--text-3` | 438 | **no** — el título de Alpha Tracker es 18px/600 en caja normal |
| `.chart-mode-tabs` | `padding: 3px`, `border-radius: 7px` | 540 | sí |
| `.chart-mode-tab` | 11px/700, mayúsculas, `padding: 6px 16px`, radio 4px | 562 | geometría sí, tipografía no |
| `.tab-pill-indicator` | `top/left: 3px`, `height: calc(100% - 6px)`, transición `0.24s cubic-bezier(0.34,1.4,0.64,1)` | 548 | sí — es `--ease-snap` |
| `.slicer-btn` (1W…Max) | 11px/600, `padding: 5px 11px`, radio 2px | 192 | geometría sí |
| `.slicer-btn.active` | fondo `#00A855`, texto blanco | 200 | **no** — color de Alpha Tracker |
| `.chart-value-row` | `align-items: flex-start`, `justify-content: space-between`, `padding: 16px 24px 0`, `gap: 12px` | 639 | sí |
| `.chart-value-right` | `padding-top: 8px`, `flex-shrink: 0` | 644 | sí — es lo que alinea las píldoras con la cifra |
| `.chart-big-num` | 36px/700, `line-height: 1`, `letter-spacing: -0.04em` | 645 | tamaño sí, **tracking no** — cero tracking negativo en cifras |
| `.chart-period-return` | `gap: 5px`, `margin-top: 7px` | 668 | sí |
| `.cpr-main` / `.cpr-pct` / `.cpr-label` | 15px/700 · 13px/600 · 11px/500 | 674-690 | tamaños sí |
| Pastilla de inicio | alto 17px, padding lateral 7px, radio 3px, fondo `rgba(255,255,255,.07)`, texto `rgba(255,255,255,.28)` 9.5px/600, a 2px del borde | 3946 | sí |
| Línea de referencia | plana en `data[0]`, el valor de apertura del periodo; discontinua `4 8`, 1px, de lado a lado | 3928, 3938 | sí |
| Relleno verde | de `ca.top` a la referencia: `.22` → `.05` al 70% → `0` | 4047 | sí |
| Relleno rojo | de la referencia a `ca.bottom`: `0` → `.10` al 35% → `.22` al 75% → `.38` | 4056 | sí |
| `.chart-canvas-wrap` | **`flex: 1; min-height: 280px`**, `padding: 6px 0 8px` | 693 | sí — el gráfico rellena, nunca altura fija |

Los dos degradados van en `userSpaceOnUse`, no en la caja del polígono. Con
la caja, el reparto de las paradas cambia con la forma de la línea y la luz
bajo el verde nunca cae en el mismo sitio dos veces. Ese es el detalle que
hace que se vea como el de Orion y no parecido.

**El relleno se parte en la apertura, no en el capital aportado.** Es lo que
hace Orion y da su imagen, pero tiene una consecuencia que hay que conocer:
el 29-01-2026 la cartera estaba 620 € por debajo de donde abrió el año
habiendo **ganado** 310 €, porque había salido una retirada. Un día así se
pinta rojo aunque el badge diga verde. La referencia honesta — la apertura
arrastrada por ingresos y retiradas — está detrás del botón «Invested»,
apagada por defecto.

La pastilla va **anclada a la derecha**. La separación entre la línea y su
referencia es exactamente el resultado del periodo, así que en el extremo
derecho siempre están así de lejos; en el izquierdo arrancan tocándose y la
etiqueta acaba debajo de la línea la primera vez que la cartera baja.

Dice siempre «start» y siempre el valor de apertura del rango que estés
mirando, en los dos modos. En P&L la apertura es el P&L de partida.

### La fila de Performance

| Cosa | Orion | Línea |
|---|---|---|
| `.perf-hero-wrap` | `grid-template-columns: 1fr 216px`, `gap: 12px`, `align-items: stretch` | 1459 |
| `.perf-chart-panel` | `padding: 22px 24px 16px` | 1466 |
| `.perf-canvas-wrap` | **`height: 280px`** — fija, no un clamp | 1652 |
| `.perf-kpi-sidebar` | `flex-direction: column`, `gap: 6px` | 1655 |
| `.perf-kpi-tile` | **`flex: 1 1 0`**, `padding: 16px 20px 16px 18px`, centrada, `border-left: 3px` de acento | 1656 |
| `.perf-kpi-label` | 9px/700, `letter-spacing: .10em`, versales, `margin-bottom: 7px` | 1681 |
| `.perf-kpi-val` | 30px/700, `line-height: 1`, `margin-bottom: 5px` | 1688 |
| `.perf-kpi-sub` | 11px, `line-height: 1.4` | 1693 |
| Cascada de tiles | `perf-tile-enter .72s cubic-bezier(.22,1,.36,1) both`, escalonada **145ms**, arranque **280ms** | 1676, 7894 |

`flex: 1 1 0` en las tiles es lo que hace que la columna cuadre con el
gráfico sin medir nada: las cuatro se reparten el alto a partes iguales sea
cual sea. Y el easing de la cascada ya estaba aquí como `--ease-enter`; salió
de ahí.

### La regla de los rangos

**Un rango aparece solo donde se puede calcular igual que en el resto.** Si la
misma etiqueta diera dos números distintos según la pestaña, no se ofrece en
una de las dos.

| | dónde | de qué serie |
|---|---|---|
| **1D** | solo Overview | intradía, velas de 5 minutos |
| **1W** | solo Overview | intradía, 5 sesiones |
| 1M · YTD · 1Y · 5Y · Max | en todas | diaria |

1W estuvo un rato en Performance y se quitó: allí salía de la serie diaria —
siete días naturales de cierres — y en Overview de la intradía — cinco
sesiones de velas. Mismo nombre, dos ventanas y dos granularidades. Y peor:
dos métricas, porque Performance mide TWR y Overview medía variación de valor.

Que Performance ofrezca menos rangos **no es una inconsistencia**: es una
diferencia de capacidad, y es honesta. No hay TWR intradía — se calcula sobre
flujos de caja diarios — así que ahí esos dos rangos no existen.

**Y la rentabilidad intradía descuenta los movimientos de dinero.** Se mide la
variación del P&L sobre el valor de partida, no la del valor: si entran 500 €
un miércoles, el valor sube y el P&L no, así que el porcentaje no se los
apunta. En 1D da igual — dentro del día no hay movimientos — pero 1W son cinco
sesiones y ahí sí caben. Es la misma corrección que ya llevaba la serie
diaria, y su ausencia era el mismo fallo que hizo perder la confianza en el
calendario de rentabilidades.

### Rangos y tooltip del gráfico

Las pestañas son `1W 1M YTD 1Y 5Y Max`. **No hay 1D, y no es un olvido:**
`daily_series` guarda un punto por día, así que «hoy» sería un único punto.
Un 5D como el de la búsqueda de Google tampoco: el suyo tiene granularidad de
media hora y el nuestro serían cinco puntos unidos por rectas.

Para tener 1D de verdad harían falta precios intradía — Yahoo los da a 1
minuto durante 7 días y a 5 minutos durante 60 — calculados en el notebook y
en una tabla nueva con marca de tiempo, no con fecha. Es trabajo real, no un
parámetro.

El tooltip es el de Orion (`#chart-tooltip`, portfolio.html:6714): tarjeta
flotante junto al punto, no una etiqueta pegada al eje. Se coloca a la
izquierda del cursor en la mitad derecha del gráfico y se limita verticalmente
entre el 18% y el 82%, o se sale por el borde cuando la línea toca el techo.

`formatStamp()` ya entiende `2026-08-27T15:30` y muestra la hora si la marca
la trae. El día que la serie sea intradía, el gráfico no se entera.

### Atribución de rentabilidad

| Cosa | Orion | Línea |
|---|---|---|
| `.atrd-prow` | retícula **`36px 1fr 120px 110px`**, `padding: 9px 14px 9px 8px` | 1077 |
| Avatar | el mismo `.pt-avatar` que la tabla de posiciones | 843, 5950 |
| Nombre | 13px/600 con elipsis, y el ticker debajo a 10px | 1093 |
| Entrada | `atrdRowIn .45s cubic-bezier(.22,1,.36,1) var(--row-delay) both` — **desde la izquierda** | 1053 |
| Hover | `inset 2px 0 0` del color de la fila + fondo azulado al 4% | 1085 |
| Barra | `transition: width .55s var(--ease-work) var(--bar-delay)` | 1096 |
| Lista | `max-height: 294px` con scroll y desvanecido de 80px al pie | 1063 |

El filo del hover va **en la propia fila**, no en su primer hijo como hace
`.row-hoverable`. En una retícula el primer hijo es el número de orden y el
filo quedaría pegado a él — que es exactamente el fallo que tuvo Income.

El avatar vive en `src/components/Avatar.tsx` y lo comparten las dos listas.
Orion usa el mismo `.pt-avatar` en las dos; dos copias del mismo componente
acaban divergiendo.

Una posición cerrada no está en `positions`, así que no tiene logo y sale con
iniciales. No es un fallo: es para lo que está el respaldo.

### Calendario de rentabilidades

| Cosa | Orion | Línea |
|---|---|---|
| Escala de color | **`min(0.65, |pct| / 5 * 0.65)`** — satura a ±5% | 6631 |
| `.mh-table` | `table-layout: fixed`, `border-spacing: 2px`, `min-width: 700px` | 1235 |
| `.mh-td` | `height: 50px`, radio 3px, 13px/600 tabular | 1285 |
| Hover | `.mh-td-inner { transform: scale(1.09) }` + `inset 0 0 0 2px` del signo | 1293 |
| Columna | pasar por la cabecera del mes: `filter: brightness(1.28)` en la columna | 1298 |
| Fila | `brightness(1.35)`; las demás a `opacity: 0.10` al filtrar por año | 1271 |
| Año en curso | etiqueta verde + `border-left: 2px` + lavado de `0.028` en sus celdas | 1310 |
| Mes en curso | cabecera verde con `border-bottom: 2px` + el mismo lavado | 1251 |
| Columna anual | 118px, `border-left: 3px`, cifra a 18px | 1319 |
| Entrada | `mhCellIn 0.38s cubic-bezier(.22,1,.36,1)`, escalonada y **topada a 900ms** | 6746 |
| Pie de escala | barra de 130px × 5px con topes, `border-top`, alineada a la derecha | 1338 |

**Lo que hace que el suyo se lea mejor no es estético: es que la escala está
fija.** Nosotros la escalábamos al máximo del dato, así que un mes excepcional
apagaba a todos los demás y el mismo verde significaba cosas distintas según el
año que miraras. Con la escala fija a ±5%, un color es siempre la misma
rentabilidad — y por eso el pie con la barra tiene sentido: sin escala fija no
se podría dibujar.

Y el color sale **siempre del porcentaje**, también en la vista de euros: el
número cambia de unidad, el mapa de calor no.

El tope de 900ms en la cascada no es decorativo. Con ocho años de historia y
una celda por mes son 96 celdas; sin tope, la tabla tardaría segundos en
aparecer entera.

### Leyenda del donut

| Cosa | Orion | Línea |
|---|---|---|
| Cuerpo de la tarjeta | `padding: 16px 20px 14px`, `gap: 10px`, `flex: 1`, `min-height: 0` | 2807 |
| Donut | `flex: 1`, **`min-height: 120px`, `max-height: 230px`** | 2808 |
| `.card-header` del donut | `padding: 13px 20px` | 433 |
| `.pie-legend` | `max-height: 150px`, `overflow-y: auto`, `gap: 1px` | 960 |
| `.pie-leg-item` | `gap: 7px`, `padding: 4px 6px` | 967 |
| `.pie-leg-name` | **`width: 100px; flex-shrink: 0`**, elipsis | 976 |
| `.pie-leg-bar-wrap` | `flex: 1; min-width: 0`, `height: 5px` | 982 |
| `.pie-leg-bar-fill` | color al 80% + `border-right: 2px solid` a todo color | 987 |
| `.pie-leg-pct` | `width: 44px`, alineado a la derecha | 989 |

El alto de la lista **no se elige a ojo**: sale de la aritmética de la fila.
Seis filas limpias, ninguna partida. La fila mide 23px y el hueco 2px, así que
son `6*23 + 5*2 = 148px` — que es donde Orion puso su `max-height: 150px`. Si
cambia el tamaño de la fila, se recalcula.

**El reparto es lo que hace que el donut se vea.** Con la fila a 28px la lista
pedía 178px y al donut le quedaban 156. A 23px pide 148 y el donut sube a 208,
que es la proporción de Orion. Cuidado con `leading-tight` en un envoltorio
sin tamaño propio: hereda 16px del cuerpo y engorda la fila 5px, que son 30
robados al donut sin que se note de dónde salen.

### Las tres trampas de esta zona

1. **Altura fija en el gráfico.** Si la tarjeta de al lado crece, la tarjeta
   crece y el gráfico no: queda un palmo de vacío debajo. `flex: 1` siempre.
2. **`overflow-y` en la leyenda convierte `overflow-x` en `auto`.** Las filas
   sangran 12px con `-mx-1.5` para que el hover llegue al borde, y eso
   aparecía como barra horizontal. Compensar con padding en el contenedor.
3. **Un hijo de contenedor flex en columna hereda `align-self: stretch`.** El
   toggle inline-flex deja de ajustarse a su contenido y ocupa el ancho
   entero. `self-start`.

## Selector de cartera

`AccountTabs.tsx`. Una píldora con el logo de la entidad (tres logos solapados si
es "All"); al pulsarla, las demás cuentas salen **hacia la derecha**, en la misma
línea de la cabecera, escalonadas 40 ms con `--ease-enter`. Reglas:

- **Nunca hacia abajo ni empujando.** Un menú abajo tapa el Value/P&L y la cifra
  grande; los chips viven en el hueco que la cabecera ya tiene (el contenedor es
  el `flex-1` entre el título y los controles de la derecha).
- **Si no caben, panel desde abajo.** Se MIDE (ancho del contenedor contra píldora
  + chips), no hay breakpoint: depende de cuántas cuentas hay y cómo se llaman.
- **Los chips son enlaces con `prefetch`**, como las pestañas de antes: el cambio
  sale de la caché y la píldora se marca al instante (`useOptimistic`).
- **Los chips se reconstruyen DESPUÉS de plegarse** (`base`, 260 ms por detrás de
  la cuenta elegida), o se les vería cambiar de contenido mientras se esconden.
- Teclado: `A` abre y cierra, `1`..`9` eligen cuenta, `Esc` cierra. Los chips no
  enseñan el número: junto al nombre parecía un contador.
- Sin cifras en las filas (problema de los dos relojes); el estado es el punto
  ámbar de `stale_reason`.
- Logos en `LogoCuenta.tsx`: los tres son los oficiales (`public/logos/`), todos
  con el mismo formato (cuadrado de 256px sobre blanco, marca centrada con margen
  para que el recorte redondo no la corte). DEGIRO son sus dos barras azules, IBKR
  su icono rojo recolocado sobre blanco: sobre su fondo negro original se perdía
  contra el del dashboard. Las clases CSS llevan prefijo `cta-` (`globals.css`).

## Paleta de comandos (Ctrl+K)

`PaletaProvider.tsx`, montada en el **layout**: es la misma en toda la app (Overview,
la ficha de una posición) y el atajo funciona desde cualquiera. `BotonPaleta.tsx` es
el botón de la cabecera (lupa + «Search» + `Ctrl K`/`⌘K`, concorde al buscador de
Positions; en móvil solo la lupa) y va en la cabecera de **toda página nueva**.

- **Qué ofrece.** Secciones, carteras y posiciones, y las acciones que la página
  registre. Carteras y posiciones salen de `/api/paleta` (una sola fuente: la ficha
  solo conoce su posición), precargada al abrir la página; sin cifras, porque lo del
  sync junto a unos KPI en vivo sería un segundo reloj.
- **Una página nueva la hace suya con `usePaletaContexto(registro)`:** acciones que
  solo existen ahí (Overview registra «Sync now») y cómo cambiar de sección sin
  recargar. Sin registro, ir a una sección es navegar a `/?section=` (el Dashboard
  lo lee y lo quita de la URL). No añadir comandos en el proveedor para una sola
  página.
- **Búsqueda** (`lib/paleta.ts`, con pruebas): sin acentos ni mayúsculas, varias
  palabras en cualquier orden, empezar por lo escrito gana a contenerlo, y las
  letras sueltas en orden también valen. Sin consulta no se ordena nada. Con
  consulta, el grupo que mejor casa va primero.
- **Teclado.** Ctrl/Cmd+K abre y cierra (con modificador, así que funciona con el
  foco en un campo: la guarda de INPUT es para los atajos de una sola tecla),
  flechas mueven, Enter ejecuta, **Esc borra lo escrito y, con la caja vacía,
  cierra** (pulsar lo mismo dos veces lo suelta). El foco vuelve a donde estaba.
- **Aspecto.** Fila activa con el filo ámbar de 2px de las filas de atribución, lo
  coincidente en `--text` y el resto atenuado, listas largas con difuminado abajo
  que se va al llegar al final, `.menu-in` para la entrada. Clases con prefijo
  `pal-` (`globals.css`). La cartera y la sección actuales llevan la marca ámbar.
- **Privacidad.** Al llegar a `/login` se borran los datos cargados: si entra otra
  persona en la misma pestaña no ve las posiciones de la anterior.

## Estado del mercado (cabecera)

`EstadoMercado.tsx`, en el hueco de la derecha donde estaba el texto suelto «Extended
hours · 20:59»: «New York open · closes in 3h 12m», «Pre-market · New York», «Markets
closed · New York opens in 2h 5m». Pulsarlo (es un botón con popover, no un tooltip:
nada vive solo en hover) desglosa **cada bolsa de la cartera**, la hora del último
precio y la del último sync.

- **Todo sale de `session` de cada cotización** (`currentTradingPeriod` de Yahoo, vía
  `estadoBolsas()` en `market.ts`, con pruebas): ni horarios ni festivos a mano. Una
  fila por zona horaria, la que más pesa primero; los fondos no entran.
- **No inventa la próxima apertura.** Con la sesión de hoy ya terminada no se sabe
  cuándo abre la siguiente sin un calendario de festivos, así que no dice «opens in»:
  dice la hora del último sync, como antes. La cuenta atrás solo aparece cuando Yahoo
  ya da la sesión que viene.
- **Un nombre por bolsa en toda la app** (`nombreDeBolsa`): «Milan» tal cual la da
  Yahoo, y las de EEUU (`NasdaqGS`, `NYSE`...) siempre «New York». El aviso de
  festivo usa el mismo.
- El punto late solo con la bolsa abierta **y** revalorando de verdad (como antes). La
  hora se pinta con la página montada: el servidor renderiza en UTC.

## "Add transaction"

En la cabecera de **Positions**, a la izquierda del buscador, solo en cuentas
manuales (`broker === "MYINVESTOR"`): en DEGIRO e IBKR los movimientos los trae el
broker. **Concorde al buscador**: misma altura, radio, borde y fondo, texto medio
en `--text-muted`; lo único ámbar es el cuadradito del `+` (se rellena y gira al
pasar el ratón). Una versión en bloque ámbar y negrita pesaba más que el título.
Lleva el estado de lo último apuntado tras una raya fina: "N pending" con punto
ámbar latiendo, o "Rejected" en rojo con el motivo en el `title`. Lo aplicado no
se anuncia (ya está en la tabla). En móvil, solo el `+` a 44px y el estado como
punto en la esquina.

## Tira de mercado

`TiraMercado.tsx`. Una franja negra de 28px **pegada al techo**, con los indices
principales corriendo de derecha a izquierda (S&P 500, Nasdaq, Dow, Euro Stoxx 50,
IBEX 35, EUR/USD): nombre en caja alta, nivel y cambio del dia con flecha. Reglas:

- **Solo existe con la bolsa abierta.** Cerrada no se dibuja nada y la ausencia es
  el mensaje: sin cartel de "Market closed". "Abierta" = algun indice de renta
  variable de la tira en su sesion regular (`tiraAbierta`, con `currentTradingPeriod`
  de Yahoo, sin horarios escritos a mano). Pre-market y after-hours no cuentan: un
  indice no cotiza fuera de sesion. EUR/USD cotiza casi 24 h y no abre la tira.
- **Dato de mercado, no de cartera.** No pasa por `revalue()` ni toca el motor.
  Sondeo de `/api/tira` (5 s abierta, 60 s cerrada: es lo que tarda en aparecer a la
  apertura) con los ticks del streamer encima (`aplicarTicksTira`, hermana de
  `aplicarTicks`: un tick solo cuenta si es mas nuevo y cae en la sesion de su bolsa).
  A diferencia de la cartera NO es todo o nada: el indice que no contesta no sale.
- **El primer pintado ya lleva la tira** (`tiraInicial()` en la carga de la pagina,
  tope 1,2 s): si llegara despues empujaria toda la pagina hacia abajo.
- **El sitio se reserva con `--tira-h`**, una propiedad CSS REGISTRADA (`@property`):
  `.pagina-tira` la usa de `padding-top`, la tira `fixed` de altura y el menu lateral
  de `top` y `height`. Al ser registrada, abrir o cerrar la bolsa anima las tres a la
  vez en 320ms (`--ease-work`) y no da un tiron. Toda pagina que lleve la tira
  envuelve su contenido con `reservaTira(abierta, clases)`.
- **Una bolsa que ya cerro** (Europa a las 16:30 con NY abierta) sigue en la tira, en
  su ultimo cierre y atenuada al 50%. El cambio de divisa nunca se atenua.
- **Cifras**: dos decimales en los indices; **cuatro en EUR/USD** (1,0949), como el
  liquidativo de un fondo: a dos (1,09) no se movia nunca a la vista. Cambio con
  `--pos`/`--neg` (es rendimiento de un indice). El latido al cambiar es `.tick`.
- Pausa al pasar el raton (solo con `hover: hover`); con `prefers-reduced-motion` no
  corre. Cuatro copias de la lista y se desplaza la mitad: el bucle no tiene salto.
