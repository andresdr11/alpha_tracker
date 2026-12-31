import type { Account } from "@/lib/data";

/** Lo que `/api/paleta` devuelve y la paleta busca. Sin cifras: ver la ruta. */
export type PaletaDatos = {
  cuentas: Pick<Account, "account_id" | "broker" | "display_name" | "is_aggregate" | "stale_reason" | "sort_order">[];
  posiciones: {
    ticker: string;
    descripcion: string | null;
    /** 'stock' | 'fund' | 'option' (o el 'equity' de antes del cambio). */
    tipo: string | null;
    logo: string | null;
  }[];
};
