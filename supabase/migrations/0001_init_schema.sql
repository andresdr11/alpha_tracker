-- Alpha Tracker — esquema inicial
-- Diseñado a partir de la estructura real de portfolio_data.json (Portfolio Tracker MVP2)
-- Principio: user_id en todas las tablas desde el día 1 (aunque solo haya un usuario),
-- para no tener que migrar cuando se abra a más usuarios más adelante.

-- ============================================================
-- 1. daily_series — todas las series temporales {date, value}
-- Sustituye: portfolio_history, pnl_history, twr_history, sp500_history,
--            cash_flow_series, benchmarks.{nasdaq,msciw,dow,stoxx50,ibex,em}
-- ============================================================
create table daily_series (
  user_id uuid not null references auth.users(id) on delete cascade,
  series text not null check (series in (
    'portfolio', 'pnl', 'twr', 'sp500', 'cash_flow',
    'nasdaq', 'msciw', 'dow', 'stoxx50', 'ibex', 'em'
  )),
  date date not null,
  value numeric not null,
  primary key (user_id, series, date)
);
create index daily_series_lookup on daily_series (user_id, series, date);

-- ============================================================
-- 2. transactions — ledger de actividades, append-only
-- Sustituye: transactions
-- NOTA: snaptrade_activity_id es la clave de dedup para no reinsertar
-- las mismas 440+ transacciones en cada sync. Falta confirmar qué campo
-- del activity crudo de SnapTrade sirve como id estable (revisar en
-- el paso 2, al portar la lógica del notebook).
-- ============================================================
create table transactions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  snaptrade_activity_id text,
  date date not null,
  type text not null,
  ticker text,
  description text,
  currency text,
  amount_orig numeric,
  amount_eur numeric,
  created_at timestamptz not null default now(),
  unique (user_id, snaptrade_activity_id)
);
create index transactions_by_date on transactions (user_id, date desc);
create index transactions_by_type on transactions (user_id, type);

-- ============================================================
-- 3. positions — snapshot de posiciones abiertas, upsert en cada sync
-- Sustituye: positions
-- (pie se elimina: era positions sin el campo spark — se deriva en el
-- frontend con select ticker, mkt_eur, weight_pct from positions)
-- ============================================================
create table positions (
  user_id uuid not null references auth.users(id) on delete cascade,
  ticker text not null,
  description text,
  sector text,
  country text,
  currency text,
  units numeric,
  price numeric,
  avg_price numeric,
  cost_eur numeric,
  mkt_eur numeric,
  pnl_eur numeric,
  pnl_pct numeric,
  weight_pct numeric,
  spark numeric[], -- últimos 30 precios de cierre diarios, mismo orden que hoy en portfolio_data.json
  last_synced_at timestamptz not null default now(),
  primary key (user_id, ticker)
);

-- ============================================================
-- 4. pnl_breakdown — atribución P&L por ticker, incluye posiciones cerradas
-- Sustituye: pnl_breakdown
-- Simplificación asumida: ticker es único por usuario. Si algún día se
-- recompra un ticker ya cerrado, esto se pisaría — aceptable para uso
-- personal en fase 1, revisar si hace falta versionar por buy_date.
-- ============================================================
create table pnl_breakdown (
  user_id uuid not null references auth.users(id) on delete cascade,
  ticker text not null,
  description text,
  is_open boolean not null,
  buy_date date,
  sell_date date,
  cost_eur_invested numeric,
  mkt_eur numeric,
  sell_proceeds_eur numeric,
  unrealized_eur numeric,
  unrealized_pct numeric,
  realized_eur numeric,
  dividends_eur numeric,
  total_pnl_eur numeric,
  position_return_pct numeric,
  contribution_pp numeric,
  weight_pct numeric,
  last_synced_at timestamptz not null default now(),
  primary key (user_id, ticker)
);

-- ============================================================
-- 5. position_contributions — contribución a retorno YTD por ticker
-- Sustituye: position_contributions
-- ============================================================
create table position_contributions (
  user_id uuid not null references auth.users(id) on delete cascade,
  ticker text not null,
  pnl_eur numeric,
  ytd_return_pct numeric,
  contrib_pp numeric,
  last_synced_at timestamptz not null default now(),
  primary key (user_id, ticker)
);

-- ============================================================
-- 6. dividends_by_position, dividends_schedule, dividends_monthly
-- Sustituyen: dividends.positions, dividends.schedule, dividends.history
-- ============================================================
create table dividends_by_position (
  user_id uuid not null references auth.users(id) on delete cascade,
  ticker text not null,
  description text,
  units numeric,
  cost_eur numeric,
  currency text,
  div_rate_local numeric,
  annual_income_eur numeric,
  yield_on_cost_pct numeric,
  next_ex_date date,
  paid_total_eur numeric,
  last_synced_at timestamptz not null default now(),
  primary key (user_id, ticker)
);

create table dividends_schedule (
  user_id uuid not null references auth.users(id) on delete cascade,
  ticker text not null,
  description text,
  ex_date date,
  frequency text,
  dps_local numeric,
  currency text,
  estimated_eur numeric,
  last_synced_at timestamptz not null default now(),
  primary key (user_id, ticker)
);

create table dividends_monthly (
  user_id uuid not null references auth.users(id) on delete cascade,
  year int not null,
  month int not null,
  total_eur numeric,
  by_ticker jsonb,
  primary key (user_id, year, month)
);

-- ============================================================
-- 7. monthly_contributions
-- Sustituye: monthly_contributions
-- ============================================================
create table monthly_contributions (
  user_id uuid not null references auth.users(id) on delete cascade,
  month text not null, -- 'YYYY-MM'
  amount numeric,
  primary key (user_id, month)
);

-- ============================================================
-- 8. portfolio_summary — cabecera del dashboard, una fila por usuario
-- Sustituye: kpis + attribution_summary + agregados de dividends
-- ============================================================
create table portfolio_summary (
  user_id uuid primary key references auth.users(id) on delete cascade,
  total_portfolio_eur numeric,
  total_mkt_eur numeric,
  cash_eur numeric,
  capital_neto_eur numeric,
  total_pnl_eur numeric,
  total_pnl_pct numeric,
  dividendos_eur numeric,
  dividendos_ytd_eur numeric,
  best_ticker text,
  best_pnl_pct numeric,
  worst_ticker text,
  worst_pnl_pct numeric,
  realized_total_eur numeric,
  unrealized_total_eur numeric,
  commissions_eur numeric,
  total_gain_eur numeric,
  portfolio_return_pct numeric,
  dividends_projected_annual_eur numeric,
  last_synced_at timestamptz not null default now()
);

-- (correlations se eliminó del esquema: se genera en el notebook pero
-- no se renderiza en ningún sitio de portfolio.html hoy — 0 referencias
-- confirmadas. No tiene sentido persistir datos que nadie consume.
-- Si algún día se construye esa sección en el frontend, se puede añadir
-- entonces con una migración nueva.)

-- ============================================================
-- 9. broker_connections — credenciales de conexión a SnapTrade por usuario
-- NUEVA — no existía en portfolio_data.json porque hoy vive hardcodeada
-- en el .env de "Reading Snaptrade API" (SNAPTRADE_USER_ID, USER_SECRET,
-- ACCOUNT_ID). Al meter auth real, esto tiene que asociarse a cada
-- usuario en vez de vivir en una variable de entorno global.
--
-- IMPORTANTE: snaptrade_user_secret es una credencial sensible. RLS la
-- protege como defensa en profundidad, pero el acceso real debe ser
-- SIEMPRE server-side (service role key en el script de sync / API
-- routes), nunca desde el cliente con la anon key.
-- ============================================================
create table broker_connections (
  user_id uuid not null references auth.users(id) on delete cascade,
  broker text not null default 'snaptrade',
  snaptrade_user_id text not null,
  snaptrade_user_secret text not null,
  account_id text not null,
  connected_at timestamptz not null default now(),
  status text not null default 'active' check (status in ('active', 'disconnected', 'error')),
  primary key (user_id, broker, account_id)
);

-- ============================================================
-- 10. sync_runs — observabilidad del cron / botón de sync manual
-- ============================================================
create table sync_runs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running', 'success', 'error')),
  error_message text,
  source text not null check (source in ('cron', 'manual'))
);
create index sync_runs_by_user on sync_runs (user_id, started_at desc);

-- ============================================================
-- Row Level Security — cada usuario solo ve sus propios datos.
-- Barato de poner ahora, imprescindible en cuanto haya más de un usuario.
-- ============================================================
alter table daily_series enable row level security;
alter table transactions enable row level security;
alter table positions enable row level security;
alter table pnl_breakdown enable row level security;
alter table position_contributions enable row level security;
alter table dividends_by_position enable row level security;
alter table dividends_schedule enable row level security;
alter table dividends_monthly enable row level security;
alter table monthly_contributions enable row level security;
alter table portfolio_summary enable row level security;
alter table broker_connections enable row level security;
alter table sync_runs enable row level security;

create policy "own rows only" on daily_series for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own rows only" on transactions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own rows only" on positions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own rows only" on pnl_breakdown for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own rows only" on position_contributions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own rows only" on dividends_by_position for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own rows only" on dividends_schedule for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own rows only" on dividends_monthly for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own rows only" on monthly_contributions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own rows only" on portfolio_summary for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own rows only" on broker_connections for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own rows only" on sync_runs for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
