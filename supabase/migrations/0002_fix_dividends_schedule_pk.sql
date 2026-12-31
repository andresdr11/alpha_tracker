-- dividends_schedule es un calendario FORWARD: un ticker tiene varias
-- ex_dates futuras (p.ej. NVDA y UNH con 4 dividendos trimestrales
-- proyectados cada uno). La PK (user_id, ticker) era incorrecta —
-- debe incluir ex_date para permitir multiples filas por ticker.
alter table dividends_schedule drop constraint dividends_schedule_pkey;
alter table dividends_schedule add primary key (user_id, ticker, ex_date);
