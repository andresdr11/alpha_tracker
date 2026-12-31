import type { Account } from "@/lib/data";

/**
 * Logo de la entidad de una cuenta, redondo, para el selector de cartera.
 *
 * Se elige por broker y, si el broker no dice nada util, por el nombre que le
 * puso el usuario a la cuenta. Una cuenta que no se reconoce cae a sus
 * iniciales: nunca deja un hueco.
 *
 * Los tres llevan su icono oficial en `public/logos/`, todos con el mismo
 * formato: cuadrado de 256px sobre blanco y la marca centrada con margen, para
 * que el recorte redondo no la corte y el trio se vea uniforme sobre el fondo
 * oscuro. `myinvestor.png` es tambien el que usa `Avatar` para sus fondos.
 * `degiro.png` (las dos barras azules) sale del apple-touch-icon de degiro.es e
 * `ibkr.png` del de interactivebrokers.com, recolocado sobre blanco. Si una
 * entidad cambia de logo, se sustituye el fichero; el selector no cambia.
 */
type Marca = {
  id: "degiro" | "ibkr" | "myinvestor";
  png?: string;
  /** Fondo del circulo y de las iniciales si no hay imagen. */
  fondo: string;
  texto: string;
  /** Texto corto cuando no hay imagen. */
  iniciales: string;
};

const MARCAS: Marca[] = [
  { id: "degiro", png: "/logos/degiro.png", fondo: "#ffffff", texto: "#009fe3", iniciales: "D" },
  { id: "ibkr", png: "/logos/ibkr.png", fondo: "#ffffff", texto: "#d52b1e", iniciales: "IB" },
  { id: "myinvestor", png: "/logos/myinvestor.png", fondo: "#ffffff", texto: "#c2185b", iniciales: "my" },
];

export function marcaDe(a: Pick<Account, "broker" | "display_name" | "account_id">): Marca | null {
  const s = `${a.broker ?? ""} ${a.display_name ?? ""} ${a.account_id}`.toUpperCase();
  if (/DEGIRO/.test(s)) return MARCAS[0];
  if (/INTERACTIVE|IBKR/.test(s)) return MARCAS[1];
  if (/MYINVESTOR/.test(s)) return MARCAS[2];
  return null;
}

export default function LogoCuenta({
  cuenta,
  size = 26,
  className = "",
}: {
  cuenta: Pick<Account, "broker" | "display_name" | "account_id">;
  size?: number;
  className?: string;
}) {
  const marca = marcaDe(cuenta);
  const nombre = cuenta.display_name ?? cuenta.account_id;
  const letras = marca?.iniciales ?? nombre.replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase();
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center overflow-hidden rounded-full font-display font-600 ${className}`}
      style={{
        width: size,
        height: size,
        background: marca?.fondo ?? "var(--surface-2)",
        color: marca?.texto ?? "var(--text-muted)",
        fontSize: Math.round(size * 0.4),
        lineHeight: 1,
      }}
    >
      {marca?.png ? (
        // <img> a secas a proposito, como en Avatar: next/image cobraria el
        // optimizador de Vercel por redimensionar un icono de 26px.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={marca.png} alt="" className="h-full w-full object-cover" />
      ) : (
        letras
      )}
    </span>
  );
}
