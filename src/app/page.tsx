import { COOKIE_PRIVADO } from "@/lib/modo";
import { getDashboardData } from "@/lib/data";
import { cotizacionesIniciales } from "@/lib/quotes-server";
import { velasIniciales } from "@/lib/velas-server";
import { tiraInicial } from "@/lib/tira-server";
import Dashboard from "@/components/Dashboard";
import { SECCIONES } from "@/lib/rutas";
import { Suspense } from "react";
import { cookies, headers } from "next/headers";
import Arranque from "@/components/Arranque";
import { COOKIE_MODO } from "@/lib/modo";

export const dynamic = "force-dynamic";

type Parametros = Promise<{ account?: string; connected?: string; section?: string; ver?: string }>;

/**
 * Al ABRIR la app, el logo sale al instante (vista movil) y la cartera entera llega
 * detras, en el mismo viaje: se sigue pintando una sola vez y ya definitiva.
 *
 * Dentro de la app (cambiar de cartera, volver de una ficha) no: ahi se espera a tener
 * los datos, como siempre, con la pantalla anterior puesta. Un navegador dice que abre
 * un documento con `sec-fetch-dest`; las navegaciones de Next son peticiones sueltas
 * (`empty`). El Suspense esta en los dos casos para que el arbol sea el mismo y el
 * Dashboard conserve su estado.
 */
export default async function Home({ searchParams }: { searchParams: Parametros }) {
  const dentro = (await headers()).get("sec-fetch-dest") === "empty";
  return (
    <>
      {dentro ? null : <Arranque />}
      <Suspense fallback={null}>
        {dentro ? await Cartera({ searchParams }) : <Cartera searchParams={searchParams} />}
      </Suspense>
    </>
  );
}

async function Cartera({ searchParams }: { searchParams: Parametros }) {
  // La cartera viaja en la URL y no en un estado de React: asi el servidor
  // vuelve a renderizar con ella y no hace falta un segundo camino de datos en
  // el cliente. De paso la URL es compartible y el boton de atras funciona.
  const { account, connected, section, ver } = await searchParams;
  // La seccion con la que abrir (la paleta de comandos llega aqui desde otras
  // paginas). Se valida: es un texto de la URL.
  const initialTab = SECCIONES.find((s) => s === section);
  // Los datos y los precios en vivo se piden A LA VEZ y llegan juntos: el primer
  // pintado ya es el definitivo. Con los precios pedidos desde el navegador, la
  // pagina salia con el valor del ultimo sync y medio segundo despues se volvia a
  // dibujar con el de ahora (la linea dos veces, las cifras contando hacia un
  // numero que luego cambiaba). Los precios son una mejora, no una dependencia:
  // sin ellos a tiempo, `cotizacionesIniciales` devuelve null y todo funciona como
  // antes.
  // Y las velas del grafico de hoy, tambien: sin ellas el primer pintado usaba las
  // guardadas del sync y la curva cambiaba entera al llegar las de Yahoo.
  // Y la tira de indices del techo: sin ella a tiempo aparecia medio segundo despues y
  // empujaba toda la pagina hacia abajo.
  // Value o P&L, lo ultimo que se eligio en el movil. En una cookie y no en el
  // navegador para que el servidor ya pinte ese modo: sin salto al cargar.
  const modo = (await cookies()).get(COOKIE_MODO)?.value === "pnl" ? "pnl" : "value";
  const privado = (await cookies()).get(COOKIE_PRIVADO)?.value === "1";
  const [data, quotes, velas, tira] = await Promise.all([
    getDashboardData(account),
    cotizacionesIniciales(),
    velasIniciales(),
    tiraInicial(),
  ]);
  // Vuelve del portal del broker. Se lee aqui y no en el cliente porque
  // mirarlo desde un efecto obliga a escribir estado dentro del efecto, que en
  // React 19 dispara renders en cascada — y ademas el servidor ya lo tiene.
  return (
    <Dashboard
      data={data}
      initialQuotes={quotes}
      initialBars={velas}
      initialTira={tira}
      initialTab={initialTab}
      initialVerHoy={ver === "hoy"}
      initialModo={modo}
      initialPrivado={privado}
      recienConectado={connected === "1"}
    />
  );
}
