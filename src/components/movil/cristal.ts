import type { Luz, Rgb } from "@/lib/cielo";
import { RADIO } from "@/lib/horizonte";

/**
 * El planeta y el cristal de la vista movil (decision 0013), en UN solo dibujo de WebGL.
 *
 * Un lienzo detras de toda la pagina pinta el fondo (cielo, estrellas, borde encendido,
 * nubes y ciudades) y, donde hay un boton o una tarjeta de cristal, el mismo fondo doblado
 * por los bordes, como lo dobla una lente. Los reflejos del canto son CSS (`orbita.css`).
 *
 * Solo dibuja cuando algo se mueve (`despertar`): quieto no gasta bateria.
 */

/** Lo que cabe a la vez en pantalla. Una pieza de mas no se rompe: sale sin doblar el fondo. */
const MAX = 18;
/** Por encima de esto el ojo no lo nota y el movil si. */
const DENSIDAD = 1.75;

export type Pieza = { x: number; y: number; w: number; h: number; radio: number; boton: boolean; opacidad: number };

const VERTICE = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";

const FRAGMENTO = `precision highp float;
uniform vec2 R;            // tamaño en px de CSS
uniform float D,L,S,alto,dia,sol; // densidad, giro del sol, fuerza de la lente, y del horizonte
uniform vec3 h1,h2;
uniform vec4 r[${MAX}];    // x, y, ancho, alto
uniform vec3 q[${MAX}];    // radio, 1 si es boton, opacidad
float hash(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.345);return fract(p.x*p.y);}
float ruido(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
// El fondo en p. s: 0 a la vista, 1 tras un boton, 2 tras una tarjeta (sin el destello, que
// doblado en una esquina parecia una mancha).
vec3 fondo(vec2 p,float s){
 float rad=R.x*${RADIO.toFixed(1)};vec2 c=vec2(R.x*.5,alto+rad);
 float bo=length(p-c)-rad,d=max(bo,0.);vec2 v=normalize(p-c);
 float m=.22+.78*pow(max(0.,dot(v,normalize(vec2(sin(L),-cos(L)*1.2)))),2.2);
 float aire=mix(.42,1.12,smoothstep(0.,.55,dia)),noche=1.-smoothstep(0.,.7,dia);
 // La tierra: oscura, con el borde encendido por dentro.
 vec3 t=vec3(.008,.01,.016)+mix(h1,vec3(1.),.6)*exp(min(bo,0.)/3.)*m*.9+h1*exp(min(bo,0.)/46.)*.42*m+h2*exp(min(bo,0.)/230.)*.30*m;
 t*=mix(.5,1.,smoothstep(0.,.5,dia));
 // El cielo.
 vec3 k=mix(vec3(.012,.014,.022),vec3(.03,.034,.05),smoothstep(0.,1.,p.y/R.y));
 k+=(h1*exp(-d/92.)*.62+h1*exp(-d/22.)*.9)*m*aire+mix(h1,vec3(1.),.75)*exp(-d/mix(5.,9.,min(s,1.)))*1.15*m*(s>1.5?.12:1.)*mix(.7,1.,aire)+h2*exp(-d/260.)*.34*dia*dia;
 if(s<.5){
  if(bo>0.){ // estrellas
   vec2 g=floor(p/38.);float a=hash(g);vec2 o=(vec2(hash(g+3.1),hash(g+7.7))-.5)*26.;
   k+=vec3(.8,.87,1.)*step(.68,a)*smoothstep(1.3,.2,length(p-(g+.5)*38.-o))*(.25+a*.5)*mix(1.7,.35,smoothstep(0.,1.,dia))*smoothstep(0.,60.,d)*smoothstep(R.y*.5,R.y*.34,p.y);
  }else{ // nubes de dia, ciudades de noche
   vec2 g=vec2(atan(v.x,-v.y)*rad,bo);float n=ruido(g/vec2(74.,13.))*.6+ruido(g/vec2(27.,6.))*.4;
   t*=mix(1.,.55+.95*n,smoothstep(0.,-16.,bo));
   t+=(mix(h1,h2,.4)*.5+vec3(.42)*smoothstep(.42,.8,n))*dia*dia*.62*exp(bo/210.);
   vec2 ce=floor(g/3.4);float zona=smoothstep(.52,.8,ruido(g/vec2(58.,46.)+9.));
   t+=mix(h1,vec3(1.,.74,.38),mix(.55,.9,noche))*mix(.15,2.6,noche)*step(mix(.86,.72,noche),hash(ce))*zona
     *(.35+hash(ce+2.)*1.1)*smoothstep(1.35,.25,length(fract(g/3.4)*3.4-1.7-(vec2(hash(ce+5.),hash(ce+9.))-.5)*1.7))
     *.42*smoothstep(-24.,-70.,bo)*smoothstep(-300.,-80.,bo);
  }
 }
 k=mix(t,k,smoothstep(-1.1,1.1,bo));
 vec2 u=p-c-vec2(sin(L*.84),-cos(L*.84))*rad;float du=length(u);
 return k+sol*(s>1.5?.1:1.)*(mix(h1,vec3(1.),.85)*exp(-du/6.5)*1.25+h1*exp(-du/52.)*.55+mix(h1,vec3(1.),.5)*exp(-abs(u.y)/1.3)*exp(-abs(u.x)/64.)*.5);
}
void main(){
 vec2 p=vec2(gl_FragCoord.x,R.y*D-gl_FragCoord.y)/D;
 float som=0.,cerca=1e4;vec2 n=vec2(0.);vec3 z=vec3(0.);
 for(int i=0;i<${MAX};i++){if(q[i].x<=0.)continue;
  vec2 b=r[i].zw*.5,o=p-r[i].xy-b;float ra=min(q[i].x,min(b.x,b.y));vec2 e=abs(o)-b+ra;
  float sd=length(max(e,0.))+min(max(e.x,e.y),0.)-ra;
  if(sd<34.)som=max(som,exp(-max(sd-1.,0.)/11.)*.34*q[i].z);
  if(sd<cerca&&sd<1.){cerca=sd;vec2 g=e.x>0.&&e.y>0.?normalize(e):e.x>e.y?vec2(1.,0.):vec2(0.,1.);
   n=g*vec2(o.x<0.?-1.:1.,o.y<0.?-1.:1.);z=vec3(ra,q[i].y,q[i].z);}}
 vec3 k=fondo(p,0.)*(1.-som);
 if(cerca<1.){ // la lente: dobla mas cuanto mas cerca del canto, y cada color un poco distinto
  float e=min(z.x,mix(24.,20.,z.y)),t=clamp(1.+cerca/e,0.,1.),f=pow(t,2.6)*e*2.5*S,s=2.-z.y;
  vec3 g=vec3(fondo(p-n*f*.92,s).r,fondo(p-n*f,s).g,fondo(p-n*f*1.09,s).b);
  g=mix(g*.66+.034,g*1.12+.085,z.y);float lu=max(max(g.r,g.g),g.b);
  g*=mix(1./(1.+lu*.35),1./(1.+lu*.52),z.y);
  g+=pow(t,6.)*mix(.06,.14,z.y)*(.35+.65*abs(dot(n,vec2(.6,.8))));
  k=mix(k,g,z.z*clamp(.5-cerca,0.,1.));}
 k=k/(1.+max(max(k.r,k.g),k.b)*.16)*1.08;
 k+=(hash(gl_FragCoord.xy)-.5)/200.; // grano: sin el, los degradados oscuros salen a bandas
 gl_FragColor=vec4(pow(clamp(k,0.,1.),vec3(.92)),1.);
}`;

const UNIFORMES = ["R", "D", "L", "S", "alto", "dia", "sol", "h1", "h2", "r", "q"] as const;

export type Escena = {
  /** La luz a la que se va. */
  luz: () => Luz;
  /** La y del horizonte ahora mismo, en px de la ventana. */
  horizonte: (alto: number) => number;
  piezas: (alto: number) => Pieza[];
  scroll: () => number;
};

export type Cristal = { despertar: (ms?: number) => void; saltar: () => void; destruir: () => void };

/** null si el navegador no puede: entonces manda el fondo de CSS. */
export function crearCristal(lienzo: HTMLCanvasElement, escena: Escena, quieto: boolean): Cristal | null {
  const gl = lienzo.getContext("webgl", { alpha: false, antialias: false, powerPreference: "high-performance" });
  if (!gl) return null;
  const u = {} as Record<(typeof UNIFORMES)[number], WebGLUniformLocation | null>;

  const montar = () => {
    const pieza = (tipo: number, fuente: string) => {
      const s = gl.createShader(tipo)!;
      gl.shaderSource(s, fuente);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
      return s;
    };
    const pr = gl.createProgram()!;
    gl.attachShader(pr, pieza(gl.VERTEX_SHADER, VERTICE));
    gl.attachShader(pr, pieza(gl.FRAGMENT_SHADER, FRAGMENTO));
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr) ?? "programa");
    gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(pr, "a");
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    for (const n of UNIFORMES) u[n] = gl.getUniformLocation(pr, n);
  };
  try {
    montar();
  } catch {
    return null;
  }

  let W = 0;
  let H = 0;
  let D = 1;
  const medir = () => {
    W = lienzo.clientWidth;
    H = lienzo.clientHeight;
    if (!W || !H) return;
    D = Math.min(window.devicePixelRatio || 1, DENSIDAD);
    lienzo.width = Math.round(W * D);
    lienzo.height = Math.round(H * D);
    gl.viewport(0, 0, lienzo.width, lienzo.height);
  };

  const inicial = escena.luz();
  // Lo que se ve, que va hacia lo que se pide. El sol entra desde un lado al abrir.
  const v = { c1: [...inicial.c1] as Rgb, c2: [...inicial.c2] as Rgb, dia: inicial.dia, sol: inicial.sol, giro: -1.4 };
  // Al cambiar de pagina el horizonte no salta: guarda la distancia y la va soltando.
  let resto = 0;
  let yAntes: number | null = null;
  let hasta = 0;
  let raf = 0;
  let antes = 0;
  let scrollAntes = escena.scroll();
  let vel = 0;
  const rects = new Float32Array(MAX * 4);
  const datos = new Float32Array(MAX * 3);

  const pintar = (t: number) => {
    raf = 0;
    if (!W) medir();
    if (!W || document.hidden || gl.isContextLost()) return;
    const dt = Math.min(0.05, Math.max(0.001, (t - antes) / 1000));
    antes = t;
    const k = quieto ? 1 : 1 - Math.exp(-dt * 4.2);
    const m = escena.luz();
    let falta = 0;
    for (const n of ["dia", "sol", "giro"] as const) {
      v[n] += (m[n] - v[n]) * k;
      falta += Math.abs(m[n] - v[n]);
    }
    for (const n of ["c1", "c2"] as const)
      for (let i = 0; i < 3; i++) {
        v[n][i] += (m[n][i] - v[n][i]) * k;
        falta += Math.abs(m[n][i] - v[n][i]);
      }
    resto *= 1 - k;
    falta += Math.abs(resto) * 0.01;

    // Con la pagina a toda velocidad la lente se relaja: doblar el fondo ahi marea.
    const y = escena.scroll();
    vel += (Math.abs(y - scrollAntes) / dt - vel) * 0.35;
    scrollAntes = y;
    const alto = escena.horizonte(H) + resto;
    yAntes = alto;

    datos.fill(0);
    escena.piezas(H).slice(0, MAX).forEach((p, i) => {
      rects.set([p.x, p.y, p.w, p.h], i * 4);
      datos.set([p.radio, p.boton ? 1 : 0, p.opacidad], i * 3);
    });
    gl.uniform2f(u.R, W, H);
    gl.uniform1f(u.D, D);
    gl.uniform1f(u.L, v.giro + y * 0.0012);
    gl.uniform1f(u.S, 1 / (1 + (vel / 900) ** 2));
    gl.uniform1f(u.alto, alto);
    gl.uniform1f(u.dia, v.dia);
    gl.uniform1f(u.sol, v.sol);
    gl.uniform3fv(u.h1, v.c1);
    gl.uniform3fv(u.h2, v.c2);
    gl.uniform4fv(u.r, rects);
    gl.uniform3fv(u.q, datos);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (t < hasta || falta > 0.004 || vel > 8) raf = requestAnimationFrame(pintar);
  };
  const despertar = (ms = 80) => {
    hasta = Math.max(hasta, performance.now() + ms);
    raf ||= requestAnimationFrame(pintar);
  };

  const perdido = (e: Event) => e.preventDefault();
  const vuelto = () => {
    try {
      montar();
      medir();
      despertar(300);
    } catch {
      /* sin cristal: se queda el ultimo fotograma */
    }
  };
  lienzo.addEventListener("webglcontextlost", perdido);
  lienzo.addEventListener("webglcontextrestored", vuelto);
  const ro = new ResizeObserver(() => {
    medir();
    despertar(200);
  });
  ro.observe(lienzo);

  return {
    despertar,
    saltar() {
      if (yAntes !== null && !quieto) resto = yAntes - escena.horizonte(H);
      scrollAntes = escena.scroll();
      despertar(700);
    },
    destruir() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      lienzo.removeEventListener("webglcontextlost", perdido);
      lienzo.removeEventListener("webglcontextrestored", vuelto);
    },
  };
}
