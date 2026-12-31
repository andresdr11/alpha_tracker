-- ============================================================
-- 0014 — el canal para que quien lo use pueda decir qué le falla
--
-- Antes de dejar entrar a alguien más, hace falta un sitio donde quepa
-- "esto no me cuadra". Sin él, lo que llega es un WhatsApp sin captura,
-- sin saber qué cuenta estaba mirando ni cuándo fue el último sync — y
-- reproducir un número mal calculado sin esos tres datos es imposible.
--
-- Por eso la tabla guarda el CONTEXTO además del texto: la cuenta activa,
-- la sección, el ancho de pantalla y el último sync. Eso es la diferencia
-- entre un aviso accionable y uno que se queda en la bandeja.
-- ============================================================
create table if not exists feedback (
  id          bigint generated always as identity primary key,
  user_id     uuid        not null references auth.users(id) on delete cascade,
  mensaje     text        not null,
  -- Contexto que rellena la app sola: nadie lo escribe a mano y por eso
  -- llega siempre.
  seccion     text,
  account_id  text,
  viewport    text,
  last_sync   timestamptz,
  user_agent  text,
  created_at  timestamptz not null default now()
);

create index if not exists feedback_por_fecha on feedback (created_at desc);

alter table feedback enable row level security;

-- Cada cual escribe lo suyo y ve lo suyo. Quien mantiene esto lo lee con
-- la clave de servicio, igual que el resto del pipeline.
create policy "own rows only" on feedback
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

comment on table feedback is
  'Avisos de quien usa la app. Lleva el contexto (cuenta, sección, pantalla, último sync) porque un "no me cuadra" sin eso no se puede reproducir.';
