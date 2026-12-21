import type { Route } from "./+types/api.cliente";
import { obterCliente } from "~/db/consultas.server";
import { requireUsuario } from "~/lib/auth.server";

export async function loader({ request }: Route.LoaderArgs) {
  await requireUsuario(request);
  const url = new URL(request.url);
  const id = Number(url.searchParams.get("id") ?? 0);
  if (!id) return Response.json({ erro: "id obrigatório" });
  try {
    const data = await obterCliente(id);
    return Response.json(data);
  } catch {
    return Response.json({ erro: "cliente não encontrado" });
  }
}
