# Arquitectura

## El flujo completo

```
  DEGIRO
    │  (SnapTrade mantiene la conexión con el broker)
    ▼
  SnapTrade API ──── positions, balances, activities, fx_rates, accounts
    │
    ▼
  notebook/analytics.ipynb          ← MOTOR DE CÁLCULO
    │   · convierte divisas con FX histórico diario (Yahoo)
    │   · reconstruye la valoración diaria de la cartera desde 2023
    │   · calcula P&L realizado/no realizado, TWR, atribución, dividendos
    │   · compara contra 7 benchmarks
    ▼
  data/portfolio_data.json          ← 17 claves, ~765 KB
    │
    ▼
  scripts/push_to_supabase.py       ← ADAPTADOR PURO, cero lógica financiera
    │
    ▼
  Supabase (11 tablas, RLS por usuario)
    │
    ▼
  Next.js en Vercel  ←  el navegador / la PWA del móvil
```

## Por qué el cálculo vive en un notebook

Es la decisión que manda sobre todas las demás y está detallada en
[`decisions/0001-notebook-como-motor-de-calculo.md`](decisions/0001-notebook-como-motor-de-calculo.md).

Resumen: las fórmulas de P&L, TWR y FX costaron mucho cuadrar contra los números
reales de DEGIRO. Reescribirlas en TypeScript o SQL significaría revalidarlas
todas. El notebook se ejecuta sin tocar en CI vía `tools/correr_notebook.py`, así que lo que
corre en producción es exactamente lo que se validó a mano.

El precio de esa decisión: el pipeline necesita un runtime de Python y tarda
~51s. Se acepta porque corre en segundo plano.

## Las tres capas y su contrato

**Motor (`notebook/`)** — Entra: APIs externas. Sale: un JSON.
No sabe que Supabase existe. Su única salida es `PORTFOLIO_JSON`.

**Adaptador (`scripts/push_to_supabase.py`)** — Entra: ese JSON.
Sale: filas en Supabase. **No calcula nada.** Si aparece una fórmula financiera
aquí, está en el sitio equivocado. Sólo mapea, deduplica claves y decide
*cuántas* filas escribir (incremental vs full).

**Interfaz (`src/`)** — Lee de Supabase como usuario autenticado (RLS) y pinta.
Los únicos cálculos permitidos son de presentación (formatos, agregados de una
serie ya calculada), nunca de negocio.

## Modelo de datos

Dos familias de tablas, y la diferencia importa:

- **Series históricas** (`daily_series`, `dividends_monthly`,
  `monthly_contributions`): crecen con el tiempo, PK compuesta con la fecha.
  Se escriben con `upsert`. En modo incremental sólo se envía la cola reciente.
- **Snapshots** (`positions`, `pnl_breakdown`, `transactions`,
  `dividends_by_position`, `dividends_schedule`):
  representan "el estado a la última sincronización". Se borran y reinsertan
  enteros, porque el notebook los regenera completos cada vez.

`sync_runs` es la tabla de observabilidad: cada ejecución deja una fila con
estado y timestamps. Es lo que consulta el botón "Sync now" para saber cuándo
ha terminado, y de donde sale el "Synced hace X" de la cabecera.

## Autenticación

Supabase Auth propio, no el muro de contraseña de Vercel. `middleware.ts` manda
a `/login` a quien no tenga sesión. `src/lib/data.ts` lee como el usuario
autenticado, apoyándose en RLS; la service-role key sólo la usa el pipeline en
CI, nunca el navegador.
