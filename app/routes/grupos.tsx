import React from "react";
import { Form, useNavigation } from "react-router";
import { FolderTreeIcon } from "lucide-react";
import type { Route } from "./+types/grupos";
import { arvoreDeGrupos, criarGrupo, excluirGrupo, nomearGrupo } from "~/db/grupos.server";
import { requireMinRole } from "~/lib/auth.server";
import { cn } from "~/lib/utils";
import { Aviso } from "~/components/aviso";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";

export const handle = { title: "Grupos de Produtos" };

export function meta({}: Route.MetaArgs) {
  return [{ title: "Grupos de Produtos — Empac" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  await requireMinRole(request, "gerente");
  return { nos: await arvoreDeGrupos() };
}

export async function action({ request }: Route.ActionArgs) {
  const usuario = await requireMinRole(request, "gerente");
  const fd = await request.formData();
  const t = (k: string) => String(fd.get(k) ?? "");
  if (t("acao") === "criar") {
    const r = await criarGrupo(t("pai"), t("nome"), usuario.email);
    return r.ok ? { ok: `${t("nome").trim()} criado com o código ${r.codigo}.` } : { erro: r.erro };
  }
  const excluir = t("acao") === "excluir";
  const r = excluir ? await excluirGrupo(t("codigo"), usuario.email) : await nomearGrupo(t("codigo"), t("nome"), usuario.email);
  return r.ok ? { ok: excluir ? `${t("codigo")} excluído.` : "Nome gravado." } : { erro: r.erro };
}

type No = Route.ComponentProps["loaderData"]["nos"][number];

function Linha({ no, temFilhos, editando, editar }: { no: No; temFilhos: boolean; editando: boolean; editar: (c: string) => void }) {
  const ocupado = useNavigation().state !== "idle";
  return (
    <li className={cn("flex min-h-10 flex-wrap items-center gap-2 py-1", no.nivel === 2 && "pl-6 font-medium", no.nivel === 3 && "pl-12", no.nivel === 1 && "text-base font-semibold")}>
      <span className="w-16 font-mono text-xs font-normal text-muted-foreground">{no.codigo.replace(/(\.0)+$/, "")}</span>
      {editando ? (
        <Form method="post" className="flex flex-1 gap-2">
          <input type="hidden" name="codigo" value={no.codigo} />
          <Input name="nome" defaultValue={no.nome ?? ""} maxLength={40} required autoFocus aria-label={`Nome de ${no.codigo}`} className="h-8 max-w-xs" />
          <Button type="submit" name="acao" value="nomear" size="sm" disabled={ocupado}>Salvar</Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => editar("")}>Cancelar</Button>
        </Form>
      ) : (
        <>
          <span className="flex-1">{no.nome ?? <Badge variant="outline" className="border-amber-400 text-amber-700">sem nome</Badge>}</span>
          <span className="text-sm font-normal tabular-nums text-muted-foreground">{no.produtos} produto(s)</span>
          <Button type="button" variant="ghost" size="sm" onClick={() => editar(no.codigo)}>{no.nome ? "Renomear" : "Dar nome"}</Button>
          {no.nome && !no.produtos && !temFilhos && (
            <Form method="post">
              <input type="hidden" name="codigo" value={no.codigo} />
              <Button type="submit" name="acao" value="excluir" variant="ghost" size="sm" disabled={ocupado}>Excluir</Button>
            </Form>
          )}
        </>
      )}
    </li>
  );
}

export default function GruposPage({ loaderData, actionData }: Route.ComponentProps) {
  const { nos } = loaderData;
  const ocupado = useNavigation().state !== "idle";
  const [editando, setEditando] = React.useState("");
  const novo = React.useRef<HTMLFormElement>(null);
  const semNome = nos.filter((n) => !n.nome).length;

  React.useEffect(() => {
    if (actionData && "ok" in actionData) {
      setEditando("");
      novo.current?.reset();
    }
  }, [actionData]);

  return (
    <main className="mx-auto w-full min-w-0 max-w-4xl space-y-6 p-6">
      <div className="flex items-center gap-3">
        <FolderTreeIcon className="size-6" />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Grupos de Produtos</h1>
          <p className="text-sm text-muted-foreground">
            Grupo, classe e família. O produto fica sempre numa família.
            {semNome > 0 && <strong className="text-amber-700"> {semNome} código(s) em uso ainda sem nome.</strong>}
          </p>
        </div>
      </div>
      <Aviso {...actionData} />
      <Card>
        <CardHeader><CardTitle className="text-base">Novo</CardTitle></CardHeader>
        <CardContent>
          <Form method="post" ref={novo} className="grid items-end gap-4 sm:grid-cols-[1fr_1fr_auto]">
            <div>
              <Label htmlFor="pai">Dentro de</Label>
              <select id="pai" name="pai" className="mt-1 h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm">
                <option value="">Nenhum (cria um grupo principal)</option>
                {nos.filter((n) => n.nivel < 3 && n.nome).map((n) => (
                  <option key={n.codigo} value={n.codigo}>{n.nivel === 2 ? "\u00a0\u00a0\u00a0\u00a0" : ""}{n.codigo.replace(/(\.0)+$/, "")} {n.nome}</option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="nome">Nome</Label>
              <Input id="nome" name="nome" required maxLength={40} className="mt-1" />
            </div>
            <Button type="submit" name="acao" value="criar" disabled={ocupado}>Criar</Button>
          </Form>
        </CardContent>
      </Card>
      <Card>
        <CardContent>
          <ul className="divide-y">
            {nos.map((n, i) => (
              <Linha key={n.codigo} no={n} temFilhos={(nos[i + 1]?.nivel ?? 1) > n.nivel} editando={editando === n.codigo} editar={setEditando} />
            ))}
          </ul>
        </CardContent>
      </Card>
      <p className="text-xs text-muted-foreground">
        A guia de serviço só aceita materiais da classe 1.1 (polietileno e mistura) e da família 1.3.13 (pigmento).
      </p>
    </main>
  );
}
