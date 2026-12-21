import { redirect } from "react-router";
import type { Route } from "./+types/fornecedores.novo";
import { criarFornecedor } from "~/db/fornecedores.server";
import { requireMinRole } from "~/lib/auth.server";
import { lerFornecedor } from "~/lib/fornecedor-form.server";
import { FornecedorFormulario } from "~/components/fornecedor-formulario";

export const handle = { title: "Novo Fornecedor" };

export function meta({}: Route.MetaArgs) {
  return [{ title: "Novo Fornecedor — Empac" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  await requireMinRole(request, "gerente");
  return null;
}

export async function action({ request }: Route.ActionArgs) {
  const usuario = await requireMinRole(request, "gerente");
  const r = await criarFornecedor(lerFornecedor(await request.formData()), usuario.email);
  if (!r.ok) return { erro: r.erro };
  throw redirect(`/fornecedores/${r.id}`);
}

export default function NovoFornecedor({ actionData }: Route.ComponentProps) {
  return (
    <main className="mx-auto w-full min-w-0 max-w-3xl p-6">
      <FornecedorFormulario titulo="Novo fornecedor" voltar="/fornecedores" resultado={actionData} />
    </main>
  );
}
