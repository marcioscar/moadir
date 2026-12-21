import { Link } from "react-router";
import { ContactIcon } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";
import type { Route } from "./+types/fornecedores";
import { listarFornecedores } from "~/db/fornecedores.server";
import { requireMinRole } from "~/lib/auth.server";
import { fmtData } from "~/lib/formato";
import { formatarDocumento } from "~/regras/documento.ts";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { DataTable } from "~/components/ui/data-table";

export const handle = { title: "Fornecedores" };

export function meta({}: Route.MetaArgs) {
  return [{ title: "Fornecedores — Empac" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  await requireMinRole(request, "gerente");
  return { fornecedores: await listarFornecedores() };
}

type Fornecedor = Route.ComponentProps["loaderData"]["fornecedores"][number];

const columns: ColumnDef<Fornecedor>[] = [
  { accessorKey: "id", header: "Cód.", size: 80 },
  {
    accessorKey: "nome",
    header: "Nome",
    cell: ({ row }) => (
      <span className="flex items-center gap-2">
        <Link to={`/fornecedores/${row.original.id}`} className="font-medium underline underline-offset-4">
          {row.original.nome}
        </Link>
        {!row.original.ativo && <Badge variant="outline">Desativado</Badge>}
      </span>
    ),
  },
  { accessorKey: "cnpj", header: "CNPJ / CPF", cell: ({ row }) => formatarDocumento(row.original.cnpj ?? "") || "—" },
  { accessorKey: "contato", header: "Contato", cell: ({ row }) => row.original.contato || "—" },
  { accessorKey: "telefone", header: "Telefone", cell: ({ row }) => row.original.telefone || "—" },
  {
    accessorKey: "ultimaEntrada",
    header: "Última entrada",
    cell: ({ row }) => (row.original.ultimaEntrada ? fmtData(row.original.ultimaEntrada) : "—"),
  },
];

export default function FornecedoresPage({ loaderData }: Route.ComponentProps) {
  return (
    <main className="mx-auto w-full min-w-0 max-w-5xl space-y-6 p-6">
      <div className="flex items-center gap-3">
        <ContactIcon className="size-6" />
        <div className="flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">Fornecedores</h1>
          <p className="text-sm text-muted-foreground">De quem a fábrica compra material.</p>
        </div>
        <Button asChild size="sm">
          <Link to="/fornecedores/novo">Novo fornecedor</Link>
        </Button>
      </div>
      <Card>
        <CardContent>
          <DataTable
            columns={columns}
            data={loaderData.fornecedores}
            searchPlaceholder="Buscar por nome, CNPJ, contato..."
            emptyMessage="Nenhum fornecedor encontrado."
          />
        </CardContent>
      </Card>
    </main>
  );
}
