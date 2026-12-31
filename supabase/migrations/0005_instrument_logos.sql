-- Logos por instrumento, no por posición.
--
-- Antes el logo era una columna de `positions`, que solo tiene las posiciones
-- abiertas y se reemplaza entera en cada sync. Consecuencia: en cuanto
-- cerrabas una posición perdía el logo para siempre, y la atribución de
-- rentabilidad — que lista todo lo que has tenido alguna vez — mostraba las
-- iniciales de Tesla, Apple, el VanEck Junior y OHLA mientras las abiertas
-- salían con su logo.
--
-- Un logo es propiedad del INSTRUMENTO. Esta tabla se acumula en vez de
-- reemplazarse: una vez resuelto un ticker, se queda. Y el push solo escribe
-- filas con logo, así que un 404 transitorio del CDN no puede borrar uno que
-- ya funcionaba.
--
-- El resolver vive en el notebook y prueba una escalera de dominios derivados
-- del nombre del instrumento, verificando cada uno contra el CDN. Ver
-- docs/design-system.md.
create table if not exists instrument_logos (
  user_id     uuid        not null references auth.users(id) on delete cascade,
  ticker      text        not null,
  logo        text,
  logo_source text,
  updated_at  timestamptz not null default now(),
  primary key (user_id, ticker)
);

alter table instrument_logos enable row level security;

drop policy if exists "own logos" on instrument_logos;
create policy "own logos" on instrument_logos
  for select using (auth.uid() = user_id);

comment on table instrument_logos is
  'Logo por instrumento. Se acumula, nunca se reemplaza: sobrevive a que se cierre la posición.';
comment on column instrument_logos.logo_source is
  'Regla que lo resolvió: provider | name. Para auditar, no para pintar.';
