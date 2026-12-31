/**
 * El logo de un instrumento, con las iniciales del ticker debajo.
 *
 * Vive aquí y no dentro de la tabla de posiciones porque Orion usa el mismo
 * `.pt-avatar` en las dos listas donde aparece una posición — la tabla y la
 * atribución de rentabilidad (portfolio.html:843 y 5950). Dos copias del
 * mismo componente acaban divergiendo.
 */
/**
 * El logo que se enseña: el que resolvio el sync o, para los fondos propios de
 * MyInvestor (sin logo en ningun proveedor), el de la gestora.
 */
export function logoDe(logoSync: string | null, nombre?: string | null): string | null {
  return logoSync ?? (/^myinvestor/i.test(nombre ?? "") ? "/logos/myinvestor.png" : null);
}

export default function Avatar({
  ticker,
  logo: logoSync,
  nombre,
  size = 28,
}: {
  ticker: string;
  logo: string | null;
  /** Nombre del instrumento: solo para el logo por defecto de los fondos de MyInvestor. */
  nombre?: string | null;
  /** 28px en la tabla, que es donde se fijó; Orion usa 30. */
  size?: number;
}) {
  // Los fondos propios de MyInvestor no tienen logo en ningun proveedor: se les
  // pone el de la gestora (public/logos/myinvestor.png, el icono oficial de su
  // web). Solo si el sync no resolvio uno, y solo por el nombre del instrumento.
  const logo = logoDe(logoSync, nombre);
  const initials = ticker.replace(/[^A-Za-z0-9]/g, "").slice(0, 3).toUpperCase();
  return (
    <span
      className="grid shrink-0 place-items-center overflow-hidden rounded-[var(--radius-sm)] border border-border bg-surface-2"
      style={{ width: size, height: size }}
    >
      {logo ? (
        // El logo es un data URI resuelto durante el sync, así que ya está en
        // este HTML — sin petición y sin desvanecido que cubra una carga que
        // no ocurre. Una versión anterior se desvanecía en `onLoad` y se
        // quedaba invisible: el navegador decodifica una imagen en línea
        // antes de que React enganche los handlers.
        //
        // <img> a secas a propósito: next/image cobraría el optimizador de
        // Vercel por redimensionar un icono de 28px que ya viene incrustado.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logo} alt="" className="h-full w-full object-cover" />
      ) : (
        <span
          className="font-700 tracking-[0.02em] text-text-dim"
          style={{ fontSize: Math.max(8, Math.round(size * 0.32)) }}
        >
          {initials}
        </span>
      )}
    </span>
  );
}
