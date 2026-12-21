import { Form, Link, useNavigation } from "react-router";
import type { ReactNode } from "react";
import { formatarDocumento } from "~/regras/documento.ts";
import { Aviso } from "~/components/aviso";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Checkbox } from "~/components/ui/checkbox";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";

export type CampoCadastro = { nome: string; rotulo: string; max: number; largo?: boolean; obrigatorio?: boolean };

/** Formulário dos cadastros de cliente e de fornecedor. */
export function CadastroFormulario({
  titulo,
  campos,
  valores,
  voltar,
  resultado,
  children,
}: {
  titulo: string;
  campos: readonly CampoCadastro[];
  valores?: Record<string, unknown>;
  voltar: string;
  resultado?: { erro?: string; repetido?: boolean };
  children?: ReactNode;
}) {
  const ocupado = useNavigation().state !== "idle";
  const valor = (nome: string) => String(valores?.[nome] ?? "");
  return (
      <Card>
        <CardHeader>
          <CardTitle>{titulo}</CardTitle>
        </CardHeader>
        <CardContent>
          <Form method="post" className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              {campos.map((c) => (
                <div key={c.nome} className={c.largo ? "sm:col-span-2" : undefined}>
                  <Label htmlFor={c.nome}>
                    {c.rotulo} {c.obrigatorio && <span className="text-destructive">*</span>}
                  </Label>
                  <Input
                    id={c.nome}
                    name={c.nome}
                    maxLength={c.max}
                    required={c.obrigatorio}
                    defaultValue={c.nome === "cnpj" ? formatarDocumento(valor("cnpj")) : valor(c.nome)}
                    className="mt-1"
                  />
                </div>
              ))}
            </div>
            {children}
            {resultado?.erro && <Aviso erro={resultado.erro} />}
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
  );
}
