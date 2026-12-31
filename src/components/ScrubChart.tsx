"use client";

import { useRef } from "react";
import { type Point, formatStamp } from "@/lib/calc";
import { superficieHaptica } from "@/lib/haptico";

const VB_W = 1000;
const VB_H = 300;
/**
 * Franja de abajo reservada a las horas del eje (px), fuera de la zona del grafico.
 * Con una marca fuerte (la apertura de Nueva York) lleva una segunda linea, debajo de
 * su hora, con su nombre.
 */
const EJE_H = 22;
const EJE_H_CON_NOMBRE = 36;
const PAD_Y = 22;
/** El grafico del valor en movil apura el alto: ahi lo que importa es el relieve. */
const PAD_Y_ROBINHOOD = 8;

/**
 * The interactive line: dual area fill, line, dashed baseline, a crosshair with
 * a haloed dot while scrubbing, and a sonar pulse on the latest point.
 *
 * Owns none of the header/range state — the parent passes sliced points and
 * receives the hovered index. Pass `revealKey` (the range/mode the parent is
 * showing) to make the line redraw itself left→right whenever that changes.
 */
export default function ScrubChart({
  points,
  color,
  baseline,
  hover,
  onHover,
  revealKey,
  overlay,
  capital,
  startLine,
  startLabel,
  tooltip,
  marcas,
  estimadoDesde,
  eje,
  limpio = false,
  robinhood = false,
  grupos = null,
  etiqueta = null,
  heightClass = "h-[clamp(170px,30vh,280px)]",
}: {
  points: Point[];
  color: string;
  /**
   * The line the fill is measured against. A number draws it flat; an array —
   * one value per point — lets it follow deposits and withdrawals, so "above"
   * keeps meaning "up" even after money moves in or out.
   */
  baseline: number | number[];
  hover: number | null;
  onHover: (i: number | null) => void;
  /** Changing this replays the left→right draw. Usually `${mode}-${range}`. */
  revealKey?: string;
  /**
   * A second line drawn against the same axes — an index to compare with.
   * Values must already be aligned one-to-one with `points`; null where the
   * index has no reading for that day. Dashed and thinner on purpose: it is
   * the reference, not the subject.
   */
  overlay?: { values: (number | null)[]; label: string } | null;
  /**
   * Segunda referencia opcional: el capital aportado, que escalona con cada
   * ingreso. No entra en el relleno ni en el minimo/maximo del eje — es una
   * capa que se enciende, no la referencia contra la que se mide.
   */
  capital?: number[] | null;
  /**
   * La linea plana de Orion, en el valor de apertura del periodo. Se dibuja y
   * lleva la pastilla, pero NO parte el relleno: eso lo hace `baseline`. Son
   * dos preguntas distintas — "cuanto valia esto en enero" y "estoy ganando o
   * perdiendo" — y cuando entra o sale dinero dan respuestas distintas.
   */
  startLine?: number | null;
  /**
   * Filas del tooltip flotante. Devolver null lo apaga para ese punto.
   * El titulo lo pone el propio grafico a partir de la fecha del punto: si
   * algun dia la serie trae hora, la muestra sin tocar nada aqui.
   */
  tooltip?: (i: number) => { label: string; value: string; color?: string }[] | null;
  /**
   * Pill sitting on the reference line at its right end, Orion's
   * "€7.907,29 start". Right rather than left because the gap between the
   * line and its reference is the period's gain: at the right edge they are
   * always that far apart, while at the left edge they start touching and
   * the label lands under the line the first time the value dips.
   */
  startLabel?: string | null;
  /**
   * Puntos señalados sobre la linea: las compras y ventas de una posicion. Indice
   * del punto y color. Aparecen cuando la linea termina de dibujarse y se repiten
   * con ella (`revealKey`). Lo que cuentan va en `tooltip`, que es la misma fuente
   * para la caja flotante y para el lector de pantalla.
   */
  marcas?: { i: number; color: string }[] | null;
  /**
   * Indice del primer punto ESTIMADO (un tramo sin datos reales, p. ej. el
   * pre-market): de ahi al final la linea va punteada y sobre una franja suave.
   */
  estimadoDesde?: number | null;
  /**
   * Horas del eje (`ejeHoras`): etiquetas pequeñas al pie, en el indice de su
   * punto. Las `fuerte` (la apertura de Nueva York) llevan ademas una linea
   * vertical tenue, que es donde suele cambiar el dia.
   */
  eje?: { i: number; label: string; fuerte?: boolean }[] | null;
  heightClass?: string;
  /**
   * Linea limpia (vista movil): sin relleno, sin franja, sin caja flotante y con
   * un punto fijo al final en vez del sonar. Las referencias y el recorrido son
   * los mismos. No declara `<defs>`, asi que convive con el grafico de escritorio.
   */
  limpio?: boolean;
  /**
   * Vista movil, grafico del valor (04/12/2026, `docs/decisions/0009`): linea fina y
   * limpia, sin relleno, con la linea vertical del cursor y su hora o fecha encima.
   * La escala solo mira la curva (y el cierre anterior si se pasa `startLine`), no las
   * referencias, para llenar el alto. Siempre lineal: la logaritmica que hubo en Max
   * aplastaba las subidas y bajadas recientes (`docs/decisions/0009`).
   */
  robinhood?: boolean;
  /**
   * Con `robinhood`: un numero por punto, que sube al cambiar de tramo (de dia en 1W).
   * Al tocar la curva el tramo tocado se queda a todo color y el resto se atenua.
   */
  grupos?: number[] | null;
  /** Con `robinhood`: el texto gris sobre la linea vertical, para el punto `i`. */
  etiqueta?: ((i: number) => string) | null;
}) {
  const ref = useRef<SVGSVGElement>(null);
  // Hay un dedo puesto sobre la curva. Mientras sea cierto, nada suelta el cursor
  // salvo que el dedo se levante o el sistema cancele el gesto.
  const tocando = useRef(false);
  const tieneEje = !!eje && eje.length > 0;
  const hayFuerte = !!eje?.some((m) => m.fuerte && m.i > 0 && m.i < points.length);
  const ejeH = !tieneEje ? 0 : hayFuerte ? EJE_H_CON_NOMBRE : EJE_H;
  if (points.length < 2) return <div className={`w-full ${heightClass}`} />;

  const values = points.map((p) => p.value);
  const baseAt = (i: number) =>
    Array.isArray(baseline) ? (baseline[i] ?? baseline[baseline.length - 1] ?? 0) : baseline;
  const bases = points.map((_, i) => baseAt(i));
  const overlayVals = (overlay?.values ?? []).filter((v): v is number => v !== null);
  const startVals = startLine != null ? [startLine] : [];
  const escala = robinhood ? [...values, ...overlayVals, ...startVals] : [...values, ...bases, ...overlayVals, ...startVals];
  const min = Math.min(...escala);
  const max = Math.max(...escala);
  const span = max - min || 1;
  const padY = robinhood ? PAD_Y_ROBINHOOD : PAD_Y;
  const x = (i: number) => (i / (points.length - 1)) * VB_W;
  const y = (v: number) => padY + (1 - (v - min) / span) * (VB_H - 2 * padY);
  // Franja de arriba para la etiqueta del cursor (solo robinhood).
  const topH = robinhood ? 26 : 0;
  // Tramos de la linea: cada uno empieza un punto antes para que no haya huecos.
  const hayTramos = robinhood && !!grupos && grupos.length === points.length && new Set(grupos).size > 1;
  const tramos: { g: number; pts: string }[] = [];
  if (hayTramos && grupos) {
    let ini = 0;
    for (let i = 1; i <= points.length; i++) {
      if (i === points.length || grupos[i] !== grupos[ini]) {
        const a = ini === 0 ? 0 : ini - 1;
        tramos.push({ g: grupos[ini], pts: points.slice(a, i).map((p, k) => `${x(a + k)},${y(p.value)}`).join(" ") });
        ini = i;
      }
    }
  }

  const line = points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ");
  // Con un tramo estimado, la linea se parte en dos: continua hasta el ultimo dato
  // real y punteada desde ahi (compartiendo el punto de union).
  const iEst = estimadoDesde != null && estimadoDesde > 0 && estimadoDesde < points.length ? estimadoDesde : null;
  const lineReal = iEst != null ? points.slice(0, iEst + 1).map((p, i) => `${x(i)},${y(p.value)}`).join(" ") : line;
  const lineEst = iEst != null ? points.slice(iEst).map((p, k) => `${x(iEst + k)},${y(p.value)}`).join(" ") : null;
  const basePts = bases.map((b, i) => `${x(i)},${y(b)}`);
  const baseLine = basePts.join(" ");
  // Close the area on the reference line, not the floor: that is what lets the
  // fill above read as gain and the fill below as loss.
  const area = `${line} ${[...basePts].reverse().join(" ")}`;
  // Everything on one side of the reference line, for clipping each fill.
  const aboveClip = `0,0 ${baseLine} ${VB_W},0`;
  const belowClip = `0,${VB_H} ${baseLine} ${VB_W},${VB_H}`;

  // Broken into runs so a gap in the index does not draw a straight line
  // across days it has no reading for.
  const overlayRuns: string[] = [];
  if (overlay) {
    let run: string[] = [];
    overlay.values.forEach((v, i) => {
      if (v === null) {
        if (run.length > 1) overlayRuns.push(run.join(" "));
        run = [];
      } else run.push(`${x(i)},${y(v)}`);
    });
    if (run.length > 1) overlayRuns.push(run.join(" "));
  }

  // La referencia en pixeles del viewBox: parte los dos rellenos y ancla la
  // pastilla.
  const baseY = Math.max(0, Math.min(VB_H, y(baseAt(points.length - 1))));
  const startY = startLine != null ? y(startLine) : null;

  const capitalLine =
    capital && capital.length === points.length
      ? capital.map((v, i) => `${x(i)},${y(v)}`).join(" ")
      : null;

  const uid = `sc-${color.replace(/[^a-z]/gi, "")}`;

  const tipRows = hover !== null && tooltip ? tooltip(hover) : null;
  // Fuera de los extremos: centrada en el punto se saldria arriba o abajo en
  // cuanto la linea toque el borde.
  const tipTop =
    hover !== null && points[hover]
      ? Math.min(82, Math.max(18, (y(points[hover].value) / VB_H) * 100))
      : 50;
  // A la izquierda del punto en la mitad derecha del grafico, para no salirse.
  const tipRight = hover !== null && hover > points.length / 2;

  function move(e: React.PointerEvent<Element>) {
    if (!ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const frac = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    onHover(Math.round(frac * (points.length - 1)));
  }

  // Los mismos en la curva y en la superficie haptica que va encima en iPhone.
  const gestos: React.DOMAttributes<Element> = {
    onPointerDown: (e) => {
      if (e.pointerType === "mouse") return;
      tocando.current = true;
      // El puntero se queda con este elemento aunque el dedo salga del grafico.
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Sin captura sigue funcionando: los toques ya la tienen implicita.
      }
      move(e);
    },
    onPointerMove: move,
    // Con el dedo no hay "salir": solo el raton suelta al irse de la curva.
    onPointerLeave: (e) => e.pointerType === "mouse" && onHover(null),
    // Al levantar el dedo se suelta.
    onPointerUp: (e) => {
      if (e.pointerType === "mouse") return;
      tocando.current = false;
      onHover(null);
    },
    onPointerCancel: () => {
      tocando.current = false;
      onHover(null);
    },
  };

  const active = hover !== null ? points[hover] : null;
  const last = points[points.length - 1];

  /**
   * El mismo recorrido, con el teclado.
   *
   * La curva solo respondia al puntero, asi que quien no usa raton no podia
   * leer ni un valor: el grafico era decorativo para el. Las flechas mueven el
   * cursor punto a punto, Inicio y Fin van a los extremos, Escape lo suelta.
   *
   * Lo que se anuncia sale de `tooltip()`, que es la MISMA fuente que pinta la
   * caja flotante. Si fuera otra, un dia dirian cosas distintas — que es
   * exactamente el fallo que este proyecto persigue en los numeros.
   */
  function onKey(e: React.KeyboardEvent<HTMLDivElement>) {
    const n = points.length;
    const i = hover ?? n - 1;
    let next: number;
    if (e.key === "ArrowRight") next = Math.min(n - 1, i + 1);
    else if (e.key === "ArrowLeft") next = Math.max(0, i - 1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = n - 1;
    else if (e.key === "Escape") {
      onHover(null);
      return;
    } else return;
    e.preventDefault();
    onHover(next);
  }

  const filas = active && tooltip ? tooltip(hover as number) : null;
  const anuncio = active
    ? [formatStamp(active.date), ...(filas ?? []).map((f) => `${f.label} ${f.value}`)].join(", ")
    : "";

  // The SVG is stretched (preserveAspectRatio="none"), so circles drawn inside
  // it come out as ellipses. The dots live in an HTML overlay instead, placed
  // by percentage — perfect circles at any container size.
  const pctX = (i: number) => `${(x(i) / VB_W) * 100}%`;
  const pctY = (v: number) => `${(y(v) / VB_H) * 100}%`;

  return (
    <div
      className={`relative w-full ${heightClass}`}
      tabIndex={0}
      role="group"
      aria-label={`Time series, ${points.length} points. Use the arrow keys to read values.`}
      onKeyDown={onKey}
      // Solo con teclado: un toque tambien enfoca, y dejaba el cursor pegado al final.
      onFocus={(e) => hover === null && e.currentTarget.matches(":focus-visible") && onHover(points.length - 1)}
      onBlur={() => !tocando.current && onHover(null)}
    >
      {/* Lo que un lector de pantalla dice al recorrer la curva. */}
      <span className="sr-only" aria-live="polite">
        {anuncio}
      </span>
      <svg
        ref={ref}
        aria-hidden
        viewBox={`0 0 ${VB_W} ${VB_H}`}
        preserveAspectRatio="none"
        // En movil, arrastrar en vertical desde encima desplaza la pagina. En el grafico
        // de Home (`robinhood`) no: el gesto es SIEMPRE de la curva. Con `pan-y`, en
        // cuanto el dedo se desviaba un poco en vertical el navegador se quedaba con el
        // gesto, lanzaba `pointercancel` y el cursor desaparecia con el dedo aun puesto.
        className={`absolute inset-x-0 top-0 w-full select-none ${
          robinhood ? "touch-none" : "touch-pan-y md:touch-none"
        }`}
        // Alto explicito: un SVG con `top` y `bottom` pero sin alto no se estira, usa el
        // de su proporcion.
        style={{ top: topH, height: `calc(100% - ${ejeH + topH}px)` }}
        {...gestos}
      >
        {!limpio && (
        <defs>
          {/* Asymmetric on purpose: the gain fill is stronger than the loss
              fill. A loss doesn't need to shout — its position already says it. */}
          {/* Las paradas y el tramo son los de Orion (portfolio.html:4047).
              userSpaceOnUse y no la caja del poligono: alli el degradado va
              del techo del area a la referencia, y del la referencia al
              suelo. Con la caja del poligono el reparto cambia con la forma
              de la linea y la luz bajo el verde nunca cae igual. */}
          <linearGradient
            id={`${uid}-up`}
            gradientUnits="userSpaceOnUse"
            x1="0"
            y1="0"
            x2="0"
            y2={Math.max(1, baseY)}
          >
            <stop offset="0" stopColor="var(--pos)" stopOpacity="0.22" />
            <stop offset="0.7" stopColor="var(--pos)" stopOpacity="0.05" />
            <stop offset="1" stopColor="var(--pos)" stopOpacity="0" />
          </linearGradient>
          <linearGradient
            id={`${uid}-down`}
            gradientUnits="userSpaceOnUse"
            x1="0"
            y1={Math.min(VB_H - 1, baseY)}
            x2="0"
            y2={VB_H}
          >
            <stop offset="0" stopColor="var(--neg)" stopOpacity="0" />
            <stop offset="0.35" stopColor="var(--neg)" stopOpacity="0.10" />
            <stop offset="0.75" stopColor="var(--neg)" stopOpacity="0.22" />
            <stop offset="1" stopColor="var(--neg)" stopOpacity="0.38" />
          </linearGradient>
          <clipPath id={`${uid}-above`}>
            <polygon points={aboveClip} />
          </clipPath>
          <clipPath id={`${uid}-below`}>
            <polygon points={belowClip} />
          </clipPath>
        </defs>
        )}

        {startY != null && (
          <line
            x1="0"
            y1={startY}
            x2={VB_W}
            y2={startY}
            stroke={robinhood ? "var(--text)" : "var(--border-strong)"}
            strokeOpacity={robinhood ? 0.7 : undefined}
            strokeWidth={robinhood ? 1.25 : 1}
            strokeDasharray={robinhood ? "1 4" : "4 8"}
            strokeLinecap={robinhood ? "round" : undefined}
            vectorEffect="non-scaling-stroke"
          />
        )}

        {capitalLine && (
          <polyline
            points={capitalLine}
            fill="none"
            stroke="var(--text-dim)"
            strokeWidth="1"
            strokeDasharray="2 5"
            strokeOpacity="0.7"
            vectorEffect="non-scaling-stroke"
          />
        )}

        {eje
          ?.filter((m) => m.fuerte && m.i > 0 && m.i < points.length)
          .map((m) => (
            <line
              key={`eje-${m.i}`}
              x1={x(m.i)}
              y1="0"
              x2={x(m.i)}
              y2={VB_H}
              stroke="var(--border-strong)"
              strokeWidth="1"
              strokeDasharray="2 4"
              strokeOpacity="0.8"
              vectorEffect="non-scaling-stroke"
            />
          ))}

        {/* Remounted when revealKey changes, which restarts the wipe. */}
        <g key={revealKey} className="chart-reveal">
          {iEst != null && !limpio && (
            <rect
              x={x(iEst)}
              y="0"
              width={VB_W - x(iEst)}
              height={VB_H}
              fill="var(--text-muted)"
              fillOpacity="0.07"
            />
          )}
          {!limpio && (
            <>
              <polygon points={area} fill={`url(#${uid}-up)`} clipPath={`url(#${uid}-above)`} />
              <polygon points={area} fill={`url(#${uid}-down)`} clipPath={`url(#${uid}-below)`} />
            </>
          )}
          {hayTramos ? (
            tramos.map((t, k) => (
              <polyline
                key={`tramo-${k}`}
                className="rh-tramo"
                points={t.pts}
                fill="none"
                stroke={color}
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                style={{ opacity: hover !== null && grupos && grupos[hover] !== t.g ? 0.5 : 1 }}
              />
            ))
          ) : (
            <polyline
              points={lineReal}
              fill="none"
              stroke={color}
              strokeWidth={robinhood ? 2 : 2.5}
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          )}
          {lineEst && (
            <polyline
              points={lineEst}
              fill="none"
              stroke={color}
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
              strokeDasharray="1 6"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </g>

        {/* Its own group and key: adding an index wipes in just that line,
            leaving yours where it is. That is what makes comparing feel like
            adding something rather than reloading the chart. */}
        {overlay && overlayRuns.length > 0 && (
          <g key={`ov-${overlay.label}-${revealKey ?? ""}`} className={robinhood ? undefined : "chart-reveal"}>
            {overlayRuns.map((pts, i) => (
              <polyline
                key={i}
                points={pts}
                fill="none"
                stroke="var(--alpha)"
                strokeWidth={robinhood ? 1.75 : 1.8}
                strokeDasharray={robinhood ? undefined : "6 3"}
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </g>
        )}

        {/* Outside the reveal group: the crosshair must never be clipped. */}
        {hover !== null && active && (
          <line
            x1={x(hover)}
            y1="0"
            x2={x(hover)}
            y2={VB_H}
            stroke={robinhood ? "var(--text-muted)" : "var(--border-strong)"}
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>

      {/* En iPhone, encima de la curva va el interruptor invisible que da el toque
          haptico (`superficieHaptica`). En el resto este hueco queda vacio. */}
      {robinhood && (
        <div
          ref={superficieHaptica}
          aria-hidden
          {...gestos}
          className="pointer-events-none absolute inset-x-0"
          style={{ top: topH, height: `calc(100% - ${ejeH + topH}px)` }}
        />
      )}

      {/* La hora o la fecha del punto, sobre la linea vertical. Sin que se salga por los lados. */}
      {robinhood && etiqueta && hover !== null && active && (
        <div
          aria-hidden
          className="pointer-events-none absolute top-0 whitespace-nowrap text-[13px] font-500 leading-4 text-text-muted tnum"
          style={{ left: `clamp(38px, ${pctX(hover)}, calc(100% - 38px))`, transform: "translateX(-50%)" }}
        >
          {etiqueta(hover)}
        </div>
      )}
      <div className="pointer-events-none absolute inset-x-0" style={{ top: topH, bottom: ejeH }}>
        {!limpio && tipRows && tipRows.length > 0 && hover !== null && (
          <div
            className="chart-tt"
            style={{
              left: pctX(hover),
              top: `${tipTop}%`,
              transform: `translate(${tipRight ? "calc(-100% - 14px)" : "14px"}, -50%)`,
            }}
          >
            <div className="chart-tt-date">{formatStamp(points[hover].date)}</div>
            {tipRows.map((r) => (
              <div key={r.label} className="chart-tt-row">
                {r.color && <span className="chart-tt-dot" style={{ background: r.color }} />}
                <span className="chart-tt-lbl">{r.label}</span>
                <span className="chart-tt-val">{r.value}</span>
              </div>
            ))}
          </div>
        )}
        {/* Orion's pill, same metrics: 17px tall, 7px of side padding, 3px
            radius, 9.5px/600 type, 2px off the edge. */}
        {startLabel && (
          <span
            className="absolute -translate-y-1/2 rounded-[3px] font-600 tnum"
            style={{
              right: 2,
              top: `${((startY ?? baseY) / VB_H) * 100}%`,
              height: 17,
              lineHeight: "17px",
              padding: "0 7px",
              fontSize: 9.5,
              background: "rgba(255,255,255,0.07)",
              color: "rgba(255,255,255,0.28)",
            }}
          >
            {startLabel}
          </span>
        )}
        {marcas?.map((m, k) =>
          points[m.i] ? (
            <span
              key={`${revealKey ?? ""}-${m.i}`}
              className="chart-mark"
              style={{
                left: pctX(m.i),
                top: pctY(points[m.i].value),
                ["--dot" as string]: m.color,
                // Escalonadas de izquierda a derecha, con techo: muchas operaciones
                // no pueden tardar mas en aparecer que la propia linea.
                animationDelay: `calc(var(--dur-draw) + ${Math.min(k * 40, 400)}ms)`,
              }}
            />
          ) : null,
        )}
        {hover !== null && active && !robinhood ? (
          /* Scrub dot: 18%-opacity halo behind a solid core, ringed in the page
             ground so it separates from the line it sits on. */
          <span
            className="chart-dot"
            style={{ left: pctX(hover), top: pctY(active.value), ["--dot" as string]: color }}
          />
        ) : (
          /* Latest point. Two sonar waves half a phase apart. */
          <span
            key={revealKey}
            className={limpio ? "chart-dot" : "chart-dot chart-dot--sonar"}
            style={{ left: pctX(points.length - 1), top: pctY(last.value), ["--dot" as string]: color }}
          />
        )}
      </div>
      {/* Las horas, en su propia franja bajo el grafico: la linea punteada del cierre
          anterior y su pastilla se quedan arriba, dentro de la zona del grafico, y ya no
          pasan por encima de las etiquetas. Se apagan al recorrer la curva: la hora
          exacta la dice el tooltip. */}
      {tieneEje && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 transition-opacity duration-150"
          style={{ height: ejeH, opacity: hover !== null ? 0.35 : 1 }}
        >
          {eje!
            .filter((m) => m.i > 0 && m.i < points.length)
            .map((m) => (
              <span
                key={`eje-l-${m.i}`}
                className={`absolute top-1 -translate-x-1/2 whitespace-nowrap text-center text-[10.5px] leading-4 tnum ${
                  m.fuerte ? "font-600 text-text-muted" : "text-text-dim"
                }`}
                style={{ left: pctX(m.i) }}
              >
                {m.label}
                {m.fuerte && (
                  <span className="block text-center text-[9.5px] font-500 leading-3 tracking-[0.04em] text-text-dim">
                    NY open
                  </span>
                )}
              </span>
            ))}
        </div>
      )}
    </div>
  );
}
