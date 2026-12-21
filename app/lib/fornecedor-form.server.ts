import type { DadosFornecedor } from "~/db/fornecedores.server";

export function lerFornecedor(fd: FormData): DadosFornecedor {
  const t = (k: string) => String(fd.get(k) ?? "");
  return {
    nome: t("nome"), cnpj: t("cnpj"), inscricao: t("inscricao"), contato: t("contato"), telefone: t("telefone"),
    email: t("email"), endereco: t("endereco"), cidade: t("cidade"), uf: t("uf"), cep: t("cep"),
    observacao: t("observacao"), ativo: fd.has("ativo"),
  };
}
