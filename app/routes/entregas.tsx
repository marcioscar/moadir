import { Link } from "react-router";
import { TruckIcon } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";
import type { Route } from "./+types/entregas";
import { listarParaEntrega } from "~/db/consultas.server";
import { requireUsuario } from "~/lib/auth.server";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { DataTable } from "~/components/ui/data-table";

export const handle = { title: "Produção e Entrega" };

export function meta({}: Route.MetaArgs) {
  return [{ title: "Produção e Entrega — Empac" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  await requireUsuario(request);
  return { encomendas: await listarParaEntrega() };
}

type Encomenda = Route.ComponentProps["loaderData"]["encomendas"][number];
const qtd = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

const columns: ColumnDef<Encomenda>[] = [
  {
    accessorKey: "id",
    header: "Nº",
    size: 80,
    cell: ({ row }) => (
      <span className="font-mono text-muted-foreground">{String(row.original.id).padStart(4, "0")}</span>
    ),
  },
  {
    accessorKey: "produto",
    header: "Produto",
    cell: ({ row }) => <span className="font-medium">{row.original.produto}</span>,
  },
  { accessorKey: "clienteNome", header: "Cliente" },
  {
    accessorKey: "estadoNome",
    header: "Estágio",
    size: 130,
    cell: ({ row }) => <Badge variant="outline">{row.original.estadoNome}</Badge>,
  },
  {
    accessorKey: "qtdPedida",
    header: "Pedida",
    cell: ({ row }) => `${qtd(row.original.qtdPedida)} ${row.original.unidade}`,
  },
  {
    accessorKey: "qtdProduzida",
    header: "Pronta em estoque",
    cell: ({ row }) => (row.original.qtdProduzida > 0 ? qtd(row.original.qtdProduzida) : "—"),
  },
  {
    id: "acoes",
    header: "",
    size: 120,
    cell: ({ row }) => (
      <Button asChild variant="outline" size="sm">
        <Link to={`/entregas/${row.original.id}`}>
          <TruckIcon className="size-3.5" />
          Abrir
        </Link>
      </Button>
    ),
  },
];

export default function EntregasPage({ loaderData }: Route.ComponentProps) {
  const { encomendas } = loaderData;
  return (
    <main className="mx-auto w-full min-w-0 max-w-6xl space-y-6 p-6">
      <div className="flex items-center gap-3">
        <TruckIcon className="size-6" />
        <div className="flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">Produção e Entrega</h1>
          <p className="text-sm text-muted-foreground">
            Escolha a encomenda para registrar o que ficou pronto ou o que saiu para o cliente.
          </p>
        </div>
        <Badge variant="secondary">{encomendas.length} a entregar</Badge>
      </div>
      <Card>
        <CardContent>
          <DataTable
            columns={columns}
            data={encomendas}
            searchPlaceholder="Buscar por número, produto, cliente..."
            emptyMessage="Nenhuma encomenda a entregar."
          />
        </CardContent>
      </Card>
    </main>
  );
}
