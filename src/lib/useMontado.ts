"use client";

import { useEffect, useState } from "react";

/**
 * Falso en el servidor y en el primer pintado; verdadero un fotograma despues de
 * que la pagina se hidrata.
 *
 * Sirve para dar el pistoletazo de salida de las animaciones de entrada en el
 * MISMO instante: las de CSS (la linea que se dibuja) arrancan cuando el
 * navegador pinta el HTML del servidor, antes de que cargue el JavaScript, y las
 * cuentas de las cifras arrancan al hidratar. Sin un punto comun, la linea iba
 * por delante de los numeros.
 */
export function useMontado(): boolean {
  const [montado, setMontado] = useState(false);
  useEffect(() => {
    // Un fotograma despues, y desde un callback: el primer pintado ya se vio en
    // su estado de espera y el cambio entra limpio en el siguiente.
    const id = requestAnimationFrame(() => setMontado(true));
    return () => cancelAnimationFrame(id);
  }, []);
  return montado;
}
