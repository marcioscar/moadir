import { data, Form, Link, redirect, useNavigation } from "react-router";
import type { Route } from "./+types/extrusoras.$id";
import { obterExtrusora, salvarExtrusora } from "~/db/extrusoras.server";
import { requireMinRole } from "~/lib/auth.server";
import { RESINAS } from "~/regras/extrusora.ts";
import { Aviso } from "~/components/aviso";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Checkbox } from "~/components/ui/checkbox";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";

export const handle = { title: "Extrusora" };

export function meta({ params }: Route.MetaArgs) {
  return [{ title: `${params.id === "nova" ? "Nova extrusora" : `Extrusora ${params.id}`} — Empac` }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  await requireMinRole(request, "gerente");
  if (params.id === "nova") return { extrusora: null };
  const extrusora = await obterExtrusora(Number(params.id) || 0);
  if (!extrusora) throw data("Extrusora não encontrada", { status: 404 });
  return { extrusora };
}

export async function action({ request, params }: Route.ActionArgs) {
  const usuario = await requireMinRole(request, "gerente");
  const fd = await request.formData();
  const n = (k: string) => Number(fd.get(k) || 0);
  const nova = params.id === "nova";
  const r = await salvarExtrusora(
    {
      id: nova ? n("id") : Number(params.id), larguraMin: n("larguraMin"), larguraMax: n("larguraMax"), kgPorHora: n("kgPorHora"),
      refileLateral: fd.has("refileLateral"), refileCentral: fd.has("refileCentral"), corona: fd.has("corona"),
      resinas: fd.getAll("resina").map(String),
    },
    nova,
    usuario.email,
  );
  if (!r.ok) return { erro: r.erro };
  throw redirect("/extrusoras");
}

export default function ExtrusoraPage({ loaderData, actionData }: Route.ComponentProps) {
  const m = loaderData.extrusora;
  const ocupado = useNavigation().state !== "idle";
  const numeros = [
    ["larguraMin", "Largura mínima (cm)", m?.larguraMin, false],
    ["larguraMax", "Largura máxima (cm)", m?.larguraMax, true],
    ["kgPorHora", "Produção (kg por hora)", m?.kgPorHora, true],
  ] as const;
  const recursos = [
    ["refileLateral", "Refile lateral", m?.refileLateral],
    ["refileCentral", "Refile central", m?.refileCentral],
    ["corona", "Tratamento corona", m?.corona],
  ] as const;
  return (
    <main className="mx-auto w-full min-w-0 max-w-2xl space-y-6 p-6">
      <Aviso erro={actionData?.erro} />
      <Card>
        <CardHeader>
          <CardTitle>{m ? `Extrusora ${m.id}` : "Nova extrusora"}</CardTitle>
        </CardHeader>
        <CardContent>
          <Form method="post" className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              {!m && (
                <div>
                  <Label htmlFor="id">Número</Label>
                  <Input id="id" name="id" type="number" min="1" max="999" required className="mt-1" />
                </div>
              )}
              {numeros.map(([nome, rotulo, valor, obrigatorio]) => (
                <div key={nome}>
                  <Label htmlFor={nome}>{rotulo}</Label>
                  <Input id={nome} name={nome} type="number" min="0" step="0.01" required={obrigatorio} defaultValue={valor ?? ""} className="mt-1" />
                </div>
              ))}
            </div>
            <fieldset className="flex flex-wrap gap-5 text-sm">
              <legend className="mb-2 font-medium">Resinas que usa</legend>
              {RESINAS.map((r) => (
                <label key={r} className="flex items-center gap-2">
                  <Checkbox name="resina" value={r} defaultChecked={m?.resinas.includes(r)} /> {r}
                </label>
              ))}
            </fieldset>
            <fieldset className="flex flex-wrap gap-5 text-sm">
              <legend className="mb-2 font-medium">Recursos</legend>
              {recursos.map(([nome, rotulo, tem]) => (
                <label key={nome} className="flex items-center gap-2">
                  <Checkbox name={nome} defaultChecked={tem} /> {rotulo}
                </label>
              ))}
            </fieldset>
            <div className="flex justify-end gap-2">
              <Button asChild variant="ghost"><Link to="/extrusoras">Cancelar</Link></Button>
              <Button type="submit" disabled={ocupado}>Salvar</Button>
            </div>
          </Form>
        </CardContent>
      </Card>
    </main>
  );
}
