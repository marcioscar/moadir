// Recebe o arquivo do Windows em partes e chama o importador, que roda em outro processo:
// a leitura é pesada e não pode parar o site.
import { execFile } from "node:child_process";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { desc, isNotNull } from "drizzle-orm";
import type { Resultado } from "../../scripts/importar/mesclar.ts";
import { banco } from "./cliente.server.ts";
import { importacoes } from "./schema.ts";

export type RespostaImportacao = Resultado | { ok: false; erro: string };
const MAXIMO_DE_PARTES = 100;
const MAXIMO_POR_PARTE = 800_000;
const raiz = () => path.join(process.env.DATA_DIR ?? "data", "importacao");

function pasta(envio: string) {
  if (!/^[0-9a-f-]{36}$/.test(envio)) throw new Response("Envio inválido", { status: 400 });
  return path.join(raiz(), envio);
}

export async function guardarParte(envio: string, indice: number, parte: Blob) {
  if (!Number.isInteger(indice) || indice < 0 || indice >= MAXIMO_DE_PARTES || parte.size > MAXIMO_POR_PARTE)
    throw new Response("Parte inválida", { status: 400 });
  const dir = pasta(envio);
  if (indice === 0) await limparAntigos();
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, String(indice)), Buffer.from(await parte.arrayBuffer()), { mode: 0o600 });
}

async function limparAntigos() {
  for (const nome of await readdir(raiz()).catch(() => [])) {
    const alvo = path.join(raiz(), nome);
    if (Date.now() - (await stat(alvo)).mtimeMs > 3_600_000) await rm(alvo, { recursive: true, force: true });
  }
}

export async function importar(envio: string, partes: number, o: { simular: boolean; preferir: string; autor: string }): Promise<RespostaImportacao> {
  const dir = pasta(envio);
  const arquivo = path.join(dir, "arquivo");
  try {
    if (!Number.isInteger(partes) || partes < 1 || partes > MAXIMO_DE_PARTES) throw new Error("partes");
    await writeFile(arquivo, Buffer.concat(await Promise.all(Array.from({ length: partes }, (_, i) => readFile(path.join(dir, String(i)))))), { mode: 0o600 });
  } catch {
    return { ok: false, erro: "O envio não chegou inteiro. Escolha o arquivo de novo." };
  }
  const args = ["scripts/importar/importar-glb.ts", arquivo, `--preferir=${o.preferir === "windows" ? "windows" : "site"}`, `--autor=${o.autor}`];
  if (o.simular) args.push("--simular");
  const r = await new Promise<RespostaImportacao>((ok) =>
    execFile(process.execPath, args, { maxBuffer: 50_000_000 }, (erro, saida, log) => {
      if (erro) {
        console.error("Importação do Windows falhou:", log || erro.message);
        return ok({ ok: false, erro: "A importação falhou e nada foi gravado. O motivo ficou no registro do servidor." });
      }
      ok(JSON.parse(saida));
    }));
  if (r.ok && r.gravado) await rm(dir, { recursive: true, force: true });
  return r;
}

export const ultimasImportacoes = () =>
  banco()
    .select({ id: importacoes.id, dadosDe: importacoes.dadosDe, em: importacoes.importadoEm })
    .from(importacoes).where(isNotNull(importacoes.dadosDe)).orderBy(desc(importacoes.id)).limit(5);
