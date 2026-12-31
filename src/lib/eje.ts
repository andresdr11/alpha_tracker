/**
 * Las horas del eje del 1D.
 *
 * El grafico coloca los puntos por su POSICION en la serie, no por su hora, asi
 * que cada marca va en el indice del primer punto de esa hora. Horas redondas en
 * la zona de quien mira (como el tooltip), con un paso que deje 3-5 marcas, y la
 * apertura de Nueva York aparte y destacada: con acciones americanas en cartera
 * es casi siempre donde cambia el dia. Las horas que caerian pegadas a ella se
 * quitan para que no se monten.
 *
 * Pura: la zona se pasa (por defecto, la del navegador) y las pruebas la fijan.
 */

export type MarcaEje = { i: number; label: string; fuerte?: boolean };

const fmt = new Map<string, Intl.DateTimeFormat>();
function partes(ms: number, tz: string | undefined): { dia: string; h: number; m: number } {
  const k = tz ?? "";
  let f = fmt.get(k);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    fmt.set(k, f);
  }
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { dia: `${p.year}-${p.month}-${p.day}`, h: Number(p.hour), m: Number(p.minute) };
}

const hhmm = (h: number, m: number) => `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;

export function ejeHoras(fechas: string[], tz?: string): MarcaEje[] {
  if (fechas.length < 2 || !fechas.every((d) => d.includes("T"))) return [];
  const ms = fechas.map((d) => Date.parse(d));
  if (ms.some((t) => !Number.isFinite(t))) return [];
  const n = fechas.length;
  const horas = (ms[n - 1] - ms[0]) / 3_600_000;
  if (horas < 1) return [];
  const paso = horas <= 4 ? 1 : horas <= 9 ? 2 : horas <= 14 ? 3 : 4;

  // Apertura de Nueva York: el primer punto en o tras las 9:30 de alla, si cae
  // dentro (no en el primer punto: ahi no "cambia" nada).
  let ny: MarcaEje | null = null;
  for (let i = 1; i < n; i++) {
    const a = partes(ms[i], "America/New_York");
    const b = partes(ms[i - 1], "America/New_York");
    const min = a.h * 60 + a.m;
    const minPrev = b.dia === a.dia ? b.h * 60 + b.m : -1;
    if (min >= 570 && minPrev < 570 && min < 600) {
      const loc = partes(ms[i], tz);
      ny = { i, label: hhmm(loc.h, loc.m), fuerte: true };
      break;
    }
  }

  const marcas: MarcaEje[] = [];
  const minimo = Math.max(1, Math.round(n * 0.09)); // separacion minima entre etiquetas
  for (let i = 1; i < n; i++) {
    const a = partes(ms[i], tz);
    const b = partes(ms[i - 1], tz);
    if (a.h === b.h && a.dia === b.dia) continue;
    if (a.h % paso !== 0) continue;
    if (ny && Math.abs(ny.i - i) < minimo) continue;
    if (i < minimo / 2 || i > n - 1 - minimo / 2) continue; // pegada a un borde
    const prev = marcas[marcas.length - 1];
    if (prev && i - prev.i < minimo) continue;
    marcas.push({ i, label: hhmm(a.h, 0) });
  }
  if (ny) marcas.push(ny);
  return marcas.sort((x, y) => x.i - y.i);
}
