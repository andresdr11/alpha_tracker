-- La dimensión de cuenta en la serie intradía.
--
-- Se me quedó fuera de la 0008: con Interactive Brokers seleccionado, 1D y 1W
-- mostraban -97%. La curva era la de la cuenta principal —acababa en 14k—
-- contra un KPI que decía 1,2k. El porcentaje era correcto para esos dos
-- números; lo que estaba mal era que fueran de carteras distintas.
--
-- Es la misma clase de fallo que Activity a cero: una tabla que se quedó sin la
-- dimensión mientras el resto la ganaba. Con esta ya no queda ninguna de las
-- que la interfaz lee.
alter table intraday_series
  add column if not exists account_id text not null default 'ALL';

alter table intraday_series drop constraint if exists intraday_series_pkey;
alter table intraday_series add primary key (user_id, account_id, series, ts);

create index if not exists intraday_series_account_idx
  on intraday_series (user_id, account_id, series, ts);
