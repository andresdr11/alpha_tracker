-- La dimensión de cuenta.
--
-- Hasta ahora todo colgaba de `user_id` porque sólo había un bróker. Con dos
-- —y con la intención de que algún día entre un tercero sin tocar nada— eso se
-- rompe por dos sitios a la vez:
--
--   1. SOFI está hoy en DEGIRO y en IBKR. Con la clave `(user_id, ticker)` las
--      dos posiciones pelean por la misma fila y una se come a la otra. No
--      saltaría ningún error: verías 30 acciones donde tienes 162.
--   2. No hay forma de responder "¿cómo va mi cartera de IBKR?" sin una
--      dimensión que separe las dos.
--
-- La vista agregada es UNA CUENTA MÁS, con `account_id = 'ALL'`. Se consideró
-- la alternativa —tablas agregadas aparte— y se descartó: duplica el esquema y
-- crea dos caminos de código que acaban divergiendo. Así toda consulta del
-- frontend es idéntica y sólo cambia un parámetro.
--
-- 'ALL' no es una cadena mágica suelta: es una fila de verdad en `accounts`,
-- con `is_aggregate = true`, para que se pueda unir y describir como cualquier
-- otra.
--
-- Migración ADITIVA a propósito. Las columnas nuevas llevan `default 'ALL'`,
-- así que las filas que ya existen quedan como la vista agregada y el push y
-- el frontend actuales siguen funcionando entre que esto se ejecuta y se
-- despliega el código nuevo.

-- ── La dimensión ────────────────────────────────────────────────────────────
create table if not exists accounts (
  user_id       uuid        not null references auth.users(id) on delete cascade,
  -- El id de cuenta de SnapTrade, o 'ALL' para la vista agregada.
  account_id    text        not null,
  -- Slug del bróker: 'DEGIRO', 'INTERACTIVE-BROKERS-FLEX'. Es la clave de
  -- BROKER_CAPS en notebook/brokers.py.
  broker        text,
  display_name  text,
  institution   text,
  name          text,
  disabled      boolean     not null default false,
  as_of         timestamptz,
  stale_reason  text,
  -- Qué da este bróker y qué no: historial, comisiones, dividendos, frescura.
  -- `null` dentro del json significa "sin verificar", que NO es lo mismo que
  -- "no lo tiene" — ninguna posición de IBKR reparte dividendo todavía, así
  -- que nadie ha podido comprobarlo. La interfaz lee esto para poder decir
  -- "de esta cuenta no tenemos dividendos" en vez de pintar un cero que
  -- parece un dato.
  caps          jsonb       not null default '{}'::jsonb,
  is_aggregate  boolean     not null default false,
  sort_order    int         not null default 0,
  updated_at    timestamptz not null default now(),
  primary key (user_id, account_id)
);

comment on table accounts is
  'Una fila por cuenta conectada, más la fila ALL con la vista agregada. El notebook las descubre; no hay ninguna configurada a mano.';

-- ── Posiciones ──────────────────────────────────────────────────────────────
alter table positions
  add column if not exists account_id text not null default 'ALL';

-- Identidad canónica del instrumento. El ticker NO sirve: SOFI es el mismo
-- instrumento en los dos brókers (mismo universal_symbol.id de SnapTrade), y
-- al revés, `GDX.MI` nos devolvió General Dynamics una vez. Se usa el id de
-- SnapTrade y no el FIGI porque cubre 12 de 12 posiciones y el FIGI sólo 8 de
-- 9 — EUNL.XGAT no tiene.
alter table positions
  add column if not exists instrument_id text;
alter table positions
  add column if not exists figi text;
-- 'equity' | 'option'. Una call sobre SOFI no es una acción de SOFI: otro
-- precio, otro riesgo, y ésa caduca.
alter table positions
  add column if not exists kind text;

alter table positions drop constraint if exists positions_pkey;
alter table positions add primary key (user_id, account_id, ticker);

-- ── Series diarias ──────────────────────────────────────────────────────────
alter table daily_series
  add column if not exists account_id text not null default 'ALL';

alter table daily_series drop constraint if exists daily_series_pkey;
alter table daily_series add primary key (user_id, account_id, series, date);

-- ── Resumen ─────────────────────────────────────────────────────────────────
alter table portfolio_summary
  add column if not exists account_id text not null default 'ALL';

alter table portfolio_summary drop constraint if exists portfolio_summary_pkey;
alter table portfolio_summary add primary key (user_id, account_id);

-- ── Índices ─────────────────────────────────────────────────────────────────
-- El frontend siempre filtra por cuenta: es lo primero que hace toda consulta.
create index if not exists positions_account_idx
  on positions (user_id, account_id);
create index if not exists daily_series_account_idx
  on daily_series (user_id, account_id, series, date);
-- Para responder "cuánta exposición tengo a este instrumento" sumando todas
-- las cuentas, que es la pregunta que el ticker no sabe contestar.
create index if not exists positions_instrument_idx
  on positions (user_id, instrument_id);

-- ── RLS ─────────────────────────────────────────────────────────────────────
alter table accounts enable row level security;
drop policy if exists "own rows only" on accounts;
create policy "own rows only" on accounts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
