-- ============================================================
-- 0017 — cola de movimientos escritos a mano en la web
--
-- MyInvestor no tiene API: lo que entra, lo apunta una persona. El boton
-- "Add transaction" de la web deja aqui lo que se teclea; el sync lo valida con
-- las mismas reglas que el libro (notebook/importadores/cola.py) y, si pasa, lo
-- copia a imported_activities. Si no pasa, se queda como `rejected` con el
-- motivo, y la web lo ensena para reenviarlo corregido.
--
-- La web NO escribe en imported_activities: validar (fecha del valor liquidativo,
-- control de caja, precio en Yahoo) es logica de Python y no se duplica.
--
-- `id` lo manda el cliente: un doble toque en "Save" reenvia el mismo id y no
-- crea dos movimientos.
--
-- Solo el servidor la usa (service_role). RLS activa y sin politicas, igual que
-- imported_activities y broker_connections.
-- ============================================================

create table if not exists import_queue (
  id           uuid        primary key default gen_random_uuid(),
  user_id      uuid        not null references auth.users(id) on delete cascade,
  account_id   text        not null,
  entry        jsonb       not null,
  status       text        not null default 'pending'
                           check (status in ('pending', 'applied', 'rejected')),
  reason       text,
  notice       text,
  created_at   timestamptz not null default now(),
  processed_at timestamptz
);

create index if not exists import_queue_usuario_idx
  on import_queue (user_id, status, created_at);

alter table import_queue enable row level security;
