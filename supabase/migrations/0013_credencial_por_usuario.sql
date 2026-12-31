-- ============================================================
-- 0013 — la credencial del bróker, por usuario y fuera del navegador
--
-- `broker_connections` existe desde la 0001 y nunca se usó: las credenciales
-- de SnapTrade siguen viviendo en variables de entorno (SNAPTRADE_USER_ID,
-- SNAPTRADE_USER_SECRET) que son secretos del repositorio. Eso hace que sólo
-- pueda existir un usuario: el que esté escrito en los secretos.
--
-- Esta migración deja la tabla en condiciones de ser la fuente de verdad, que
-- es el paso previo a que el notebook reciba el usuario como parámetro.
-- Dos cambios, y los dos son correcciones de algo que estaba mal:
-- ============================================================

-- ── 1. La credencial es del USUARIO, no de la cuenta ────────────────────────
-- La clave primaria era (user_id, broker, account_id), o sea una fila por
-- cuenta. Pero un `snaptrade_user_secret` no pertenece a una cuenta: es la
-- identidad del usuario frente a SnapTrade, y cubre TODAS sus conexiones —
-- DEGIRO e Interactive Brokers comparten la misma. Con el diseño anterior el
-- mismo secreto se guardaba repetido una vez por cuenta, y rotarlo obligaba a
-- actualizar N filas y a acertar en todas.
--
-- Las cuentas ya tienen su sitio desde la 0008: la tabla `accounts`, que
-- rellena el notebook al descubrirlas. Aquí sobran.

-- Por si acaso hubiera más de una fila por (usuario, proveedor), que con la
-- clave vieja era posible: se conserva la más reciente.
delete from broker_connections a
using broker_connections b
where a.user_id = b.user_id
  and a.broker  = b.broker
  and a.connected_at < b.connected_at;

alter table broker_connections drop constraint if exists broker_connections_pkey;
alter table broker_connections drop column if exists account_id;
alter table broker_connections add primary key (user_id, broker);

alter table broker_connections
  add column if not exists updated_at timestamptz not null default now();

-- ── 2. El navegador no lee credenciales. Punto. ─────────────────────────────
-- La política era la misma que la de todas las demás tablas:
--
--     create policy "own rows only" on broker_connections
--       for all using (auth.uid() = user_id) ...
--
-- Para posiciones o series eso es correcto: son TUS datos y los pintas en tu
-- pantalla. Para una credencial de bróker no: con esa política, cualquier
-- sesión autenticada podía pedir `snaptrade_user_secret` desde el navegador y
-- recibirlo. Nadie lo hacía, pero estaba permitido, y un XSS o una extensión
-- maliciosa no necesita más que lo permitido.
--
-- La propia 0001 ya avisaba de esto en un comentario —"el acceso real debe ser
-- SIEMPRE server-side"— pero lo dejaba escrito en prosa en vez de en la
-- política, que es el único sitio donde se cumple solo.
--
-- Al quitar la política sin poner otra, con RLS activo, la tabla queda cerrada
-- para `anon` y para `authenticated`. Sigue siendo legible por `service_role`,
-- que es quien corre el sync y se salta RLS por definición.
drop policy if exists "own rows only" on broker_connections;

comment on table broker_connections is
  'Identidad del usuario frente a SnapTrade: una fila por (usuario, proveedor). NO es accesible desde el navegador — RLS activo y sin ninguna política, así que sólo la lee service_role desde el servidor. Las cuentas conectadas viven en `accounts`, no aquí.';

comment on column broker_connections.snaptrade_user_secret is
  'Credencial sensible. Da acceso a la cartera del usuario en SnapTrade. Hoy en claro, protegida por RLS: el siguiente escalón es cifrarla con Vault, y hace falta antes de que la tabla guarde credenciales de terceros y no sólo las propias.';
