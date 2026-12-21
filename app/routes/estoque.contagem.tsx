import React from "react";
import { Form, Link, useNavigation } from "react-router";
import type { Route } from "./+types/estoque.contagem";
import { posicaoDoEstoque, registrarContagem } from "~/db/estoque.server";
import { requireMinRole } from "~/lib/auth.server";
import { fmtQtd } from "~/lib/formato";
import { Aviso } from "~/components/aviso";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";

export const handle = { title: "Contagem de Estoque" };

export function meta({}: Route.MetaArgs) {
  return [{ title: "Contagem de Estoque — Empac" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  await requireMinRole(request, "gerente");
  const todos = new URL(request.url).searchParams.has("todos");
  const { materiais } = await posicaoDoEstoque();
  // na ordem em que a pessoa anda pelo depósito
  const lista = materiais
    .filter((m) => todos || m.saldo !== 0)
    .sort((a, b) => a.grupo.localeCompare(b.grupo) || a.local.localeCompare(b.local) || a.nome.localeCompare(b.nome));
  return { todos, materiais: lista };
}

export async function action({ request }: Route.ActionArgs) {
  const usuario = await requireMinRole(request, "gerente");
  const fd = await request.formData();
  const itens = [];
  for (const [chave, valor] of fd) {
    if (!chave.startsWith("c_") || valor === "") continue;
    const produtoId = Number(chave.slice(2));
    itens.push({ produtoId, contado: Number(valor), saldoVisto: Number(fd.get(`s_${produtoId}`)) });
  }
  const r = await registrarContagem(itens, String(fd.get("motivo") ?? ""), usuario.email);
  if (!r.ok) return { erro: r.erro };
  return {
    ok: `Contagem gravada: ${r.ajustados} saldo(s) corrigido(s), ${r.iguais} já certo(s).`,
    erro: r.mudaram?.length
      ? `O saldo mudou enquanto você contava, confira de novo: ${r.mudaram.join(", ")}.`
      : undefined,
  };
}

export default function ContagemPage({ loaderData, actionData }: Route.ComponentProps) {
  const { materiais, todos } = loaderData;
  const ocupado = useNavigation().state !== "idle";
  const [contado, setContado] = React.useState<Record<number, string>>({});
  const preenchidos = Object.values(contado).filter((v) => v !== "").length;

  React.useEffect(() => {
    if (actionData?.ok) {
      setContado({});
      window.scrollTo(0, 0);
    }
  }, [actionData]);

  return (
    <main className="mx-auto w-full min-w-0 max-w-4xl space-y-4 p-6 print:max-w-none print:p-0">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">Contagem de Estoque</h1>
          <p className="text-sm text-muted-foreground print:hidden">
            Digite só o que foi contado. O que ficar em branco não muda.
          </p>
        </div>
        <div className="flex gap-2 print:hidden">
          <Button asChild variant="outline" size="sm">
            <Link to={todos ? "/estoque/contagem" : "?todos=1"}>{todos ? "Só com saldo" : "Incluir sem saldo"}</Link>
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>Imprimir folha</Button>
        </div>
      </div>
      <Aviso ok={actionData?.ok} />
      <Aviso erro={actionData?.erro} />
      <Form method="post" className="space-y-4">
        <table className="w-full text-sm">
          <thead className="border-b text-muted-foreground">
            <tr>
              <th className="py-2 pr-3 text-left font-medium">Local</th>
              <th className="py-2 pr-3 text-left font-medium">Material</th>
              <th className="py-2 pr-3 text-right font-medium">No sistema</th>
              <th className="w-36 py-2 text-left font-medium">Contado</th>
              <th className="w-28 py-2 text-right font-medium print:hidden">Diferença</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {materiais.map((m, i) => {
              const v = contado[m.id] ?? "";
              const dif = v === "" ? 0 : Number((Number(v) - m.saldo).toFixed(m.casas));
              return (
                <React.Fragment key={m.id}>
                  {m.grupo !== materiais[i - 1]?.grupo && (
                    <tr><td colSpan={5} className="bg-muted/50 px-2 py-1 font-medium">{m.grupo}</td></tr>
                  )}
                  <tr>
                    <td className="py-1.5 pr-3 font-mono text-xs">{m.local || "—"}</td>
                    <td className="py-1.5 pr-3">P{m.id} - {m.nome}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{fmtQtd(m.saldo, m.casas)} {m.unidade}</td>
                    <td className="py-1.5">
                      <input type="hidden" name={`s_${m.id}`} value={m.saldo} />
                      <Input
                        name={`c_${m.id}`}
                        type="number"
                        min="0"
                        step={1 / 10 ** m.casas}
                        value={v}
                        onChange={(e) => setContado((c) => ({ ...c, [m.id]: e.target.value }))}
                        aria-label={`Contado de ${m.nome}`}
                        className="h-8"
                      />
                    </td>
                    <td className={`py-1.5 text-right tabular-nums print:hidden ${dif < 0 ? "text-destructive" : ""}`}>
                      {v === "" ? "" : dif === 0 ? "certo" : `${dif > 0 ? "+" : ""}${fmtQtd(dif, m.casas)}`}
                    </td>
                  </tr>
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
        <div className="sticky bottom-0 flex items-center gap-3 border-t bg-background py-3 print:hidden">
          <Input name="motivo" maxLength={100} placeholder="Observação (opcional)" aria-label="Observação" />
          <Button type="submit" disabled={ocupado || preenchidos === 0}>Gravar {preenchidos || ""} contagem(ns)</Button>
        </div>
      </Form>
    </main>
  );
}
