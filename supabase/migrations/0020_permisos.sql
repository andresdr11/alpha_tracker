-- ============================================================
-- 0020: permisos explicitos para la API
--
-- Desde el 30/05/2026 un proyecto nuevo de Supabase no abre a la API las tablas
-- que se crean en `public`: hay que darles permiso a cada rol. Sin esto, una
-- instalacion nueva da "permission denied for table" (42501) en todas.
--
-- Lo minimo: el navegador (`authenticated`) LEE lo suyo, que RLS filtra por fila, y
-- solo escribe en `feedback`. Las credenciales (broker_connections, avisos_*,
-- aviso_*, import*) solo las toca el servidor. `anon` no recibe nada.
--
-- En una base anterior a esa fecha los permisos ya existen: es inofensiva y no hace
-- falta. Se pega entera en Supabase > SQL Editor > Run. Se puede repetir.
--
-- Una tabla nueva trae SUS permisos en su migracion (lo comprueba tools/sql_unico.py).
-- ============================================================

grant usage on schema public to authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

grant select on
  accounts, daily_series, dividends_by_position, dividends_monthly, dividends_schedule,
  feedback, instrument_logos, intraday_series, monthly_contributions, pnl_breakdown,
  portfolio_summary, position_contributions, positions, sync_runs, tax_years, transactions
to authenticated;

grant insert on feedback to authenticated;
