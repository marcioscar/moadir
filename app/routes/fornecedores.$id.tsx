import { data, Link } from "react-router";
import type { Route } from "./+types/fornecedores.$id";
import { alterarFornecedor, obterFornecedor } from "~/db/fornecedores.server";
import { requireMinRole } from "~/lib/auth.server";
import { lerFornecedor } from "~/lib/fornecedor-form.server";
import { centavos, fmtData } from "~/lib/formato";
import { Aviso } from "~/components/aviso";
import { FornecedorFormulario } from "~/components/fornecedor-formulario";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";

export const handle = { title: "Fornecedor" };

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: `${loaderData?.fornecedor.nome ?? "Fornecedor"} — Empac` }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  await requireMinRole(request, "gerente");
  const r = await obterFornecedor(Number(params.id) || 0);
  if (!r) throw data("Fornecedor não encontrado", { status: 404 });
  return r;
}

export async function action({ request, params }: Route.ActionArgs) {
  const usuario = await requireMinRole(request, "gerente");
  const r = await alterarFornecedor(Number(params.id) || 0, lerFornecedor(await request.formData()), usuario.email);
  return r.ok ? { ok: "Fornecedor salvo." } : { erro: r.erro };
}

export default function FornecedorPage({ loaderData, actionData }: Route.ComponentProps) {
  const { fornecedor, produtos, entradas } = loaderData;
  return (
    <main className="mx-auto w-full min-w-0 max-w-3xl space-y-6 p-6">
      <Aviso ok={actionData?.ok} />
      <FornecedorFormulario
        key={fornecedor.id}
        titulo={`Fornecedor ${fornecedor.id}`}
        fornecedor={fornecedor}
        voltar="/fornecedores"
        resultado={actionData}
      />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Últimas entradas de material</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {entradas.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma entrada registrada.</p>}
          <table className="w-full text-sm">
            <tbody className="divide-y">
              {entradas.map((m) => (
                <tr key={m.id}>
                  <td className="py-2 pr-3 tabular-nums">{fmtData(m.data)}</td>
                  <td className="py-2 pr-3">{m.documento} {m.numero}</td>
                  <td className="py-2 pr-3">{m.produtoNome}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">
                    {m.quantidade.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} {m.unidade}
                  </td>
                  <td className="py-2 text-right tabular-nums">{centavos(m.valorCentavos ?? 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
      {produtos.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Produtos que já forneceu ({produtos.length})</CardTitle>
          </CardHeader>
          <CardContent className="max-h-80 overflow-y-auto text-sm">
            <ul className="grid gap-1 sm:grid-cols-2">
              {produtos.map((p) => (
                <li key={p.id}>
                  <Link to={`/produtos/${p.id}`} className="underline-offset-4 hover:underline">P{p.id} - {p.nome}</Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </main>
  );
}
