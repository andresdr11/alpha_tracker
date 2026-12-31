-- El logo, en una sola tabla.
--
-- `positions` tenía columnas `logo` y `logo_source` que duplicaban lo que ya
-- guarda `instrument_logos` — cuya propia migración (0005) dice, textualmente,
-- que "un logo es propiedad del INSTRUMENTO, no de la posición".
--
-- Dos sitios con el mismo dato coinciden por disciplina, no por construcción. Y
-- dejaron de coincidir: BE y OUST salían con logo en la tabla de posiciones y
-- con iniciales en la atribución, porque cada camino resolvía por su cuenta y
-- uno de los dos no pasaba el parámetro `provider_url` al resolver.
--
-- Ahora hay una sola resolución en el notebook, una sola tabla, y un solo
-- camino de lectura. No es que ahora coincidan: es que ya no pueden divergir.
alter table positions drop column if exists logo;
alter table positions drop column if exists logo_source;

-- La identidad canónica del instrumento, para que el día que dos brókers usen
-- tickers distintos para el mismo valor se resuelva UNA vez. Las filas siguen
-- siendo por ticker porque es como se buscan desde la interfaz, pero todas las
-- de un mismo instrumento salen de la misma llamada al resolver.
alter table instrument_logos
  add column if not exists instrument_id text;
alter table instrument_logos
  add column if not exists logo_domain text;

create index if not exists instrument_logos_instrument_idx
  on instrument_logos (user_id, instrument_id);
