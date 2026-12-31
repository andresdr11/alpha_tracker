/**
 * El toque haptico del grafico: al empezar a recorrerlo y al pasar de un dia a otro, o
 * de una sesion a otra.
 *
 * Android tiene `navigator.vibrate`. El iPhone no, y desde iOS 26.5 tampoco vale pulsar
 * por codigo un interruptor oculto (`<input type="checkbox" switch>`), que es lo que habia
 * aqui. Lo que si sigue sonando es el golpe del interruptor nativo cuando el DEDO lo
 * arrastra y cruza su mitad. Por eso se pone uno invisible encima del grafico y, para pedir
 * un toque, se desliza bajo el dedo de un cuarto a tres cuartos de su ancho: para WebKit
 * el dedo ha cruzado. La tecnica es la de la libreria `vibration` (ilyassesalama, MIT),
 * escrita aqui para no sumar una dependencia.
 *
 * En iPhone no se puede sonar en el instante de posar el dedo: un toque rapido suena al
 * levantarlo (es un toque de verdad sobre el interruptor) y, al arrastrar, el primero
 * llega con el primer movimiento pasado un cuarto de segundo.
 *
 * Es un detalle: nada de la pantalla depende de que suene. No hace nada con
 * `prefers-reduced-motion`, y el iPhone lo calla si "Vibracion del sistema" esta apagada.
 */
const ANCHO = 4000;
/** Donde queda el dedo dentro del interruptor: a un cuarto o a tres cuartos. */
const LADOS = [ANCHO / 4, (ANCHO * 3) / 4];
/** WebKit empieza a seguir el arrastre 200 ms despues de posar el dedo. */
const ESPERA_MS = 250;
/** Un toque mas corto que esto no llega a ser arrastre: WebKit lo trata como "click". */
const TOQUE_MS = 200;
const EN_REPOSO =
  "-webkit-appearance:none;appearance:none;position:absolute;left:0;top:0;width:100%;height:100%;margin:0;padding:0;border:0;opacity:0;pointer-events:auto";

/** El dedo que ahora mismo recorre una superficie, si lo hay. */
let arrastre: { id: number; inicio: number; lado: 0 | 1; pendiente: boolean } | null = null;

const sinMovimiento = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function vibrar(): void {
  if (typeof window === "undefined" || sinMovimiento()) return;
  if (arrastre) {
    // El toque lo da el siguiente movimiento del dedo.
    if (performance.now() - arrastre.inicio >= ESPERA_MS) arrastre.pendiente = true;
    return;
  }
  try {
    navigator.vibrate?.(10);
  } catch {
    // Sin permiso o sin soporte: la vibracion es opcional.
  }
}

/**
 * Pone el interruptor invisible dentro de `padre` (que ha de estar posicionado). Los
 * eventos de puntero siguen subiendo a `padre`. Solo en pantallas tactiles con interruptor
 * nativo y sin `navigator.vibrate`, es decir iPhone; en el resto no toca nada.
 * Devuelve como quitarlo: sirve tal cual de `ref` de React.
 */
export function superficieHaptica(padre: HTMLElement | null): (() => void) | undefined {
  if (!padre || typeof navigator.vibrate === "function") return;
  if (!("switch" in HTMLInputElement.prototype) || !window.matchMedia("(pointer: coarse)").matches) return;

  const base = document.createElement("div");
  base.style.cssText =
    "position:absolute;inset:0;overflow:hidden;contain:strict;pointer-events:auto;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none";
  const interruptor = document.createElement("input");
  interruptor.type = "checkbox";
  interruptor.setAttribute("switch", "");
  interruptor.tabIndex = -1;
  interruptor.style.cssText = EN_REPOSO;
  base.append(interruptor);
  padre.append(base);

  let reponer: ReturnType<typeof setTimeout> | undefined;
  const colocar = (x: number, lado: 0 | 1) => {
    const izquierda = x - base.getBoundingClientRect().left - LADOS[lado];
    interruptor.style.cssText = `-webkit-appearance:none;appearance:none;position:absolute;top:0;left:${izquierda}px;width:${ANCHO}px;height:8px;margin:0;padding:0;border:0;opacity:0;pointer-events:none`;
    // El interruptor lee su geometria en el acto al tratar el toque.
    void interruptor.offsetWidth;
  };
  const empezar = (e: TouchEvent) => {
    // WebKit solo sigue un dedo en un interruptor.
    if (arrastre || e.targetTouches.length !== 1) return;
    const dedo = e.changedTouches[0];
    // Con uno pendiente desde el principio: es el de "ya estas en el grafico".
    arrastre = { id: dedo.identifier, inicio: performance.now(), lado: 0, pendiente: !sinMovimiento() };
    colocar(dedo.clientX, 0);
  };
  const mover = (e: TouchEvent) => {
    const dedo = arrastre && Array.from(e.changedTouches).find((t) => t.identifier === arrastre?.id);
    if (!arrastre || !dedo) return;
    if (arrastre.pendiente && performance.now() - arrastre.inicio >= ESPERA_MS) {
      arrastre.pendiente = false;
      arrastre.lado = arrastre.lado === 0 ? 1 : 0;
    }
    colocar(dedo.clientX, arrastre.lado);
  };
  const soltar = (e: TouchEvent) => {
    if (!arrastre || Array.from(e.touches).some((t) => t.identifier === arrastre?.id)) return;
    const { inicio } = arrastre;
    arrastre = null;
    clearTimeout(reponer);
    // Un toque rapido: se deja el interruptor debajo del dedo para que el "click" del
    // propio toque lo accione, que es el golpe que da un toque de verdad.
    if (e.type === "touchend" && performance.now() - inicio < TOQUE_MS && !sinMovimiento()) {
      interruptor.style.cssText = EN_REPOSO;
      return;
    }
    // Se quita de pintado antes de que WebKit trate el final del toque: asi no hay "click"
    // ni toque al soltar. Vuelve cuando ya ha vencido su temporizador de arrastre.
    interruptor.style.display = "none";
    void interruptor.offsetWidth;
    reponer = setTimeout(() => (interruptor.style.cssText = EN_REPOSO), Math.max(0, inicio + ESPERA_MS + 50 - performance.now()));
  };
  base.addEventListener("touchstart", empezar, { passive: true });
  base.addEventListener("touchmove", mover, { passive: true });
  base.addEventListener("touchend", soltar, { passive: true });
  base.addEventListener("touchcancel", soltar, { passive: true });

  return () => {
    clearTimeout(reponer);
    arrastre = null;
    base.remove();
  };
}
