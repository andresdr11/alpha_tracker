-- ============================================================
-- 0018: avisos en el movil
--
-- Cuatro tablas y un reloj. El reloj (pg_cron) llama cada 10 minutos a
-- /api/avisos/vigilar; la app decide si hay algo que contar y lo manda.
--
-- Se pega entera en Supabase > SQL Editor > Run. Se puede repetir: no borra
-- nada ni cambia las claves que ya existan.
--
-- `avisos_config.url` es la direccion de la app, a la que llama el reloj. Nace con un
-- relleno y la app la corrige al dar de alta el primer movil (`apuntarReloj`). Fuera
-- de Vercel hay que ponerla a mano:
--
--   update avisos_config set url = 'https://TU-APP/api/avisos/vigilar';
--
-- RLS activa y SIN politicas en las cuatro, como broker_connections (0013): las
-- direcciones de los dispositivos y las claves son credenciales, y el navegador
-- no las lee. Pasa todo por las rutas del servidor, que comprueban la sesion.
-- ============================================================

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- Una sola fila. Las claves de firma las crea la app la primera vez; el secreto,
-- con el que el reloj se identifica ante la app, nace aqui.
create table if not exists avisos_config (
  id            int  primary key default 1 check (id = 1),
  vapid_public  text,
  vapid_private text,
  secreto       text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  url           text not null default 'https://CAMBIAME.invalid/api/avisos/vigilar'
);
insert into avisos_config (id) values (1) on conflict (id) do nothing;

create table if not exists aviso_dispositivos (
  endpoint   text        primary key,
  user_id    uuid        not null references auth.users(id) on delete cascade,
  p256dh     text        not null,
  auth       text        not null,
  created_at timestamptz not null default now()
);
create index if not exists aviso_dispositivos_usuario_idx on aviso_dispositivos (user_id);

-- created_at es la fecha de alta: nada anterior a ella es noticia.
create table if not exists aviso_ajustes (
  user_id     uuid        primary key references auth.users(id) on delete cascade,
  cierre      boolean     not null default true,
  movimientos boolean     not null default true,
  umbral      int         not null default 5 check (umbral in (3, 5, 10)),
  hitos       boolean     not null default true,
  dividendos  boolean     not null default true,
  sync        boolean     not null default true,
  importes    boolean     not null default false,
  tz          text        not null default 'Europe/Madrid',
  created_at  timestamptz not null default now()
);

-- Lo ya avisado. La clave unica es lo que impide mandar dos veces lo mismo.
create table if not exists avisos (
  id         bigint generated always as identity primary key,
  user_id    uuid        not null references auth.users(id) on delete cascade,
  clave      text        not null,
  tipo       text        not null check (tipo in ('cierre', 'movimiento', 'hito', 'dividendo', 'sync')),
  titulo     text        not null,
  cuerpo     text        not null,
  url        text        not null default '/',
  refs       text[]      not null default '{}',
  created_at timestamptz not null default now(),
  unique (user_id, clave)
);
create index if not exists avisos_usuario_idx on avisos (user_id, created_at desc);

alter table avisos_config      enable row level security;
alter table aviso_dispositivos enable row level security;
alter table aviso_ajustes      enable row level security;
alter table avisos             enable row level security;

-- De 6:05 a 22:55 UTC, a los minutos 5, 15, 25... El cierre de Nueva York (22:00 en
-- Madrid) sale asi a las 22:15. Las horas de silencio las decide la app, por persona.
-- Con el mismo nombre, repetir esto cambia la tarea: no crea otra.
select cron.schedule(
  'avisos-vigilar',
  '5-55/10 6-22 * * *',
  $$
  select net.http_post(
    url     := c.url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || c.secreto),
    body    := '{}'::jsonb,
    timeout_milliseconds := 30000
  )
  from public.avisos_config c
  where exists (select 1 from public.aviso_dispositivos);
  $$
);
