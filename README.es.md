# Alpha Tracker

**Un tracker de cartera que te instalas tú, pensado para inversores minoristas
europeos.** Lee tus posiciones y movimientos reales y calcula lo que la app de
tu broker suele dejarse: rentabilidad ponderada por tiempo (TWR), P&L separado en
realizado / no realizado / dividendos, valoración diaria con el cambio de divisa
de cada día, y atribución del retorno por posición.

> 🇬🇧 [English README](README.md)

<p align="center">
  <img src="docs/img/mobile.png" alt="La vista del móvil: valor de la cartera, rentabilidad contra el S&amp;P 500 y una posición" width="100%">
</p>

<p align="center">
  <img src="docs/img/desktop.png" alt="Escritorio: gráfico del valor y reparto por posición" width="49%">
  <img src="docs/img/desktop-performance.png" alt="Escritorio: beneficio, rentabilidad contra un índice y estadísticas de riesgo" width="49%">
</p>

<sub>Cartera de demostración con movimientos inventados y precios de mercado reales.</sub>

```
broker ──SnapTrade──▶ notebook de Python (el motor de cálculo) ──JSON──▶ Supabase ──▶ app Next.js
MyInvestor ──libro CSV──┘                                              (almacén)    (interfaz, solo lectura)
```

Lo ejecutas tú, en planes gratuitos y con **tus** claves. Nadie más ve tus datos
y no hay ningún servicio alojado detrás de este repositorio.

## Qué obtienes

- **Cifras honestas.** P&L, TWR, divisas, dividendos y atribución se calculan en
  un solo sitio (`notebook/motor.py`), con pruebas, y se validaron cifra a cifra
  contra los extractos del broker.
- **Un solo número en todas partes.** El valor de cabecera, el gráfico y la tabla
  salen de la misma fuente: nunca difieren en unos céntimos.
- **Precios en vivo con el mercado abierto** (incluido pre-market y after-hours),
  sin convertirse en un segundo motor de cálculo.
- **Varias cuentas en una vista**, con distribución por posición, sector y tipo.
- **Ficha de cada posición**: histórico de precio, tu precio medio y tus
  operaciones sobre el gráfico.
- **Rentabilidad e ingresos**: retornos por año y mes, comparación con índices,
  historial de dividendos.
- **Instalable en el móvil** (PWA), con una vista móvil propia.
- **Modo privado**: un toque tapa todos los importes y títulos, para cuando alguien mira.
- **Estimación fiscal española** (IRPF): FIFO por ISIN juntando brokers, regla de los
  dos meses y qué pasaría al vender. Una estimación, no asesoramiento fiscal. Opcional:
  `TAX_COUNTRY=none` la quita.
- **Avisos opcionales en el móvil** (iOS 16.4+, app en la pantalla de inicio): cierre
  del día, movimientos fuertes, hitos, dividendos y un sync caído. Apagados hasta que los montes.
- **Falla en voz alta en vez de enseñar números falsos.** Si una conexión se cae
  sin avisar, o el valor reconstruido se desvía más de un 1% del que da el broker,
  el sync se para y dice por qué. Ver
  [`docs/decisions/0007`](docs/decisions/0007-guardarrailes-contra-fallos-silenciosos.md).

## Brokers soportados

| Broker | Cómo se conecta | Historial | Notas |
|---|---|---|---|
| **DEGIRO** | [SnapTrade](https://snaptrade.com) | Completo | Posiciones y efectivo al momento; **los movimientos llegan con 1–2 días de retraso**. |
| **Interactive Brokers** | SnapTrade (Flex Query) | Completo, si la Flex Query incluye *Statement of Funds* | Lote diario, no intradía. El token del Flex Web Service debe caducar a 1 año, no a las 6 horas que trae por defecto. |
| **MyInvestor** | Un libro CSV, o el formulario *Add transaction* de la app | Tan completo como tu libro | No tiene API. Las líneas `control` (saldo de la app) detectan un movimiento olvidado. |
| *Otros* | Escribir un importador desde una plantilla | — | [`docs/anadir-un-broker.md`](docs/anadir-un-broker.md). El motor no hay que tocarlo. |

La moneda base es el euro. Las posiciones y el efectivo en otras divisas se convierten
día a día, y los precios de Londres en peniques también entran bien.

SnapTrade soporta más brokers que los de la tabla; aquí no están probados. Las
capacidades de cada uno viven en [`notebook/brokers.py`](notebook/brokers.py).

## Monta tu copia

Unos 20 minutos en el navegador, sin instalar nada:

1. Copia este proyecto en un **repositorio privado de GitHub**.
2. Pega un fichero SQL en **Supabase**.
3. Copia cinco claves en **GitHub** y **Vercel**.
4. Conecta tu broker con **SnapTrade**.

👉 **[`docs/self-hosting.md`](docs/self-hosting.md)** lo explica paso a paso
(en inglés).

> ⚠️ **Usa un repositorio privado.** No hagas un fork público. El sync corre en
> GitHub Actions y publica logs y artefactos; en un repositorio público
> enseñarían tu cartera. El workflow se niega a ejecutarse desde un repositorio
> público.

## Cómo está hecho

| | |
|---|---|
| Motor | Python: `notebook/analytics.ipynb` orquesta (se ejecuta como Python normal, sin Jupyter), `notebook/motor.py` tiene las fórmulas |
| Almacén | Supabase (Postgres + Row Level Security) |
| App | Next.js, React, Tailwind. Los gráficos son SVG escrito a mano |
| Sync | GitHub Actions, cada 6 horas y a demanda |
| Precios | Yahoo Finance (ver el aviso de abajo) |

Por qué el motor es un notebook y no TypeScript o SQL:
[`docs/decisions/0001`](docs/decisions/0001-notebook-como-motor-de-calculo.md).
El conjunto, en [`docs/architecture.md`](docs/architecture.md).

## Desarrollo

```bash
npm ci
npm test                                                 # lógica del frontend
npx tsc --noEmit && npx eslint src                       # tipos y lint
python -m unittest discover -s notebook -p "test_*.py"   # motor y adaptadores
```

Lee antes [`CONTRIBUTING.md`](CONTRIBUTING.md): las reglas sobre dónde puede vivir
una fórmula no son negociables.

## Avisos

- **Esto no es asesoramiento financiero, fiscal ni de inversión.** Es una
  herramienta de contabilidad. Las cifras pueden estar mal: las conexiones se
  retrasan, los precios llegan con demora y los instrumentos se clasifican mal.
  Contrástalas con tu broker antes de actuar.
- **Los datos de mercado salen de Yahoo Finance por vías no oficiales.** Yahoo no
  ofrece API pública y sus términos restringen el uso comercial y la
  redistribución. El proyecto es para **uso personal, sobre tus propios datos**.
  Si montas algo comercial a partir de él, cambia antes la fuente de precios por
  un proveedor con licencia.
- **Solo lectura.** La app nunca da órdenes ni guarda la contraseña de tu broker:
  la conexión la custodia SnapTrade.
- Los nombres y logos de los brokers son de sus dueños y solo sirven para
  identificarlos. El proyecto no está afiliado a ninguno de ellos, ni a SnapTrade,
  Supabase, Vercel o Yahoo.

## Licencia

[MIT](LICENSE). Puedes usarlo, cambiarlo y compartirlo para lo que quieras,
siempre que se mantenga el aviso de copyright. Sin garantía de ningún tipo: es
una herramienta personal, no asesoramiento financiero.
