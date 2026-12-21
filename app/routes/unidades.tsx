import React from "react";
import { Form, useNavigation } from "react-router";
import { RulerIcon } from "lucide-react";
import type { Route } from "./+types/unidades";
import { alterarCasas, criarUnidade, excluirUnidade, listarUnidades } from "~/db/grupos.server";
import { requireMinRole } from "~/lib/auth.server";
import { Aviso } from "~/components/aviso";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";

export const handle = { title: "Unidades" };

export function meta({}: Route.MetaArgs) {
  return [{ title: "Unidades — Empac" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  await requireMinRole(request, "gerente");
  return { unidades: await listarUnidades() };
}

export async function action({ request }: Route.ActionArgs) {
  const usuario = await requireMinRole(request, "gerente");
  const fd = await request.formData();
  const codigo = String(fd.get("codigo") ?? "");
  const casas = Number(fd.get("casas") ?? Number.NaN);
  const acao = fd.get("acao");
  const r = acao === "criar" ? await criarUnidade(codigo, casas, usuario.email)
    : acao === "excluir" ? await excluirUnidade(codigo, usuario.email)
    : await alterarCasas(codigo, casas, usuario.email);
  if (!r.ok) return { erro: r.erro };
  return { ok: `Unidade ${codigo.trim().toUpperCase()} ${acao === "criar" ? "criada" : acao === "excluir" ? "excluída" : "alterada"}.` };
}

const EXEMPLO = ["1", "1,5", "1,25", "1,255"];

function Casas({ id, valor }: { id?: string; valor: number }) {
  return (
    <select id={id} name="casas" defaultValue={valor} aria-label="Casas decimais" className="h-9 rounded-md border border-input bg-transparent px-3 text-sm">
      {EXEMPLO.map((e, i) => <option key={e} value={i}>{i} (ex.: {e})</option>)}
    </select>
  );
}

export default function UnidadesPage({ loaderData, actionData }: Route.ComponentProps) {
  const ocupado = useNavigation().state !== "idle";
  const nova = React.useRef<HTMLFormElement>(null);
  React.useEffect(() => {
    if (actionData && "ok" in actionData) nova.current?.reset();
  }, [actionData]);
  return (
    <main className="mx-auto w-full min-w-0 max-w-3xl space-y-6 p-6">
      <div className="flex items-center gap-3">
        <RulerIcon className="size-6" />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Unidades</h1>
          <p className="text-sm text-muted-foreground">
            Unidade em uso não muda de casas decimais nem é excluída, porque isso alteraria o que já foi lançado.
          </p>
        </div>
      </div>
      <Aviso {...actionData} />
      <Card>
        <CardHeader><CardTitle className="text-base">Nova unidade</CardTitle></CardHeader>
        <CardContent>
          <Form method="post" ref={nova} className="flex flex-wrap items-end gap-4">
            <div>
              <Label htmlFor="codigo">Código</Label>
              <Input id="codigo" name="codigo" required maxLength={3} pattern="[A-Za-z][A-Za-z0-9]*" className="mt-1 w-28 uppercase" />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="casas">Casas decimais</Label>
              <Casas id="casas" valor={0} />
            </div>
            <Button type="submit" name="acao" value="criar" disabled={ocupado}>Criar</Button>
          </Form>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b text-left text-muted-foreground">
              <tr>
                <th className="py-2 pr-4 font-medium">Código</th>
                <th className="py-2 pr-4 font-medium">Casas decimais</th>
                <th className="py-2 pr-4 text-right font-medium">Produtos</th>
                <th />
              </tr>
            </thead>
            <tbody className="divide-y">
              {loaderData.unidades.map((u) => (
                <tr key={u.codigo} className="h-12">
                  <td className="pr-4 font-mono font-medium">{u.codigo}</td>
                  <td className="pr-4">
                    {u.emUso ? u.casas : (
                      <Form method="post" className="flex gap-1">
                        <input type="hidden" name="codigo" value={u.codigo} />
                        <Casas key={u.casas} valor={u.casas} />
                        <Button type="submit" name="acao" value="alterar" variant="ghost" size="sm" disabled={ocupado}>Salvar</Button>
                      </Form>
                    )}
                  </td>
                  <td className="pr-4 text-right tabular-nums">{u.produtos}</td>
                  <td className="text-right">
                    {u.emUso ? <span className="text-xs text-muted-foreground">em uso</span> : (
                      <Form method="post">
                        <input type="hidden" name="codigo" value={u.codigo} />
                        <Button type="submit" name="acao" value="excluir" variant="ghost" size="sm" disabled={ocupado}>Excluir</Button>
                      </Form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </main>
  );
}
