import { ALTO_ETIQUETA, LIENZO, abrirGrupo, colocarBurbujas, colocarGrupos, racimo } from "@/lib/burbujas";
import type { Burbuja, Disco, Grupo, Vista } from "@/lib/burbujas";

/**
 * El movimiento de Distribution en movil. Los sitios los dan las funciones puras de
 * `lib/burbujas.ts`; aqui solo se va de uno a otro.
 *
 * - Cambiar de vista: todo se funde en una gota y la gota se separa en los grupos
 *   nuevos, estirando un cuello entre ellos hasta que se rompe.
 * - Tocar un grupo: se abre en grande y los demas quedan debajo como lunas.
 * - En Position, mantener pulsada una burbuja la coge y empuja a las demas.
 *
 * Las burbujas son elementos de React y aqui solo se les cambia el sitio y el tamaño,
 * en unidades del contenedor (`cqw`). El cristal de los grupos va en un <canvas>, y sus
 * nombres, en botones que crea y quita este motor en una capa que React no toca.
 */

const { W, H } = LIENZO;
/** Lo que sobresale el lienzo de cristal, para que el brillo no se corte. */
export const MARGEN = 45;

type Rgb = [number, number, number];
const hex = (c: string): Rgb => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as Rgb;
const BLANCO: Rgb = [255, 255, 255];
const APAGADO: Rgb = [120, 124, 132];
/** Los grupos se pintan opacos sobre este color y al final se aclaran enteros (`CRISTAL`)
    para que se vea el planeta detras: asi dos gotas que se tocan no dejan costura. */
const FONDO = hex("#0a0d14");
const CRISTAL = 0.7;
/** Violetas, azules, oro y turquesa, alternados para que dos vecinos no se confundan. */
const RAMPA_GRUPOS = ["#8b7cf6", "#60a5fa", "#e5b769", "#2dd4bf", "#c4b5fd", "#38bdf8", "#f5b84a", "#818cf8", "#22d3ee"];
const GRIS_CAJA = "#94a3b8";

const mez = (a: Rgb, b: Rgb, t: number) => a.map((v, i) => v + (b[i] - v) * t) as Rgb;
const rgb = (c: Rgb, a = 1) => `rgba(${c.map(Math.round).join(",")},${a})`;
const lim = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const frenar = (p: number) => 1 - (1 - p) ** 4;
const TAU = Math.PI * 2;

/** Lo que tarda en fundirse la gota, en separarse y en soltarse el ultimo cuello. */
const FUNDIR_MS = 430;
const SOLTAR_MS = 260;
/** Las burbujas flotan un rato tras cada gesto y luego se paran: no gasta bateria. */
const FLOTAR_MS = 14000;

type Bola = {
  x: number; y: number; r: number;
  vx: number; vy: number; vr: number;
  tx: number; ty: number; tr: number;
  /** Desde cuando se mueve hacia su destino: escalona la salida. */
  desde: number;
  /** El desplazamiento de flotar, aparte del sitio. */
  fx: number; fy: number;
  cogida: boolean;
  esc: number;
};

type Gota = {
  /** La clave del grupo; null si es la gota comun o una que se va. */
  clave: string | null;
  comun: boolean;
  semilla: number;
  x: number; y: number; R: number;
  vx: number; vy: number; vR: number;
  tx: number; ty: number; tR: number;
  a: number; ta: number;
  gris: number; tgris: number;
  luz: number; tluz: number;
  halo: number; thalo: number;
  /** Vaiven de gelatina: cuanto, por donde va y hacia donde. */
  onda: number; fase: number; giro: number;
  color: Rgb;
  px: number; py: number;
  cuerpo: Rgb; borde: Rgb;
  peso: number;
  nace: number;
  boton: HTMLButtonElement | null;
  texto: string;
  muere: boolean;
};

export type Datos = {
  pesos: number[];
  grupos: Record<Exclude<Vista, "position">, Grupo[]>;
  /** El color del anillo de cada burbuja en Position. */
  colores: string[];
};

type Piezas = {
  lienzo: HTMLElement;
  cristal: HTMLCanvasElement;
  etiquetas: HTMLElement;
  /** Avisa de que grupo queda abierto (o ninguno). */
  alAbrir: (clave: string | null) => void;
};

export class MotorBurbujas {
  private bolas: Bola[] = [];
  private els: (HTMLElement | null)[] = [];
  private gotas: Gota[] = [];
  private ondas: { x: number; y: number; R: number; t: number; c: Rgb }[] = [];
  private datos: Datos;
  private vista: Vista = "position";
  private abierto: string | null = null;
  private base: Disco[] = [];
  private cx: CanvasRenderingContext2D | null;
  private ancho = 0;
  private raf = 0;
  private antes = 0;
  private visto = true;
  private ultimo = 0;
  private flota = 0;
  /** Lo pegajoso del cristal: 1 al separarse, 0 en reposo. */
  private pega = 0;
  private tpega = 0;
  /** Mientras la gota esta entera, los datos nuevos esperan. */
  private fundiendo = false;
  private empuja = false;
  private sucio = false;
  private relojes = new Set<ReturnType<typeof setTimeout>>();
  private quieto: boolean;
  private ro: ResizeObserver;
  private io: IntersectionObserver;

  constructor(
    private p: Piezas,
    els: (HTMLElement | null)[],
    datos: Datos,
  ) {
    this.quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.cx = p.cristal.getContext("2d");
    this.els = els;
    this.datos = datos;
    this.bolas = colocarBurbujas(datos.pesos).map((s) => ({
      ...s, vx: 0, vy: 0, vr: 0, tx: s.x, ty: s.y, tr: s.r, desde: 0, fx: 0, fy: 0, cogida: false, esc: 1,
    }));
    this.medir();
    this.ro = new ResizeObserver(() => {
      if (Math.abs(p.lienzo.clientWidth - this.ancho) < 1 || p.lienzo.clientWidth === 0) return;
      this.medir();
      // Los nombres van en px: con otro ancho, otra colocacion. Sin animar.
      this.recolocar();
      this.clavar();
    });
    this.ro.observe(p.lienzo);
    this.io = new IntersectionObserver((e) => {
      this.visto = e[e.length - 1].isIntersecting;
      if (this.visto) this.arrancar();
    });
    this.io.observe(p.lienzo);
    this.arrancar();
  }

  destruir() {
    this.parar();
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.io.disconnect();
    this.p.etiquetas.replaceChildren();
  }

  /* ── Lo que se le puede pedir ──────────────────────────── */

  /** Los precios mueven los pesos: cada cosa se desliza a su sitio nuevo, sin fundirse. */
  actualizar(datos: Datos) {
    this.datos = datos;
    if (this.fundiendo) return;
    this.recolocar();
    this.arrancar(false);
  }

  ver(vista: Vista) {
    if (vista === this.vista) {
      if (this.abierto !== null) this.abrir(null);
      return;
    }
    const venia = this.vista;
    this.vista = vista;
    this.parar();
    this.empuja = false;
    this.marcarAbierto(null);
    if (this.quieto) {
      this.separar(null);
      this.clavar();
      return;
    }
    const comun = this.fundir(venia);
    this.arrancar();
    this.luego(() => {
      this.separar(comun);
      this.arrancar();
      if (this.vista === "position") {
        this.tpega = 0;
        return;
      }
      this.luego(() => {
        this.tpega = 0;
        this.luego(() => this.gotas.forEach((g) => !g.muere && (g.onda = Math.max(g.onda, 0.045))), 620);
      }, SOLTAR_MS);
    }, FUNDIR_MS);
  }

  abrir(clave: string | null) {
    if (this.vista === "position" || this.fundiendo) return;
    const cual = clave === this.abierto ? null : clave;
    this.pega = this.tpega = 0;
    this.marcarAbierto(cual);
    this.recolocar();
    const g = this.gotas.find((q) => q.clave === cual && !q.muere);
    if (cual !== null && g) {
      Object.assign(g, { onda: 0.05, fase: 1.2, giro: g.semilla });
      this.ondas.push({ x: g.tx, y: g.ty, R: g.tR, t: performance.now() + 170, c: mez(g.color, BLANCO, 0.4) });
    }
    if (this.quieto) this.clavar();
    else this.arrancar();
  }

  /** Coger una burbuja, solo en Position. Devuelve false si ahora no se puede. */
  coger(i: number): Burbuja | null {
    const b = this.bolas[i];
    if (!b || this.vista !== "position" || this.fundiendo) return null;
    b.x += b.fx;
    b.y += b.fy;
    b.fx = b.fy = 0;
    b.cogida = true;
    this.empuja = true;
    this.arrancar();
    return b;
  }

  mover(i: number, x: number, y: number) {
    const b = this.bolas[i];
    if (!b?.cogida) return;
    b.x = lim(x, b.r, W - b.r);
    b.y = lim(y, b.r, H - b.r);
    b.vx = b.vy = 0;
    this.arrancar();
  }

  soltar(i: number) {
    const b = this.bolas[i];
    if (!b?.cogida) return;
    b.cogida = false;
    this.arrancar();
  }

  /* ── Sitios ────────────────────────────────────────────── */

  private get grupos(): Grupo[] {
    return this.vista === "position" ? [] : this.datos.grupos[this.vista];
  }

  private medida() {
    return { W, H, u: W / (this.ancho || 360) };
  }

  private medir() {
    const c = this.p.cristal;
    this.ancho = this.p.lienzo.clientWidth;
    // Lienzo escondido (escritorio): sin tamaño no hay nada que pintar.
    if (!this.ancho || !this.cx) return;
    const d = Math.min(2.5, window.devicePixelRatio || 1);
    const k = (this.ancho / W) * d;
    c.width = Math.round((W + 2 * MARGEN) * k);
    c.height = Math.round((H + 2 * MARGEN) * k);
    this.cx.setTransform(k, 0, 0, k, MARGEN * k, MARGEN * k);
  }

  /** Pone los destinos de todo segun la vista, el grupo abierto y los pesos de ahora. */
  private recolocar(escalon = 0) {
    const t = performance.now();
    const { pesos } = this.datos;
    const destino: Burbuja[] = [];
    if (this.vista === "position") {
      colocarBurbujas(pesos).forEach((s, i) => (destino[i] = s));
      this.base = [];
    } else {
      const gs = this.grupos;
      if (this.abierto !== null && !gs.some((g) => g.clave === this.abierto)) this.marcarAbierto(null);
      this.base = colocarGrupos(gs, pesos, this.medida());
      const j = gs.findIndex((g) => g.clave === this.abierto);
      const ds = j >= 0 ? abrirGrupo(this.base, gs, pesos, j, this.medida()) : this.base;
      gs.forEach((g, i) => {
        const d = ds[i];
        g.miembros.forEach((m, k) => {
          const q = d.dentro[k];
          destino[m] = { x: d.x + q.x, y: d.y + q.y, r: q.r };
        });
        const gota = this.gotas.find((q) => q.clave === g.clave && !q.muere);
        if (gota) Object.assign(gota, { tx: d.x, ty: d.y, tR: d.R, peso: g.peso });
      });
    }
    this.bolas.forEach((b, i) => {
      const q = destino[i];
      if (q) Object.assign(b, { tx: q.x, ty: q.y, tr: q.r, desde: escalon ? t + i * escalon : 0 });
    });
    this.rotular();
  }

  /** La cinta con el nombre y el peso: en Position y en el grupo abierto. */
  private rotular() {
    const visible = (i: number) =>
      !this.fundiendo &&
      (this.vista === "position" ||
        this.grupos.some((g) => g.clave === this.abierto && g.miembros.includes(i)));
    this.els.forEach((el, i) => {
      const b = this.bolas[i];
      if (!el || !b) return;
      const g = this.grupos.findIndex((q) => q.miembros.includes(i));
      el.classList.toggle("m-burbuja-lab", visible(i));
      el.classList.toggle("m-burbuja-mini", b.tr < 113);
      el.classList.toggle("m-burbuja-no", this.abierto !== null && !visible(i));
      el.style.setProperty("--fs", letra(b.tr));
      if (!this.fundiendo) el.style.setProperty("--c", g < 0 ? this.datos.colores[i] : this.colorDe(g));
    });
  }

  private colorDe(g: number) {
    const gs = this.grupos;
    if (gs[g].clave === "Cash") return GRIS_CAJA;
    const antes = gs.slice(0, g).filter((q) => q.clave !== "Cash").length;
    return RAMPA_GRUPOS[antes % RAMPA_GRUPOS.length];
  }

  private marcarAbierto(clave: string | null) {
    if (clave !== this.abierto) {
      this.abierto = clave;
      this.p.alAbrir(clave);
    }
    for (const g of this.gotas) {
      if (g.muere || !g.boton) continue;
      const si = g.clave === clave;
      const no = clave !== null && !si;
      g.tluz = si ? 1 : 0;
      g.tgris = no ? 1 : 0;
      g.thalo = si ? 0.7 : no ? 0 : 0.32;
      g.boton.classList.toggle("m-grupo-si", si);
      g.boton.classList.toggle("m-grupo-no", no);
      g.boton.setAttribute("aria-expanded", String(si));
    }
  }

  /* ── La gota ───────────────────────────────────────────── */

  private gota(q: Partial<Gota>): Gota {
    return {
      clave: null, comun: false, semilla: 0, x: W / 2, y: H / 2, R: 0, vx: 0, vy: 0, vR: 0, tx: W / 2, ty: H / 2, tR: 0,
      a: 0, ta: 1, gris: 0, tgris: 0, luz: 0, tluz: 0, halo: 0, thalo: 0, onda: 0, fase: 0, giro: 0, color: BLANCO,
      px: 0, py: 0, cuerpo: FONDO, borde: FONDO, peso: 0, nace: 0, boton: null, texto: "", muere: false, ...q,
    };
  }

  private soltarBoton(g: Gota) {
    const b = g.boton;
    if (!b) return;
    g.boton = null;
    b.disabled = true;
    b.classList.remove("m-grupo-on");
    setTimeout(() => b.remove(), 260);
  }

  private fundir(venia: Vista): Gota {
    const t = performance.now();
    this.fundiendo = true;
    this.tpega = 1;
    this.pega = Math.max(this.pega, 0.6);
    const orden = this.bolas.map((_, i) => i).sort((a, b) => this.datos.pesos[b] - this.datos.pesos[a]);
    const z = racimo(orden.map((i) => this.datos.pesos[i]));
    const k = (0.32 * W) / z.R;
    const R = z.R * k + 24;
    for (const g of this.gotas) {
      this.soltarBoton(g);
      Object.assign(g, { clave: null, tx: W / 2, ty: H / 2, tR: g.R * 0.75, thalo: 0, tgris: 0, tluz: 0 });
    }
    let comun = this.gotas.find((g) => g.comun);
    if (!comun) {
      comun = this.gota({ comun: true, R: venia === "position" ? R * 1.45 : 50 });
      this.gotas.push(comun);
    }
    Object.assign(comun, { muere: false, ta: 1, tR: R, thalo: 0.1, onda: 0.05, giro: 1 });
    z.dentro.forEach((q, m) => {
      Object.assign(this.bolas[orden[m]], { tx: W / 2 + q.x * k, ty: H / 2 + q.y * k, tr: q.r * k, desde: t + m * 14 });
    });
    this.rotular();
    return comun;
  }

  private separar(comun: Gota | null) {
    const t = performance.now();
    const aPosition = this.vista === "position";
    this.fundiendo = false;
    for (const g of this.gotas) this.soltarBoton(g);
    if (comun && aPosition) {
      Object.assign(comun, { muere: true, ta: 0, a: 0.6, onda: 0.06, thalo: 0, tR: comun.tR * 1.3 });
      this.gotas = [comun];
    } else if (comun) {
      // Mengua hasta nada entre los grupos nuevos: es lo que los une al estirarse.
      Object.assign(comun, { muere: true, onda: 0, thalo: 0, tR: 0, vR: -8 });
      this.gotas = [comun];
    } else this.gotas = [];

    const gs = this.grupos;
    this.base = colocarGrupos(gs, this.datos.pesos, this.medida());
    gs.forEach((g, i) => {
      const d = this.base[i];
      const boton = document.createElement("button");
      boton.type = "button";
      boton.className = "m-grupo";
      boton.setAttribute("aria-label", `${g.nombre}, ${g.peso.toFixed(1)}% of portfolio`);
      boton.setAttribute("aria-expanded", "false");
      const peso = document.createElement("b");
      const nombre = document.createElement("span");
      nombre.textContent = g.nombre;
      boton.append(peso, nombre);
      boton.addEventListener("click", () => this.abrir(g.clave));
      this.p.etiquetas.append(boton);
      this.gotas.push(
        this.gota({
          clave: g.clave, semilla: i * 1.7, boton, color: hex(this.colorDe(i)), peso: g.peso, nace: t,
          x: W / 2 + (d.x - W / 2) * 0.12, y: H / 2 + (d.y - H / 2) * 0.12, R: d.R * 0.8,
          tx: d.x, ty: d.y, tR: d.R, a: 1, thalo: 0.32, fase: i,
        }),
      );
    });
    this.recolocar(aPosition ? 18 : 0);
  }

  /* ── El tiempo ─────────────────────────────────────────── */

  private luego(f: () => void, ms: number) {
    const id = setTimeout(() => {
      this.relojes.delete(id);
      f();
    }, ms);
    this.relojes.add(id);
  }

  private parar() {
    this.relojes.forEach(clearTimeout);
    this.relojes.clear();
    this.fundiendo = false;
  }

  /** `gesto` = lo ha pedido el usuario (o vuelve a verse): vuelve a flotar un rato. */
  private arrancar(gesto = true) {
    if (gesto) this.ultimo = performance.now();
    if (this.quieto) {
      this.clavar();
      return;
    }
    if (this.raf || !this.visto || !this.ancho) return;
    this.antes = performance.now();
    this.raf = requestAnimationFrame(this.paso);
  }

  /** Todo a su sitio de golpe: movimiento reducido o cambio de ancho. */
  private clavar() {
    const t = performance.now();
    this.gotas = this.gotas.filter((g) => !g.muere);
    this.ondas = [];
    this.pega = this.tpega = this.flota = 0;
    for (const g of this.gotas)
      Object.assign(g, { x: g.tx, y: g.ty, px: g.tx, py: g.ty, R: g.tR, vx: 0, vy: 0, vR: 0, a: g.ta, gris: g.tgris, luz: g.tluz, halo: g.thalo, onda: 0, nace: 0 });
    for (const b of this.bolas) {
      if (!b.cogida) Object.assign(b, { x: b.tx, y: b.ty });
      Object.assign(b, { r: b.tr, vx: 0, vy: 0, vr: 0, fx: 0, fy: 0, desde: 0 });
    }
    this.gotas.forEach((g) => this.ponerBoton(g, t));
    this.bolas.forEach((_, i) => this.ponerBola(i));
    this.pintar(t);
  }

  private flotar(semilla: number, t: number) {
    return [Math.sin(t * 0.0011 + semilla * 1.9) * 6.4 * this.flota, Math.cos(t * 0.0009 + semilla * 2.3) * 7.4 * this.flota];
  }

  private paso = (t: number) => {
    this.raf = 0;
    const n = lim(Math.round((t - this.antes) / 8), 1, 4);
    this.antes = t;
    let mov = 0;
    const flotando = t - this.ultimo < FLOTAR_MS;
    this.flota += ((flotando ? 1 : 0) - this.flota) * 0.012 * n;
    this.pega += (this.tpega - this.pega) * (this.tpega > this.pega ? 0.3 : 0.035 * n);

    this.gotas = this.gotas.filter((g) => !(g.muere && (g.a < 0.02 || (g.tR === 0 && g.R < 8))));
    for (const g of this.gotas) {
      for (let i = 0; i < n; i++) {
        g.vx = (g.vx + (g.tx - g.x) * 0.013) * 0.86;
        g.vy = (g.vy + (g.ty - g.y) * 0.013) * 0.86;
        g.vR = (g.vR + (g.tR - g.R) * 0.026) * 0.84;
        g.x += g.vx;
        g.y += g.vy;
        g.R = Math.max(0, g.R + g.vR);
      }
      const k = 1 - 0.965 ** n;
      g.a += (g.ta - g.a) * (g.muere ? 1 - 0.95 ** n : k);
      g.gris += (g.tgris - g.gris) * k;
      g.luz += (g.tluz - g.luz) * k;
      g.halo += (g.thalo - g.halo) * k;
      g.onda *= 0.985 ** n;
      g.fase += 0.035 * n;
      const [fx, fy] = g.comun ? [0, 0] : this.flotar(g.semilla, t);
      g.px = g.x + fx;
      g.py = g.y + fy;
      mov += Math.abs(g.tx - g.x) + Math.abs(g.ty - g.y) + Math.abs(g.tR - g.R) + (Math.abs(g.ta - g.a) + Math.abs(g.tgris - g.gris) + Math.abs(g.tluz - g.luz) + Math.abs(g.thalo - g.halo)) * 20 + g.onda * 100;
      if (t < g.nace + 1000) mov += 1;
    }

    this.bolas.forEach((b, i) => {
      if (t < b.desde) mov += 1;
      else
        for (let j = 0; j < n; j++) {
          b.vr = (b.vr + (b.tr - b.r) * 0.022) * 0.83;
          b.r += b.vr;
          if (b.cogida) continue;
          b.vx = (b.vx + (b.tx - b.x) * 0.022) * 0.83;
          b.vy = (b.vy + (b.ty - b.y) * 0.022) * 0.83;
          b.x += b.vx;
          b.y += b.vy;
        }
      // Dentro de un grupo flota con su cristal; suelta, por su cuenta.
      const g = this.grupos.findIndex((q) => q.miembros.includes(i));
      const [fx, fy] = b.cogida || this.fundiendo ? [0, 0] : this.flotar(g >= 0 ? g * 1.7 : i + 3, t);
      b.fx += (fx - b.fx) * 0.08 * n;
      b.fy += (fy - b.fy) * 0.08 * n;
      b.esc += ((b.cogida ? 1.06 : 1) - b.esc) * 0.12 * n;
      mov += Math.abs(b.tx - b.x) + Math.abs(b.ty - b.y) + Math.abs(b.tr - b.r) + Math.abs(b.vx) + Math.abs(b.vy) + Math.abs(b.fx) + Math.abs(b.fy) + Math.abs(b.esc - 1) * 50;
    });
    if (this.empuja) this.chocar();

    this.gotas.forEach((g) => this.ponerBoton(g, t));
    this.bolas.forEach((_, i) => this.ponerBola(i));
    this.pintar(t);

    const sigue = flotando || mov > 0.8 || this.flota > 0.01 || this.pega > 0.01 || this.fundiendo || this.ondas.length > 0 || this.bolas.some((b) => b.cogida);
    if (sigue && this.visto) this.raf = requestAnimationFrame(this.paso);
  };

  /** Nadie se pisa; la que se lleva empuja y no se deja empujar. */
  private chocar() {
    const bs = this.bolas;
    let vivo = bs.some((b) => b.cogida);
    for (let n = 0; n < 3; n++) {
      for (let i = 0; i < bs.length; i++)
        for (let j = i + 1; j < bs.length; j++) {
          const a = bs[i];
          const c = bs[j];
          const dx = c.x - a.x;
          const dy = c.y - a.y;
          const d = Math.hypot(dx, dy) || 0.01;
          const sobra = a.r + c.r + 8 - d;
          if (sobra <= 0) continue;
          const pa = a.cogida ? 0 : c.cogida ? 1 : 0.5;
          a.x -= (dx / d) * sobra * pa;
          a.y -= (dy / d) * sobra * pa;
          c.x += (dx / d) * sobra * (1 - pa);
          c.y += (dy / d) * sobra * (1 - pa);
        }
      for (const b of bs) {
        b.x = lim(b.x, b.r, W - b.r);
        b.y = lim(b.y, b.r, H - b.r);
      }
    }
    vivo ||= bs.some((b) => Math.abs(b.tx - b.x) + Math.abs(b.ty - b.y) > 2);
    if (!vivo) this.empuja = false;
  }

  /* ── Pintar ────────────────────────────────────────────── */

  private ponerBola(i: number) {
    const el = this.els[i];
    const b = this.bolas[i];
    if (!el || !b) return;
    const r = Math.max(1, b.r * b.esc);
    el.style.width = `${(r / 5).toFixed(3)}cqw`;
    el.style.transform = `translate(${((b.x + b.fx - r) / 10).toFixed(3)}cqw, ${((b.y + b.fy - r) / 10).toFixed(3)}cqw)`;
  }

  private ponerBoton(g: Gota, t: number) {
    if (!g.boton) return;
    const u = W / (this.ancho || 360);
    const w = Math.max(2 * g.R, 44 * u);
    const s = g.boton.style;
    s.width = `${(w / 10).toFixed(3)}cqw`;
    s.height = `${((2 * g.R + (ALTO_ETIQUETA - 2) * u) / 10).toFixed(3)}cqw`;
    const [fx, fy] = this.flotar(g.semilla, t);
    s.transform = `translate(${((g.x + fx - w / 2) / 10).toFixed(3)}cqw, ${((g.y + fy - g.R) / 10).toFixed(3)}cqw)`;
    // El porcentaje cuenta desde cero, una vez, al nacer el grupo.
    const txt = `${(g.peso * (this.quieto ? 1 : frenar(lim((t - g.nace) / 900)))).toFixed(1)}%`;
    if (txt !== g.texto) {
      g.texto = txt;
      g.boton.firstElementChild!.textContent = txt;
    }
    if (this.quieto || t > g.nace + 280) g.boton.classList.add("m-grupo-on");
  }

  private forma(g: Gota, extra = 0) {
    const cx = this.cx!;
    cx.beginPath();
    if (g.onda < 0.004) {
      cx.arc(g.px, g.py, Math.max(0, g.R + extra), 0, TAU);
      return;
    }
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * TAU;
      const r = g.R * (1 + g.onda * Math.sin(g.fase) * Math.cos(2 * a + g.giro) + g.onda * 0.5 * Math.cos(g.fase * 1.4) * Math.cos(3 * a)) + extra;
      if (i === 0) cx.moveTo(g.px + Math.cos(a) * r, g.py + Math.sin(a) * r);
      else cx.lineTo(g.px + Math.cos(a) * r, g.py + Math.sin(a) * r);
    }
    cx.closePath();
  }

  private pintar(t: number) {
    const cx = this.cx;
    if (!cx || !this.ancho) return;
    const vis = this.gotas.filter((g) => g.a > 0.01 && g.R > 3);
    if (vis.length === 0 && this.ondas.length === 0 && !this.sucio) return;
    cx.clearRect(-MARGEN, -MARGEN, W + 2 * MARGEN, H + 2 * MARGEN);
    this.sucio = vis.length > 0 || this.ondas.length > 0;
    const u = W / this.ancho;

    this.ondas = this.ondas.filter((o) => t < o.t + 620);
    for (const o of this.ondas) {
      const q = (t - o.t) / 620;
      if (q < 0) continue;
      cx.beginPath();
      cx.arc(o.x, o.y, o.R * (1 + 0.14 * frenar(q)), 0, TAU);
      cx.lineWidth = 2.5 * u * (1 - q);
      cx.strokeStyle = rgb(o.c, 0.6 * (1 - q));
      cx.stroke();
    }

    // Opaco sobre el fondo: primero todos los bordes y encima los cuerpos. Asi dos
    // gotas que se tocan se ven como una sola, sin costura en medio.
    for (const g of vis) {
      const c = mez(g.color, APAGADO, g.gris);
      g.cuerpo = mez(FONDO, mez(BLANCO, c, 0.85), (0.24 + 0.1 * g.luz) * g.a);
      g.borde = mez(FONDO, mez(BLANCO, c, 0.8), 0.72 * g.a * (1 - 0.5 * g.gris) + 0.28 * g.luz * g.a);
      if (g.halo < 0.02) continue;
      const r = g.R * 1.3;
      const f = cx.createRadialGradient(g.px, g.py, g.R * 0.92, g.px, g.py, r);
      f.addColorStop(0, rgb(g.color, 0.4 * g.halo * g.a));
      f.addColorStop(1, rgb(g.color, 0));
      cx.fillStyle = f;
      cx.beginPath();
      cx.arc(g.px, g.py, r, 0, TAU);
      cx.fill();
    }
    const cuellos: Cuello[] = [];
    if (this.pega > 0.01)
      for (let i = 0; i < vis.length; i++)
        for (let j = i + 1; j < vis.length; j++) {
          const c = cuello(vis[i], vis[j], 70 * u * this.pega);
          if (c) cuellos.push(c);
        }
    const degradado = (c: Cuello, q: "cuerpo" | "borde") => {
      const f = cx.createLinearGradient(...c.p[0], ...c.p[2]);
      f.addColorStop(0, rgb(c.a[q]));
      f.addColorStop(1, rgb(c.b[q]));
      return f;
    };
    for (const c of cuellos) {
      trazar(cx, c);
      cx.lineWidth = 3 * u;
      cx.strokeStyle = degradado(c, "borde");
      cx.stroke();
    }
    for (const g of vis) {
      this.forma(g);
      cx.lineWidth = (3 + 1.5 * g.luz) * u;
      cx.strokeStyle = rgb(g.borde);
      cx.stroke();
    }
    for (const g of vis) {
      this.forma(g);
      cx.fillStyle = rgb(g.cuerpo);
      cx.fill();
    }
    for (const c of cuellos) {
      trazar(cx, c);
      cx.fillStyle = degradado(c, "cuerpo");
      cx.fill();
    }
    for (const g of vis) {
      const x = g.px - g.R * 0.25;
      const y = g.py - g.R * 0.7;
      const f = cx.createRadialGradient(x, y, 0, x, y, g.R * 1.2);
      f.addColorStop(0, `rgba(255,255,255,${0.15 * g.a})`);
      f.addColorStop(1, "rgba(255,255,255,0)");
      this.forma(g, -u);
      cx.fillStyle = f;
      cx.fill();
    }
    cx.save();
    cx.globalCompositeOperation = "destination-in";
    cx.fillStyle = `rgba(0,0,0,${CRISTAL})`;
    cx.fillRect(-MARGEN, -MARGEN, W + 2 * MARGEN, H + 2 * MARGEN);
    cx.restore();
  }
}

/** El cuerpo de la letra de la cinta, segun el radio. */
export const letra = (r: number) => `clamp(9.5px, ${(r * 0.019).toFixed(2)}cqw, 13px)`;

type Punto = [number, number];
type Cuello = { a: Gota; b: Gota; p: Punto[]; h: Punto[] };

/** El cuello entre dos gotas cercanas, tangente a las dos; null si ya se ha roto. */
function cuello(a: Gota, b: Gota, alcance: number): Cuello | null {
  const d = Math.hypot(b.px - a.px, b.py - a.py);
  if (a.R < 10 || b.R < 10 || d > a.R + b.R + alcance || d <= Math.abs(a.R - b.R) + 1.5) return null;
  // Mas fino cuanto mas separadas, hasta cero justo al romperse.
  const v = 0.52 * (1 - lim((d - a.R - b.R) / (alcance + 0.01)));
  if (v < 0.02) return null;
  let u1 = 0;
  let u2 = 0;
  if (d < a.R + b.R) {
    u1 = Math.acos(lim((a.R * a.R + d * d - b.R * b.R) / (2 * a.R * d), -1, 1));
    u2 = Math.acos(lim((b.R * b.R + d * d - a.R * a.R) / (2 * b.R * d), -1, 1));
  }
  const g = Math.atan2(b.py - a.py, b.px - a.px);
  const s = Math.acos(lim((a.R - b.R) / d, -1, 1));
  const A = [
    g + u1 + (s - u1) * v,
    g - u1 - (s - u1) * v,
    g + Math.PI - u2 - (Math.PI - u2 - s) * v,
    g - Math.PI + u2 + (Math.PI - u2 - s) * v,
  ];
  const en = (x: number, y: number, r: number, t: number): Punto => [x + Math.cos(t) * r, y + Math.sin(t) * r];
  const p = [en(a.px, a.py, a.R, A[0]), en(a.px, a.py, a.R, A[1]), en(b.px, b.py, b.R, A[2]), en(b.px, b.py, b.R, A[3])];
  const suma = a.R + b.R;
  const l = Math.min(v * 2.4, Math.hypot(p[0][0] - p[2][0], p[0][1] - p[2][1]) / suma) * Math.min(1, (d * 2) / suma);
  const q = Math.PI / 2;
  return {
    a, b, p,
    h: [en(...p[0], a.R * l, A[0] - q), en(...p[1], a.R * l, A[1] + q), en(...p[2], b.R * l, A[2] + q), en(...p[3], b.R * l, A[3] - q)],
  };
}

function trazar(cx: CanvasRenderingContext2D, { p, h }: Cuello) {
  cx.beginPath();
  cx.moveTo(...p[0]);
  cx.bezierCurveTo(...h[0], ...h[2], ...p[2]);
  cx.lineTo(...p[3]);
  cx.bezierCurveTo(...h[3], ...h[1], ...p[1]);
  cx.closePath();
}
