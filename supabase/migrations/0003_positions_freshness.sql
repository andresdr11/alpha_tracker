-- Frescura de las posiciones, separada de la del sync.
--
-- Los precios vienen de Yahoo (decision 0006), asi que una caida de SnapTrade
-- ya no congela la valoracion: solo deja viejas las UNIDADES, los MOVIMIENTOS
-- y el EFECTIVO, que solo cambian cuando el autor opera.
--
-- Antes de esto habia dos comportamientos, y ninguno era el correcto: durante
-- la caida del 2 al 22 de agosto el sync publicaba datos de tres semanas como
-- si fueran de hoy, y despues del guardarrail dejo de publicar nada. Lo que
-- hace falta es publicar la valoracion fresca y decir a que fecha corresponden
-- las posiciones.

alter table portfolio_summary
  -- Ultima vez que SnapTrade trajo holdings de verdad. NULL = nunca se supo.
  add column if not exists positions_as_of timestamptz,
  -- Por que estan viejas, en lenguaje humano. NULL = estan al dia.
  add column if not exists stale_reason text;

comment on column portfolio_summary.positions_as_of is
  'Fecha del ultimo snapshot real de holdings de SnapTrade. Los precios son de Yahoo y van al dia aunque esta fecha se quede atras.';

comment on column portfolio_summary.stale_reason is
  'NULL cuando la conexion con el broker esta viva. Si no, el motivo, para mostrarlo en la app.';
