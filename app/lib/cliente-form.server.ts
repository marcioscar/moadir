import type { DadosCliente } from "~/db/clientes.server";

export function lerCliente(fd: FormData): DadosCliente {
  const t = (k: string) => String(fd.get(k) ?? "");
  return {
    nome: t("nome"), fantasia: t("fantasia"), cnpj: t("cnpj"), inscricao: t("inscricao"), endereco: t("endereco"),
    bairro: t("bairro"), cidade: t("cidade"), uf: t("uf"), cep: t("cep"), telefone1: t("telefone1"),
    telefone2: t("telefone2"), aceitarRepetido: fd.has("aceitarRepetido"),
  };
}
