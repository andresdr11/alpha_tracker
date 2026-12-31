-- Logo de cada posicion, y la regla que lo encontro.
--
-- Se guarda la IMAGEN (data URI), no una URL de un tercero. Tres razones:
-- el navegador no le cuenta a nadie que hay en la cartera, el logo llega en
-- el mismo JSON que la fila y no parpadea, y nada se rompe el dia que el CDN
-- de turno cambie de terminos o cierre.
--
-- logo_source no es decorativo: es la unica forma de auditar un logo raro.
--   'provider' - dominio de SnapTrade, aceptado porque se reconoce en el
--                nombre del instrumento
--   'issuer'   - gestora deducida del nombre del fondo (los ETF)
--   'none'     - no se resolvio; la UI pinta las iniciales del ticker
--
-- El resolver vive en la celda de KPIs del notebook. La regla que manda:
-- ante la duda, ningun logo. Uno equivocado miente, y eso cuesta mas que un
-- hueco. Ver docs/decisions/0009.
alter table positions
  add column if not exists logo text,
  add column if not exists logo_source text;

comment on column positions.logo is
  'Data URI de la imagen del logo, ya verificada. NULL cuando no se resolvio: la UI cae a las iniciales.';

comment on column positions.logo_source is
  'Regla que lo resolvio: provider | issuer | none. Para auditar, no para pintar.';
