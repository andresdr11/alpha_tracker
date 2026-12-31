-- El símbolo de Yahoo de cada posición.
--
-- El notebook ya lo resuelve (`valid_tickers`): EUNL.XGAT -> EUNL.DE,
-- BRK.B -> BRK-B, GDX.MI -> GDX.MI. Hasta ahora se lo quedaba.
--
-- La ruta /api/quotes lo necesita para pedir precios en vivo, y reimplementar
-- ese mapeo en TypeScript sería exactamente el error que prohíbe la decisión
-- 0001: dos resoluciones del mismo problema que acaban divergiendo, y el día
-- que difieran el precio en vivo y el histórico serían de instrumentos
-- distintos sin que nada avise.
alter table positions
  add column if not exists yf_symbol text;

comment on column positions.yf_symbol is
  'Símbolo en Yahoo Finance, resuelto por el notebook. Lo usa /api/quotes; NULL = esa posición no cotiza en vivo.';
