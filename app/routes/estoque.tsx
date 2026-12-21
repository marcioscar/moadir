import React from "react";
import { Link } from "react-router";
import { BoxesIcon } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";
import type { Route } from "./+types/estoque";
import { posicaoDoEstoque } from "~/db/estoque.server";
import { requireMinRole } from "~/lib/auth.server";
import { centavos, fmtQtd } from "~/lib/formato";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { DataTable } from "~/components/ui/data-table";

export const handle = { title: "Estoque" };

export function meta({}: Route.MetaArgs) {
  return [{ title: "Estoque — Empac" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  await requireMinRole(request, "gerente");
  return posicaoDoEstoque();
}

type Material = Route.ComponentProps["loaderData"]["materiais"][number];
const direita = { className: "text-right tabular-nums", headerClassName: "text-right" };
const abaixo = (m: Material) => m.minimo > 0 && m.saldo < m.minimo;

const columns: ColumnDef<Material>[] = [
  { accessorKey: "id", header: "Cód.", size: 80 },
  {
    accessorKey: "nome",
    header: "Material",
    cell: ({ row }) => (
      <Link to={`/estoque/${row.original.id}`} className="font-medium underline underline-offset-4">{row.original.nome}</Link>
    ),
  },
  { accessorKey: "grupo", header: "Grupo" },
  { accessorKey: "local", header: "Local", cell: ({ row }) => row.original.local || "—" },
  {
    accessorKey: "saldo",
    header: "Saldo",
    meta: direita,
    cell: ({ row: { original: m } }) => (
      <span className={abaixo(m) ? "font-medium text-destructive" : undefined} title={abaixo(m) ? `Mínimo: ${fmtQtd(m.minimo)}` : undefined}>
        {fmtQtd(m.saldo, m.casas)} {m.unidade}
      </span>
    ),
  },
  { accessorKey: "custoCentavos", header: "Custo", meta: direita, cell: ({ row }) => centavos(row.original.custoCentavos) },
  { accessorKey: "valorCentavos", header: "Valor", meta: direita, cell: ({ row }) => centavos(row.original.valorCentavos) },
];

const FILTROS = { saldo: "Com saldo", minimo: "Abaixo do mínimo", todos: "Todos" } as const;

export default function EstoquePage({ loaderData }: Route.ComponentProps) {
  const { materiais, prontos } = loaderData;
  const [filtro, setFiltro] = React.useState<keyof typeof FILTROS>("saldo");
  const lista = React.useMemo(
    () => materiais.filter((m) => (filtro === "saldo" ? m.saldo !== 0 : filtro === "minimo" ? abaixo(m) : true)),
    [materiais, filtro],
  );
  const total = materiais.reduce((t, m) => t + m.valorCentavos, 0);
  return (
    <main className="mx-auto w-full min-w-0 max-w-6xl space-y-6 p-6">
      <div className="flex flex-wrap items-center gap-3">
        <BoxesIcon className="size-6" />
        <div className="flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">Estoque</h1>
          <p className="text-sm text-muted-foreground">
            Materiais em estoque: <strong className="text-foreground">{centavos(total)}</strong> ao custo desta semana.
          </p>
        </div>
        <Button asChild variant="outline" size="sm"><Link to="/estoque/movimento">Movimento do dia</Link></Button>
        <Button asChild size="sm"><Link to="/estoque/contagem">Fazer contagem</Link></Button>
      </div>
      <Card>
        <CardContent>
          <DataTable
            key={filtro}
            columns={columns}
            data={lista}
            pageSize={25}
            searchPlaceholder="Buscar por material, código, grupo, local..."
            emptyMessage="Nenhum material nesta situação."
            toolbar={
              <div className="flex gap-1">
                {(Object.keys(FILTROS) as (keyof typeof FILTROS)[]).map((f) => (
                  <Button key={f} type="button" size="sm" variant={f === filtro ? "default" : "outline"} onClick={() => setFiltro(f)}>
                    {FILTROS[f]}
                  </Button>
                ))}
              </div>
            }
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Produtos prontos, esperando entrega <Badge variant="secondary">{prontos.length}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {prontos.length === 0 && <p className="text-sm text-muted-foreground">Nenhum.</p>}
          <table className="w-full text-sm">
            <tbody className="divide-y">
              {prontos.map((e) => (
                <tr key={e.id}>
                  <td className="py-2 pr-3">
                    <Link to={`/entregas/${e.id}`} className="font-mono underline underline-offset-4">{e.id}</Link>
                  </td>
                  <td className="py-2 pr-3">{e.produto}</td>
                  <td className="py-2 pr-3">{e.clienteNome}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{fmtQtd(e.saldo)} {e.unidade}</td>
                  <td className="py-2 text-right tabular-nums">{centavos(e.valorCentavos)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </main>
  );
}
