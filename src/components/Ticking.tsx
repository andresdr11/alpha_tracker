"use client";

import { useEffect, useRef, useState } from "react";

/** "+€1.234,56" -> 1234.56. Formato en-IE: "." agrupa, "," decimal. */
function parse(text: string): number | null {
  const m = text.match(/(-|−)?[\d.]+(,\d+)?/);
  if (!m) return null;
  const n = Number(m[0].replace(/[−-]/g, "").replace(/\./g, "").replace(",", "."));
  if (!Number.isFinite(n)) return null;
  return /^[−-]/.test(m[0]) ? -n : n;
}

/**
 * Una cifra que acusa el golpe cuando cambia.
 *
 * Destello verde o rojo según la dirección, y se apaga solo. No es lo mismo
 * que `useCountUp`, que rueda una vez al aparecer: aquí el número ya estaba en
 * pantalla y lo que hay que comunicar es que *acaba* de moverse y hacia dónde.
 *
 * El fondo se enciende de golpe y se apaga por transición, así que un precio
 * que se mueve cada minuto deja un latido y no una animación continua.
 */
export default function Ticking({
  text,
  className,
  style,
}: {
  text: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const [dir, setDir] = useState<"up" | "down" | null>(null);
  const prev = useRef(text);

  useEffect(() => {
    if (prev.current === text) return;
    const before = parse(prev.current);
    const after = parse(text);
    prev.current = text;
    if (before === null || after === null || before === after) return;

    setDir(after > before ? "up" : "down");
    const t = window.setTimeout(() => setDir(null), 700);
    return () => window.clearTimeout(t);
  }, [text]);

  return (
    <span className={`tick${dir ? ` tick--${dir}` : ""}${className ? ` ${className}` : ""}`} style={style}>
      {text}
    </span>
  );
}
