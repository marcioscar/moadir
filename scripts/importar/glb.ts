import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { lerLinha, type No } from "./zwr.ts";

export class ArquivoInvalido extends Error {}

export type Glb = {
  globais: Map<string, No[]>;
  sha256: string;
  /** AAAA-MM-DDTHH:MM em que o arquivo foi gerado no Windows */
  dadosDe: string;
  diretorio: string;
};

/**
 * Lê a exportação de globais do Visual Tech Client: cabeçalho, pares de linhas
 * (referência, valor) e `**FIM**`. Aceita o arquivo compactado com gzip.
 */
export function lerGlb(conteudo: Buffer, pedidos: ReadonlySet<string>): Glb {
  let bytes = conteudo;
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    try {
      bytes = gunzipSync(bytes, { maxOutputLength: 300_000_000 });
    } catch {
      throw new ArquivoInvalido("O arquivo chegou incompleto. Envie de novo.");
    }
  }
  const linhas = bytes.toString("latin1").split(/\r?\n/);
  const cab = /^Visual Tech.*Globais - Diret.{1,2}rio\s+(\S+)\s+-\s+(\d\d)\/(\d\d)\/(\d\d)\s+-\s+(\d\d:\d\d)/.exec(linhas[0]);
  if (!cab) throw new ArquivoInvalido("Este não é um arquivo de globais (.glb) exportado do sistema do Windows.");
  const fim = linhas.lastIndexOf("**FIM**");
  if (fim < 0) throw new ArquivoInvalido("O arquivo está cortado: falta o final. Exporte de novo no Windows.");
  const inicio = linhas.findIndex((l) => l.startsWith("^"));
  if (inicio < 0 || inicio > fim) throw new ArquivoInvalido("O arquivo não tem nenhum registro.");

  const globais = new Map<string, No[]>();
  for (let i = inicio; i < fim; i += 2) {
    const nome = /^\^([%A-Za-z][A-Za-z0-9]*)(?=\(|$)/.exec(linhas[i])?.[1];
    if (!nome || i + 1 >= fim) throw new ArquivoInvalido(`O arquivo está fora do formato na linha ${i + 1}. Exporte de novo.`);
    if (!pedidos.has(nome)) continue;
    let no;
    try {
      no = lerLinha(`${linhas[i]}=""`);
    } catch {
      throw new ArquivoInvalido(`Não entendi a linha ${i + 1} do arquivo.`);
    }
    const lista = globais.get(nome) ?? [];
    lista.push({ chave: no.chave, ref: linhas[i], valor: linhas[i + 1] });
    globais.set(nome, lista);
  }
  if (!globais.size) throw new ArquivoInvalido("O arquivo não tem nenhum dado que o site use.");
  return {
    globais, sha256: createHash("sha256").update(bytes).digest("hex"),
    dadosDe: `20${cab[4]}-${cab[3]}-${cab[2]}T${cab[5]}`, diretorio: cab[1],
  };
}
