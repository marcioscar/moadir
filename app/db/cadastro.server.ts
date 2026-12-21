// Limpeza e conferência dos campos que clientes e fornecedores têm em comum.
import { documentoValido, limparDocumento } from "../regras/documento.ts";
import { Recusa } from "./transacao.server.ts";

export const texto = (s: string) => s.trim().replace(/\s+/g, " ") || null;
export const digitos = (s: string) => s.replace(/\D/g, "") || null;

type Documentos = { cnpj: string | null; cep: string | null };

/** O que já estava gravado e não mudou passa: há cadastros velhos com número errado. */
export function lerDocumentos(p: { uf: string; cep: string; cnpj: string }, atual?: Documentos) {
  const uf = texto(p.uf)?.toUpperCase() ?? null;
  if (uf && !/^[A-Z]{2}$/.test(uf)) throw new Recusa("UF invalida");
  const cep = digitos(p.cep);
  if (cep && cep.length !== 8 && cep !== atual?.cep) throw new Recusa("o CEP deve ter 8 digitos");
  const cnpj = limparDocumento(p.cnpj) || null;
  if (cnpj && cnpj !== atual?.cnpj && !documentoValido(cnpj)) throw new Recusa("CNPJ ou CPF invalido: confira os digitos");
  return { uf, cep, cnpj };
}
