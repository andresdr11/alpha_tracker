-- ============================================================
-- 0016 — movimientos de brokers que entran por fichero
--
-- MyInvestor y Revolut no pasan por SnapTrade: entran con un extracto. El sync
-- corre en GitHub Actions, donde no hay ficheros, asi que `tools/importar.py`
-- deja aqui los movimientos y el notebook los lee.
--
-- `record` guarda el movimiento ya traducido, con su fila original dentro:
-- cualquier cifra se puede auditar hasta la linea del extracto.
--
-- Solo el servidor las usa (service_role). RLS activa y sin politicas, igual
-- que broker_connections: lo que ve el navegador sale de las tablas de siempre.
-- ============================================================

create table if not exists imported_accounts (
  user_id     uuid        not null references auth.users(id) on delete cascade,
  account_id  text        not null,
  broker      text        not null,
  name        text        not null,
  imported_at timestamptz not null default now(),
  primary key (user_id, account_id)
);

create table if not exists imported_activities (
  user_id     uuid        not null references auth.users(id) on delete cascade,
  account_id  text        not null,
  activity_id text        not null,
  trade_date  date        not null,
  record      jsonb       not null,
  source_file text,
  imported_at timestamptz not null default now(),
  primary key (user_id, account_id, activity_id),
  foreign key (user_id, account_id)
    references imported_accounts (user_id, account_id) on delete cascade
);

create index if not exists imported_activities_fecha_idx
  on imported_activities (user_id, account_id, trade_date);

alter table imported_accounts   enable row level security;
alter table imported_activities enable row level security;
