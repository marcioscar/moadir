import type { Route } from "./+types/api.encomendas.detalhe";
import { buscarDetalheEncomenda } from "~/db/consultas.server";
import { requireUsuario } from "~/lib/auth.server";

export async function loader({ request }: Route.LoaderArgs) {
  await requireUsuario(request);
  const url = new URL(request.url);
  const id = Number(url.searchParams.get("id"));
  if (!id) {
    return Response.json({ erro: "id obrigatório" }, { status: 400 });
  }
  const data = await buscarDetalheEncomenda(id);

  return Response.json(data);
}
