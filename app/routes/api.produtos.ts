import type { Route } from "./+types/api.produtos";
import { listarProdutos } from "~/db/consultas.server";
import { requireUsuario } from "~/lib/auth.server";

export async function loader({ request }: Route.LoaderArgs) {
  await requireUsuario(request);
  const url = new URL(request.url);
  const nome = url.searchParams.get("nome") ?? "";
  const limite = Math.min(Number(url.searchParams.get("limite") ?? 20), 50);
  const data = await listarProdutos({ nome, limite });
  return Response.json(data);
}
