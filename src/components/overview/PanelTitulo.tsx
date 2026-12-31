"use client";

export type Panel = "distribution" | "news";

const PANELES: { value: Panel; label: string }[] = [
  { value: "distribution", label: "Distribution" },
  { value: "news", label: "News" },
];

/**
 * El titulo de la columna de al lado del grafico, que es tambien su selector:
 * dos pestañas, "Distribution" y "News". La activa va en blanco con un subrayado
 * ambar (el mismo gesto que tenia la navegacion de arriba antes de pasar a la
 * izquierda); la otra, atenuada, se ilumina al pasar el raton. Sin el subrayado se
 * leian como dos titulos sueltos y no se notaba que eran pulsables. Las pestañas se
 * estiran a TODA la altura de la cabecera (`self-stretch`), asi el subrayado toca la
 * linea de debajo y el texto queda centrado, a la altura del interruptor de al lado. El control de
 * cada panel (Position/Sector) sigue a la derecha.
 */
export default function PanelTitulo({ value, onChange }: { value: Panel; onChange: (p: Panel) => void }) {
  return (
    <div role="tablist" aria-label="Panel" className="flex gap-5 self-stretch">
      {PANELES.map((p) => {
        const activa = value === p.value;
        return (
          <button
            key={p.value}
            type="button"
            role="tab"
            aria-selected={activa}
            onClick={() => onChange(p.value)}
            className={`relative flex items-center font-display text-lg font-600 transition-colors duration-150 focus-visible:outline-none focus-visible:text-text ${
              activa ? "text-text" : "cursor-pointer text-text-dim hover:text-text-muted"
            }`}
          >
            {p.label}
            <span
              aria-hidden
              className="absolute inset-x-0 -bottom-px h-0.5 origin-left rounded-full transition-transform duration-200"
              style={{
                background: "var(--alpha)",
                transform: activa ? "scaleX(1)" : "scaleX(0)",
                transitionTimingFunction: "var(--ease-enter)",
              }}
            />
          </button>
        );
      })}
    </div>
  );
}
