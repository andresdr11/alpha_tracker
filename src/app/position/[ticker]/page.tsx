import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { COOKIE_PRIVADO } from "@/lib/modo";
import { getPosicionData } from "@/lib/data";
import { cotizacionesIniciales } from "@/lib/quotes-server";
import { cargarHistorico } from "@/lib/historico-server";
import { tiraInicial } from "@/lib/tira-server";
import FichaPosicion from "@/components/position/FichaPosicion";

export const dynamic = "force-dynamic";

/**
 * La ficha de una posicion: su historico de precio completo con tus compras y
 * ventas encima, y lo que la cartera sabe de ella.
 *
 * Igual que la portada, los datos y los precios en vivo se piden A LA VEZ en el
 * servidor para que el primer pintado ya sea el definitivo. El historico va
 * despues porque necesita el simbolo de Yahoo, que viene con la posicion; tiene
 * cache de 15 minutos y `loading.tsx` cubre la espera.
 */
export default async function PosicionPage({
  params,
  searchParams,
}: {
  params: Promise<{ ticker: string }>;
  searchParams: Promise<{ account?: string }>;
}) {
  const [{ ticker: crudo }, { account }] = await Promise.all([params, searchParams]);
  let ticker = crudo;
  try {
    ticker = decodeURIComponent(crudo);
  } catch {
    /* ya venia decodificado */
  }

  const [enCuenta, quotes, tira] = await Promise.all([
    getPosicionData(ticker, account),
    cotizacionesIniciales(),
    tiraInicial(),
  ]);
  // Abierta desde una cartera que ya no la tiene (se vendio en esa cuenta, o el
  // enlace es viejo): se enseña en la vista agregada antes que un 404.
  const data = enCuenta ?? (account ? await getPosicionData(ticker) : null);
  if (!data) notFound();

  const historico = data.position.yf_symbol
    ? await cargarHistorico(data.position.yf_symbol, data.position.currency)
    : null;
  const privado = (await cookies()).get(COOKIE_PRIVADO)?.value === "1";
  return (
    <FichaPosicion
      data={data}
      historico={historico}
      initialQuotes={quotes}
      initialTira={tira}
      initialPrivado={privado}
    />
  );
}
