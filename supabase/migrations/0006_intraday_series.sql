-- Serie intradía, para los rangos 1D y 1W.
--
-- `daily_series` tiene la PK en (user_id, series, date) y guarda un cierre por
-- jornada, así que no puede sostener un 1D: sería un único punto. Esta tabla
-- es la misma forma con `ts` en lugar de `date`.
--
-- El notebook la reconstruye entera en cada sync a partir de las velas de 5
-- minutos de Yahoo (5 sesiones ≈ 780 filas). No se acumula histórico: para eso
-- ya está `daily_series`.
--
-- Aviso que hay que tener presente al leerla: las sesiones no se solapan.
-- Milán cierra a las 15:30 UTC y Nueva York abre a las 13:30, así que la línea
-- tiene tramos planos y escalones cuando abre cada mercado. Es correcto — una
-- posición fuera de su horario vale su último precio — pero se ve como una
-- recta y no es un fallo de datos.
create table if not exists intraday_series (
  user_id uuid             not null references auth.users(id) on delete cascade,
  series  text             not null,
  ts      timestamptz      not null,
  value   double precision not null,
  primary key (user_id, series, ts)
);

alter table intraday_series enable row level security;

drop policy if exists "own intraday" on intraday_series;
create policy "own intraday" on intraday_series
  for select using (auth.uid() = user_id);

comment on table intraday_series is
  'Velas de 5 minutos de las últimas 5 sesiones. Se reemplaza entera en cada sync.';
