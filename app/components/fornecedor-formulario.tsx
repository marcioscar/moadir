import { CadastroFormulario } from "~/components/cadastro-formulario";
import { Checkbox } from "~/components/ui/checkbox";

const CAMPOS = [
  { nome: "nome", rotulo: "Nome / Razão social", max: 80, largo: true, obrigatorio: true },
  { nome: "cnpj", rotulo: "CNPJ ou CPF", max: 20 },
  { nome: "inscricao", rotulo: "Inscrição estadual", max: 20 },
  { nome: "contato", rotulo: "Pessoa de contato", max: 60 },
  { nome: "telefone", rotulo: "Telefone", max: 20 },
  { nome: "email", rotulo: "E-mail", max: 80 },
  { nome: "cep", rotulo: "CEP", max: 9 },
  { nome: "endereco", rotulo: "Endereço", max: 100, largo: true },
  { nome: "cidade", rotulo: "Cidade", max: 40 },
  { nome: "uf", rotulo: "UF", max: 2 },
  { nome: "observacao", rotulo: "Observação", max: 200, largo: true },
];

export function FornecedorFormulario({ fornecedor, ...resto }: {
  titulo: string;
  fornecedor?: { ativo: boolean } & Record<string, unknown>;
  voltar: string;
  resultado?: { erro?: string };
}) {
  return (
    <CadastroFormulario campos={CAMPOS} valores={fornecedor} {...resto}>
      <label className="flex items-center gap-2 text-sm">
        <Checkbox name="ativo" defaultChecked={fornecedor?.ativo ?? true} />
        Ativo: aparece para escolher nas compras e na entrada de estoque
      </label>
    </CadastroFormulario>
  );
}
