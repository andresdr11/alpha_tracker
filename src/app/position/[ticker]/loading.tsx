/**
 * Lo que se ve al instante al abrir una ficha. Next precarga este esqueleto con
 * cada fila de la tabla de posiciones (`prefetch` por defecto en una ruta
 * dinamica), asi que el clic responde sin esperar al servidor: la forma de la
 * pagina primero, los datos en cuanto llegan.
 */
function Bloque({ className }: { className: string }) {
  return <div className={`esqueleto rounded-[var(--radius-sm)] ${className}`} />;
}

export default function Cargando() {
  return (
    <>
    {/* La vista movil: la cabecera y la cifra en su sitio, con el cielo detras. */}
    <div className="m-ficha md:hidden" aria-busy="true">
      <div className="m-ficha-cabeza">
        <span className="m-redondo m-vidrio" />
      </div>
      <div className="m-heroe flex flex-col items-center">
        <Bloque className="h-[21px] w-32" />
        <Bloque className="mt-2 h-[50px] w-52" />
        <Bloque className="mt-3 h-[18px] w-40" />
      </div>
    </div>
    <main className="max-md:hidden mx-auto w-full max-w-6xl px-4 pb-24 pt-6 md:px-8" aria-busy="true">
      <Bloque className="mb-6 h-4 w-28" />
      <div className="mb-6 flex items-center gap-3.5">
        <Bloque className="h-11 w-11" />
        <div className="flex flex-col gap-2">
          <Bloque className="h-5 w-56" />
          <Bloque className="h-3.5 w-40" />
        </div>
      </div>
      <div className="flex flex-col gap-5">
        <div className="card grid grid-cols-2 gap-6 px-6 py-5 sm:grid-cols-3 lg:grid-cols-6">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="flex flex-col items-center gap-2">
              <Bloque className="h-3 w-16" />
              <Bloque className="h-6 w-24" />
              <Bloque className="h-3 w-14" />
            </div>
          ))}
        </div>
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="card flex flex-col gap-4 px-6 pb-5 pt-[22px]">
            <Bloque className="h-10 w-48" />
            <Bloque className="h-4 w-64" />
            <Bloque className="h-[300px] w-full" />
          </div>
          <div className="flex flex-col gap-5">
            <Bloque className="card h-48 w-full" />
            <Bloque className="card h-64 w-full" />
          </div>
        </div>
      </div>
    </main>
    </>
  );
}
