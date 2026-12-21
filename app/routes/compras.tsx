import { Link } from "react-router";
import { ShoppingCartIcon } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";
import type { Route } from "./+types/compras";
import { listarCompras } from "~/db/compras.server";
import { requireMinRole } from "~/lib/auth.server";
import { centavos, fmtData } from "~/lib/formato";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { DataTable } from "~/components/ui/data-table";

export const handle = { title: "Compras" };

export function meta({}: Route.MetaArgs) {
  return [{ title: "Compras — Empac" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  await requireMinRole(request, "gerente");
  const pedidos = await listarCompras();
  return { pedidos: pedidos.map((p) => ({ ...p, produtos: p.itens.map((i) => i.nome).join(", ") })) };
}

type Pedido = Route.ComponentProps["loaderData"]["pedidos"][number];

const columns: ColumnDef<Pedido>[] = [
  {
    accessorKey: "numero",
    header: "Nº",
    size: 90,
    cell: ({ row }) => (
      <Link to={`/compras/${row.original.numero}`} className="font-mono underline underline-offset-4">
        {row.original.numero}
      </Link>
    ),
  },
  { accessorKey: "fornecedorNome", header: "Fornecedor" },
  { accessorKey: "produtos", header: "Produtos" },
  { accessorKey: "dataPedido", header: "Pedido", cell: ({ row }) => fmtData(row.original.dataPedido) },
  {
    accessorKey: "dataEntrega",
    header: "Previsão",
    cell: ({ row }) => (
      <span className={row.original.atrasado ? "font-medium text-destructive" : undefined}>
        {fmtData(row.original.dataEntrega)}
        {row.original.atrasado && " (atrasado)"}
      </span>
    ),
  },
  { accessorKey: "total", header: "Total", cell: ({ row }) => (row.original.total ? centavos(row.original.total * 100) : "—") },
  { accessorKey: "situacao", header: "Situação", cell: ({ row }) => <Badge variant="outline">{row.original.situacao}</Badge> },
];

export default function ComprasPage({ loaderData }: Route.ComponentProps) {
  return (
    <main className="mx-auto w-full min-w-0 max-w-6xl space-y-6 p-6">
      <div className="flex items-center gap-3">
        <ShoppingCartIcon className="size-6" />
        <div className="flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">Compras</h1>
          <p className="text-sm text-muted-foreground">Pedidos de material aos fornecedores.</p>
        </div>
        <Button asChild size="sm">
          <Link to="/compras/nova">Novo pedido</Link>
        </Button>
      </div>
      <Card>
        <CardContent>
          <DataTable
            columns={columns}
            data={loaderData.pedidos}
            searchPlaceholder="Buscar por número, fornecedor, produto..."
            emptyMessage="Nenhum pedido de compra ainda."
          />
        </CardContent>
      </Card>
    </main>
  );
}
