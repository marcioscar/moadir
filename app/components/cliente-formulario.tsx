import type { ClienteDetalhe } from "~/lib/api";
import { CadastroFormulario } from "~/components/cadastro-formulario";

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
];

export function ClienteFormulario({ cliente, ...resto }: {
  titulo: string;
  cliente?: ClienteDetalhe;
  voltar: string;
  resultado?: { erro?: string; repetido?: boolean };
}) {
  return (
    <main className="mx-auto w-full min-w-0 max-w-3xl p-6">
      <CadastroFormulario campos={CAMPOS} valores={cliente} {...resto} />
    </main>
  );
}
