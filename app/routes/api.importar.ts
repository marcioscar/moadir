import type { Route } from "./+types/api.importar";
import { guardarParte, importar } from "~/db/importacao.server";
import { requireAdmin } from "~/lib/auth.server";

/** Recebe as partes do arquivo e, no fim, o pedido de simular ou importar. */
export async function action({ request }: Route.ActionArgs) {
  const usuario = await requireAdmin(request);
  const fd = await request.formData();
  const envio = String(fd.get("envio") ?? "");
  const parte = fd.get("parte");
  if (parte instanceof Blob) {
    await guardarParte(envio, Number(fd.get("indice")), parte);
    return Response.json({ ok: true });
  }
  return Response.json(await importar(envio, Number(fd.get("partes")), {
    simular: fd.get("acao") !== "importar", preferir: String(fd.get("preferir")), autor: usuario.email,
  }));
}
