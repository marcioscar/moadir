import { createReadStream } from "node:fs";
import { createHash } from "node:crypto";

export type No = { chave: string[]; valor: string; ref: string };
export type Extracao = {
  globais: Map<string, No[]>;
  sha256: string;
  extraidoEm: string;
};

const TOKEN =
  /"((?:[^"]|"")*)"|\$(?:C|ZCH)\(([\d,]+)\)|(-?(?:\d+\.?\d*|\.\d+)(?:E[+-]?\d+)?)|([_,()=])/y;

/** Uma linha do `mupip extract -format=ZWR`, lida como latin1. */
export function lerLinha(linha: string): { global: string } & No {
  const global = /^\^([%A-Za-z][A-Za-z0-9]*)/.exec(linha)?.[1];
  if (!global) throw new Error(`Linha sem global: ${linha.slice(0, 80)}`);
  const chave: string[] = [];
  let atual = "";
  let fimRef = -1;
  let i = global.length + 1;
  while (i < linha.length) {
    TOKEN.lastIndex = i;
    const m = TOKEN.exec(linha);
    if (!m) throw new Error(`Não entendi em ^${global}: ${linha.slice(i, i + 60)}`);
    if (m[4]) {
      if (fimRef < 0) {
        if (m[4] === "," || m[4] === ")") {
          chave.push(atual);
          atual = "";
        } else if (m[4] === "=") {
          fimRef = i;
          atual = "";
        }
      } else if (m[4] !== "_") {
        throw new Error(`Valor inesperado em ^${global}: ${linha.slice(i, i + 60)}`);
      }
    } else if (m[1] !== undefined) atual += m[1].replaceAll('""', '"');
    else if (m[2] !== undefined)
      atual += String.fromCharCode(...m[2].split(",").map(Number));
    else atual += m[3];
    i = TOKEN.lastIndex;
  }
  if (fimRef < 0) throw new Error(`Linha sem valor: ${linha.slice(0, 80)}`);
  return { global, chave, valor: atual, ref: linha.slice(0, fimRef) };
}

/** Lê só os globais pedidos. O arquivo inteiro entra no sha256. */
export async function lerZwr(
  caminho: string,
  pedidos: ReadonlySet<string>,
): Promise<Extracao> {
  const globais = new Map<string, No[]>([...pedidos].map((g) => [g, []]));
  const hash = createHash("sha256");
  let resto = "";
  let n = 0;
  let extraidoEm = "";
  const linha = (l: string) => {
    n++;
    if (n === 1 && !l.includes("EXTRACT")) {
      throw new Error("Não parece um arquivo do mupip extract.");
    }
    if (n === 2) {
      if (!/ZWR\s*$/.test(l)) throw new Error("O extract precisa ser -format=ZWR.");
      extraidoEm = l.replace(/\s*ZWR\s*$/, "").trim();
    }
    if (n <= 2 || l === "") return;
    const g = /^\^([%A-Za-z][A-Za-z0-9]*)/.exec(l)?.[1];
    if (!g) throw new Error(`Linha ${n} não começa com um global.`);
    const lista = globais.get(g);
    if (lista) lista.push(lerLinha(l));
  };
  for await (const bloco of createReadStream(caminho)) {
    hash.update(bloco as Buffer);
    const linhas = (resto + (bloco as Buffer).toString("latin1")).split("\n");
    resto = linhas.pop()!;
    linhas.forEach(linha);
  }
  if (resto !== "") throw new Error("Arquivo cortado: a última linha está incompleta.");
  return { globais, sha256: hash.digest("hex"), extraidoEm };
}
