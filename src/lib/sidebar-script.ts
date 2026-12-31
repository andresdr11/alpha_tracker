/**
 * Clave de localStorage con la preferencia del menu y el script que va en el `<head>` y
 * la pasa a un atributo de `<html>` ANTES del primer pintado. El menu va PLEGADO por
 * defecto: solo se guarda (y se aplica) cuando el usuario lo DESPLIEGA ("1").
 *
 * Es un modulo aparte (sin "use client") porque el layout, que es de servidor, tiene
 * que leer el texto del script: una constante exportada desde un modulo de cliente
 * llega al servidor como referencia, no como cadena.
 */
export const CLAVE_SIDEBAR = "alpha.sidebar.desplegada";

export const SCRIPT_SIDEBAR = `try{if(localStorage.getItem("${CLAVE_SIDEBAR}")==="1")document.documentElement.dataset.sidebar="desplegada"}catch(e){}`;
