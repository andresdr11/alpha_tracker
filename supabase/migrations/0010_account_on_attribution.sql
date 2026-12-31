-- La dimensión de cuenta en la atribución.
--
-- Cierra el hueco que dejaron la 0008 y la 0009. La tarjeta "Return
-- Attribution" saca la cabecera de `portfolio_summary` —que ya es combinada
-- desde la 0008— y la lista por posición de `pnl_breakdown`, que seguía siendo
-- sólo de la cuenta principal.
--
-- El síntoma era medible: la tarjeta decía 4.641,04 EUR y su propia lista
-- sumaba 4.565,88. Los 75,16 de diferencia eran Interactive Brokers entero,
-- sin aparecer por ningún lado.
--
-- Aditiva, como las anteriores.
alter table pnl_breakdown
  add column if not exists account_id text not null default 'ALL';

alter table pnl_breakdown drop constraint if exists pnl_breakdown_pkey;
alter table pnl_breakdown add primary key (user_id, account_id, ticker);

create index if not exists pnl_breakdown_account_idx
  on pnl_breakdown (user_id, account_id);
