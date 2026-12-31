# 0013. Órbita: el diseño de la vista móvil

27/12/2026. Aceptada. Solo por debajo de 768px; el escritorio no cambia ni un píxel
(comparado con capturas a 1440 y 820).

## Contexto

El autor pidió la app entera con la sencillez de Revolut y cristal de iOS, eligió la
variante Órbita y la fue puliendo en un prototipo. La 0009 sigue valiendo para todo lo que
no es aspecto: mismas rutas, mismos datos, reglas de datos intactas.

## Decisión

**Un planeta detrás de todo, y dice algo.** El horizonte no es un fondo:

- **Home:** la luz es la hora de Nueva York. Amanece en pre-market, día con la sesión
  abierta, atardece en after-hours y noche con ciudades al cerrar. Recorrer el 1D mueve la
  hora del cielo.
- **Performance:** el beneficio total es el borde del planeta, partido en no realizado,
  realizado, dividendos y comisiones. Sustituye a una caja de cuatro cifras que el autor vio
  como "AI slop".
- **Planning:** cada meta es una luz sobre el horizonte, más alta cuanto mayor es.
- **Ficha:** la empresa es una luna. El horizonte es lo que pagaste: sale si ganas, se
  hunde si pierdes. El color del cielo sale de su logo.

**Sin cajas donde hay una cifra.** Cristal solo en lo que se toca o se despliega.

**Un solo lienzo WebGL** (`movil/Cielo.tsx`, motor en `movil/cristal.ts`), sin
dependencias, montado en el layout. Pinta el planeta y, bajo cada pieza de cristal, el
mismo fondo doblado por el canto: en Safari no se puede con CSS. Los reflejos sí son CSS.

- Dibuja cuando algo cambia (scroll, toque, transición) y se para. Quieto no gasta batería.
- Una pieza de cristal nueva se añade a los selectores de `Cielo.tsx` y al canto de
  `orbita.css`. Una pieza que tape a otra lleva `.m-vidrio`, que difumina con CSS.
- Sin WebGL (`.sin-cristal`), un degradado quieto. Todo se sigue leyendo.

**El color no miente.** Verde y rojo, solo rendimiento. Las partes del arco son violeta,
blanco, ámbar y gris. La línea de Home y de la ficha es verde o roja según el rango entero
(el autor, 27/12/2026; nació blanca). La de Performance es blanca: ahí se compara con un índice.

**El frontend sigue sin calcular.** Las geometrías (`lib/horizonte.ts`, `lib/cielo.ts`,
`luces()` en `lib/plan.ts`) colocan cifras que ya existen. En impuestos, lo que pagarías al
vender una combinación viene hecho del motor (`si_vendes`): los ahorros no se suman.

## Cambia respecto a 0009

- La tira de índices no sale en móvil: está en la hoja de mercados, tocando el sol o la luna.
- Barra de tres pestañas con texto; se encoge al bajar. Se puede arrastrar.
- La cifra de Home se desliza para cambiar de cartera.
- Home enseña cuatro posiciones y "See all"; Activity va en una hoja.
- Performance y Planning son de la cartera elegida, y la meta se guarda por cartera.
- El podio no lleva medallas, y con menos de tres que sumen es una lista.
- Vuelven a la ficha el interruptor EUR/USD y el rango 1D.
- El gráfico de Home se redondea para que la barra caiga entre dos posiciones; el de
  Performance, entre dos tarjetas (`--sobre-filas`, medido: si cambia algo por encima, se
  vuelve a medir).

## Descartado

- **`backdrop-filter` con SVG** para doblar el fondo: Safari no lo aplica.
- **El teclado propio de Add transaction** del prototipo: el formulario real valida ISIN,
  unidades y saldo, y eso no se pierde por aspecto.
