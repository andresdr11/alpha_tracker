/**
 * Leer una tabla entera de Supabase en paginas, con las paginas EN PARALELO.
 *
 * Supabase corta un SELECT a 1.000 filas y no avisa, asi que lo que crece sin
 * limite se lee por paginas. Antes se pedian una detras de otra: dos viajes al
 * servidor seguidos para las transacciones y las velas intradia, y cada serie
 * diaria estaba a ~930 filas del tope — el dia que lo cruzara, la pagina se
 * haria un viaje mas lenta sin que nadie tocara nada.
 *
 * Se piden `paralelas` paginas a la vez; si todas vienen llenas, se sigue con las
 * siguientes. Las respuestas se concatenan en el orden de las paginas, asi que el
 * orden de la consulta se conserva. Una pagina de mas que viene vacia cuesta una
 * peticion minuscula; una pagina de menos cuesta un viaje entero.
 *
 * Sin dependencias: se prueba con Node a secas.
 */

export const PAGE_SIZE = 1000;

export async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  paralelas = 2,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += paralelas * PAGE_SIZE) {
    const lote = await Promise.all(
      Array.from({ length: paralelas }, (_, i) =>
        page(from + i * PAGE_SIZE, from + (i + 1) * PAGE_SIZE - 1),
      ),
    );
    for (const { data, error } of lote) {
      if (error) throw error;
      const rows = data ?? [];
      out.push(...rows);
      // Una pagina corta es la ultima; lo que venga despues esta vacio.
      if (rows.length < PAGE_SIZE) return out;
    }
  }
}
