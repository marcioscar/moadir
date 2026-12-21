import { data, redirect } from "react-router";
import type { Route } from "./+types/clientes.$id.editar";
import { alterarCliente } from "~/db/clientes.server";
import { obterCliente } from "~/db/consultas.server";
import { requireMinRole } from "~/lib/auth.server";
import { lerCliente } from "~/lib/cliente-form.server";
import { ClienteFormulario } from "~/components/cliente-formulario";

export const handle = { title: "Editar Cliente" };

export function meta({ params }: Route.MetaArgs) {
  return [{ title: `Editar Cliente ${params.id} — Empac` }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  await requireMinRole(request, "gerente");
  const cliente = await obterCliente(Number(params.id) || 0);
  if (!cliente.nome) throw data("Cliente não encontrado", { status: 404 });
  return cliente;
}

export async function action({ request, params }: Route.ActionArgs) {
  const usuario = await requireMinRole(request, "gerente");
  const r = await alterarCliente(Number(params.id) || 0, lerCliente(await request.formData()), usuario.email);
  if (!r.ok) return r;
  throw redirect(`/clientes/${params.id}`);
}

export default function EditarCliente({ loaderData, actionData }: Route.ComponentProps) {
  return (
    <ClienteFormulario
      titulo={`Cliente ${loaderData.id}`}
      cliente={loaderData}
      voltar={`/clientes/${loaderData.id}`}
      resultado={actionData}
    />
  );
}
