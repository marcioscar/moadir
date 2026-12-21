import { Form, Link, useNavigation } from "react-router";
import type { ClienteDetalhe } from "~/lib/api";
import { formatarDocumento } from "~/regras/documento.ts";
import { Aviso } from "~/components/aviso";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Checkbox } from "~/components/ui/checkbox";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";

const CAMPOS = [
  { nome: "nome", rotulo: "Nome / Razão social", max: 80, largo: true, obrigatorio: true },
  { nome: "fantasia", rotulo: "Nome fantasia", max: 40 },
  { nome: "cnpj", rotulo: "CNPJ ou CPF", max: 20 },
  { nome: "inscricao", rotulo: "Inscrição estadual", max: 20 },
  { nome: "cep", rotulo: "CEP", max: 9 },
  { nome: "endereco", rotulo: "Endereço", max: 80, largo: true },
  { nome: "bairro", rotulo: "Bairro", max: 40 },
  { nome: "cidade", rotulo: "Cidade", max: 40 },
  { nome: "uf", rotulo: "UF", max: 2 },
  { nome: "telefone1", rotulo: "Telefone 1", max: 20 },
  { nome: "telefone2", rotulo: "Telefone 2", max: 20 },
] as const;

export function ClienteFormulario({
  titulo,
  cliente,
  voltar,
  resultado,
}: {
  titulo: string;
  cliente?: ClienteDetalhe;
  voltar: string;
  resultado?: { erro?: string; repetido?: boolean };
}) {
  const ocupado = useNavigation().state !== "idle";
  return (
    <main className="mx-auto w-full min-w-0 max-w-3xl space-y-6 p-6">
      <Aviso erro={resultado?.erro} />
      <Card>
        <CardHeader>
          <CardTitle>{titulo}</CardTitle>
        </CardHeader>
        <CardContent>
          <Form method="post" className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              {CAMPOS.map((c) => (
                <div key={c.nome} className={"largo" in c ? "sm:col-span-2" : undefined}>
                  <Label htmlFor={c.nome}>
                    {c.rotulo} {"obrigatorio" in c && <span className="text-destructive">*</span>}
                  </Label>
                  <Input
                    id={c.nome}
                    name={c.nome}
                    maxLength={c.max}
                    required={"obrigatorio" in c}
                    defaultValue={c.nome === "cnpj" ? formatarDocumento(cliente?.cnpj ?? "") : (cliente?.[c.nome] ?? "")}
                    className="mt-1"
                  />
                </div>
              ))}
            </div>
            {resultado?.repetido && (
              <label className="flex items-center gap-2 text-sm">
                <Checkbox name="aceitarRepetido" />
                Salvar mesmo assim, com o documento repetido
              </label>
            )}
            <div className="flex justify-end gap-2">
              <Button asChild variant="ghost">
                <Link to={voltar}>Cancelar</Link>
              </Button>
              <Button type="submit" disabled={ocupado}>Salvar</Button>
            </div>
          </Form>
        </CardContent>
      </Card>
    </main>
  );
}
