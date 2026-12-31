import { type BolsaCerrada } from "@/lib/market";

/**
 * Una linea encima de los KPIs: "New York closed today · Market holiday".
 *
 * Explica los ceros de "Day +/-" en un festivo, que sin ella se leen como "no se
 * ha movido". Las bolsas salen de `bolsasCerradasHoy()`, el mismo dato que produce
 * los ceros: no puede haber ceros por festivo sin aviso, ni aviso sin ceros. No
 * lleva el nombre del festivo a proposito: Yahoo no lo da, y los calendarios de
 * festivos del pais no son los de la bolsa (Viernes Santo cierra la NYSE y no es
 * festivo federal).
 */
export default function AvisoFestivo({ bolsas }: { bolsas: BolsaCerrada[] }) {
  if (bolsas.length === 0) return null;
  const nombres = bolsas.map((b) => b.nombre);
  const titulo =
    nombres.length === 1
      ? nombres[0]
      : `${nombres.slice(0, -1).join(", ")} and ${nombres[nombres.length - 1]}`;
  return (
    <div
      role="status"
      className="enter-up flex items-center gap-2 px-1 text-[12px] leading-relaxed"
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-text-dim" aria-hidden />
      <span className="font-600 text-text">{titulo} closed today</span>
      <span className="text-text-dim">· Market holiday</span>
    </div>
  );
}
