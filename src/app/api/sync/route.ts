import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const WORKFLOW = "sync.yml";

/**
 * "propietario/repositorio" donde vive el workflow. Nada escrito a mano: cada
 * quien despliega su propia copia, y la copia de otro no debe lanzar el sync
 * de este. `GITHUB_REPO` manda; si no esta, Vercel dice de que repositorio
 * sale el despliegue (`VERCEL_GIT_REPO_OWNER` y `VERCEL_GIT_REPO_SLUG`).
 */
function repoDelWorkflow(): string | null {
  const explicito = process.env.GITHUB_REPO?.trim();
  if (explicito && /^[\w.-]+\/[\w.-]+$/.test(explicito)) return explicito;
  const owner = process.env.VERCEL_GIT_REPO_OWNER;
  const slug = process.env.VERCEL_GIT_REPO_SLUG;
  return owner && slug ? `${owner}/${slug}` : null;
}

/**
 * Triggers the daily-sync GitHub Actions workflow on demand ("Sync now").
 * Requires an authenticated user; the run takes well under a minute, after
 * which the client sees fresh data (it polls sync_runs and refreshes).
 */
export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  // Defensa en profundidad: la interfaz ya no ofrece el boton sin broker,
  // pero una pestaña vieja o un reintento pueden llegar igual. Y un sync de
  // alguien sin conexion no falla aqui: falla dentro del workflow, en rojo y
  // sin que nadie lo lea. Vale tambien quien entra solo por fichero, que no
  // tiene fila en broker_connections (igual que en usuarios_a_sincronizar.py).
  const admin = createAdminClient();
  const [conexion, porFichero] = await Promise.all([
    admin.from("broker_connections").select("user_id").eq("user_id", user.id).limit(1),
    admin.from("imported_accounts").select("user_id").eq("user_id", user.id).limit(1),
  ]);
  if (!conexion.data?.length && !porFichero.data?.length) {
    return NextResponse.json(
      { error: "Connect a broker before syncing" },
      { status: 409 },
    );
  }

  const token = process.env.GITHUB_TOKEN;
  const repo = repoDelWorkflow();
  if (!token || !repo) {
    return NextResponse.json(
      { error: "Sync is not configured", code: "sin-configurar" },
      { status: 500 },
    );
  }

  const res = await fetch(
    `https://api.github.com/repos/${repo}/actions/workflows/${WORKFLOW}/dispatches`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
      },
      // Sincroniza a QUIEN PULSA, no a todo el mundo. El workflow recorre
      // todos los usuarios cuando lo lanza el cron; si el boton no dijera de
      // quien es, cualquiera podria disparar llamadas a SnapTrade sobre las
      // cuentas de los demas y gastarles su cuota.
      body: JSON.stringify({ ref: "main", inputs: { usuario: user.id } }),
    },
  );

  if (!res.ok) {
    const detail = await res.text();
    return NextResponse.json(
      { error: `GitHub dispatch failed (${res.status})`, detail: detail.slice(0, 300) },
      { status: 502 },
    );
  }

  // 204 No Content on success. Record when we asked, so the client can poll
  // for a sync_run that started after this moment.
  return NextResponse.json({ ok: true, dispatchedAt: new Date().toISOString() });
}
