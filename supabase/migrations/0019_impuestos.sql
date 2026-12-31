-- ============================================================
-- 0019: la cuenta fiscal, un ejercicio por fila
--
-- La calcula notebook/impuestos.py y la escribe el sync. Todo lo de un año va
-- junto en `data`: se lee entero, para pintar una tarjeta, y nunca se consulta
-- por dentro.
--
-- Se pega entera en Supabase > SQL Editor > Run. Se puede repetir.
-- ============================================================

create table if not exists tax_years (
  user_id    uuid        not null references auth.users(id) on delete cascade,
  year       int         not null,
  data       jsonb       not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, year)
);

alter table tax_years enable row level security;
drop policy if exists "own rows only" on tax_years;
create policy "own rows only" on tax_years
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
