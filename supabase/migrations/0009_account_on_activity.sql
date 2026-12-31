-- La dimensión de cuenta en el movimiento y en la aportación.
--
-- Continúa la 0008, que la puso en posiciones, series y resumen. Faltaban las
-- dos tablas que el usuario mira para responder "¿qué he hecho?" y "¿cuánto he
-- metido?".
--
-- Sin esto, elegir Interactive Brokers en la app mostraría un Activity vacío y
-- un panel de aportaciones vacío — y ninguna de las dos cosas sería cierta:
-- ahí hay 5 compras, sus comisiones, y 4 aportaciones por 900 EUR.
--
-- Esa distinción es la que importa y por eso esto va antes que el selector:
-- un panel vacío puede significar "esto es cero" o "esto no lo calculamos para
-- esta cuenta", y sólo una de las dos es un dato. Enseñar la segunda como si
-- fuera la primera es la clase de mentira silenciosa que ya nos costó 3.250
-- EUR fuera del capital aportado durante siete meses.
--
-- Aditiva, como la 0008: `default 'ALL'` deja las filas actuales como la vista
-- agregada y el código en producción sigue funcionando hasta que se despliegue
-- el nuevo.

-- ── Movimientos ─────────────────────────────────────────────────────────────
alter table transactions
  add column if not exists account_id text not null default 'ALL';

-- `transactions` se reemplaza entera en cada sync y su clave es un `id`
-- generado, así que aquí no hay clave primaria que ampliar — sólo la columna
-- por la que se filtra.
create index if not exists transactions_account_idx
  on transactions (user_id, account_id, date desc);

-- ── Aportaciones mensuales ──────────────────────────────────────────────────
alter table monthly_contributions
  add column if not exists account_id text not null default 'ALL';

alter table monthly_contributions drop constraint if exists monthly_contributions_pkey;
alter table monthly_contributions add primary key (user_id, account_id, month);

create index if not exists monthly_contributions_account_idx
  on monthly_contributions (user_id, account_id, month);
