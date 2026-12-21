import { redirect } from "react-router";
import type { Route } from "./+types/clientes.novo";
import { criarCliente } from "~/db/clientes.server";
import { requireMinRole } from "~/lib/auth.server";
import { lerCliente } from "~/lib/cliente-form.server";
import { ClienteFormulario } from "~/components/cliente-formulario";

export const handle = { title: "Novo Cliente" };

export function meta({}: Route.MetaArgs) {
  return [{ title: "Novo Cliente — Empac" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  await requireMinRole(request, "gerente");
  return null;
}

export async function action({ request }: Route.ActionArgs) {
  const usuario = await requireMinRole(request, "gerente");
  const r = await criarCliente(lerCliente(await request.formData()), usuario.email);
  if (!r.ok) return r;
  throw redirect(`/clientes/${r.id}`);
}

export default function NovoCliente({ actionData }: Route.ComponentProps) {
  return <ClienteFormulario titulo="Novo cliente" voltar="/clientes" resultado={actionData} />;
}
