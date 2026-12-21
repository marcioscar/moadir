// Importa um .glb do sistema do Windows por cima do que já está no banco (a tela Administração usa este comando).
//   node --env-file-if-exists=.env scripts/importar/importar-glb.ts <arquivo.glb> [--simular] [--preferir=windows] [--autor=...]
// A resposta é sempre um JSON na saída.
import { readFileSync } from "node:fs";
import { novoCliente, urlDoBanco } from "../banco/conexao.ts";
import { ArquivoInvalido, lerGlb } from "./glb.ts";
import { mesclar } from "./mesclar.ts";
import { GLOBAIS } from "./transformar.ts";

const args = process.argv.slice(2);
const opcao = (nome: string) => args.find((a) => a.startsWith(`--${nome}=`))?.slice(nome.length + 3);
const arquivo = args.find((a) => !a.startsWith("--"));
if (!arquivo) throw new Error("Informe o arquivo .glb.");
const c = novoCliente(urlDoBanco());
try {
  const glb = lerGlb(readFileSync(arquivo), new Set(GLOBAIS));
  await c.connect();
  const r = await mesclar(c, glb, {
    simular: args.includes("--simular"), preferir: opcao("preferir") === "windows" ? "windows" : "site",
    autor: opcao("autor") ?? "importação manual",
  });
  console.log(JSON.stringify(r));
} catch (e) {
  if (!(e instanceof ArquivoInvalido)) throw e;
  console.log(JSON.stringify({ ok: false, erro: e.message }));
} finally {
  await c.end();
}
