/**
 * Aviso para una seccion que el motor todavia no calcula por cuenta.
 *
 * Existe por una distincion que parece pedante y no lo es: **"esto es cero" y
 * "esto no lo tenemos" son cosas distintas, y solo una de las dos es un dato**.
 *
 * Un panel de dividendos a cero con Interactive Brokers seleccionado seria
 * correcto hoy por accidente —ninguna de sus posiciones reparte— y se
 * convertiria en mentira el dia que cobre el primero, sin que nada avisara.
 * Es la misma clase de silencio que dejo 3.250 EUR fuera del capital aportado
 * durante siete meses.
 *
 * Asi que mientras el calculo no exista por cartera, se dice.
 */
export default function SinDatoPorCuenta({
  titulo,
  detalle,
  cuenta,
}: {
  titulo: string;
  detalle: string;
  cuenta: string;
}) {
  return (
    <div className="card flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
      <div className="font-display text-[15px] font-600 text-text">{titulo}</div>
      <p className="max-w-md text-[13px] leading-relaxed text-text-muted">{detalle}</p>
      <p className="text-[12px] text-text-dim">
        Vuelve a <span className="font-600 text-text-muted">All accounts</span> para verlo
        completo, o consulta {cuenta} en las demás secciones.
      </p>
    </div>
  );
}
