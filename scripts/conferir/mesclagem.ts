// Confere a importação do Windows. Apaga o banco de ensaio e refaz: só roda em *_homolog.
//   node scripts/conferir/mesclagem.ts <arquivo antigo.glb> <arquivo novo.glb>
// Carrega o antigo, mexe em alguns registros como o site faria, mescla o novo e compara cada
// tabela com a carga completa dos dois juntos.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Linha } from "../importar/transformar.ts";
import { GLOBAIS, transformar } from "../importar/transformar.ts";
import { ArquivoInvalido, lerGlb } from "../importar/glb.ts";
import { mesclar, ORDEM, salvarBase, sobrepor } from "../importar/mesclar.ts";
import { nomeDoBanco, novoCliente, urlDoBanco } from "../banco/conexao.ts";

const url = urlDoBanco();
if (!nomeDoBanco(url).endsWith("_homolog")) throw new Error("Só no banco de ensaio.");
const [antigoArq, novoArq] = process.argv.slice(2);
const usa = new Set<string>(GLOBAIS);
const antigo = lerGlb(readFileSync(antigoArq), usa), novo = lerGlb(readFileSync(novoArq), usa);
const c = novoCliente(url);
await c.connect();
const t0 = performance.now();
const passo = (s: string) => console.log(`✓ ${s} (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
const um = async (sql: string, ...p: unknown[]) => (await c.query(sql, p)).rows[0];

async function carregar(tabelas: Record<string, Linha[]>) {
  await c.query(`TRUNCATE ${[...ORDEM, "apontamentos_hora", "fechamentos", "importacao_ocorrencias", "importacoes", "legado_globais", "auditoria"].map((t) => `"${t}"`).join(",")} RESTART IDENTITY`);
  for (const t of ORDEM)
    for (let i = 0; i < (tabelas[t]?.length ?? 0); i += 5000) {
      const cols = Object.keys(tabelas[t][0]).map((x) => `"${x}"`).join(",");
      await c.query(`INSERT INTO "${t}" (${cols}) OVERRIDING SYSTEM VALUE SELECT ${cols} FROM json_populate_recordset(NULL::"${t}", $1)`,
        [JSON.stringify(tabelas[t].slice(i, i + 5000))]);
    }
  await c.query("SELECT setval(pg_get_serial_sequence('movimentos_estoque','id'), (SELECT max(id) FROM movimentos_estoque))");
}
/** Resumo de cada tabela sem os ids automáticos; o consumo aponta o movimento pela chave antiga. */
async function retrato() {
  const r: Record<string, Map<string, string>> = {};
  for (const t of ORDEM) {
    const { rows } = await c.query(
      t === "consumos"
        ? `SELECT (to_jsonb(x) - 'id' - 'movimento_id' || jsonb_build_object('mov', m.legado_dia||'/'||m.legado_operacao||'/'||m.legado_seq))::text AS l FROM consumos x LEFT JOIN movimentos_estoque m ON m.id = x.movimento_id`
        : `SELECT (to_jsonb(x) ${t === "movimentos_estoque" ? "- 'id'" : ""})::text AS l FROM "${t}" x`);
    r[t] = new Map(rows.map((x) => [x.l, x.l]));
  }
  return r;
}
const opc = { simular: false, preferir: "site" as const, autor: "teste" };

const base = new Map(GLOBAIS.map((g) => [g as string, antigo.globais.get(g) ?? []]));
const juntos = sobrepor(base, novo.globais).novo;
await carregar(transformar(juntos).tabelas);
const esperado = await retrato();
passo("carga completa de referência");

await carregar(transformar(base).tabelas);
await salvarBase(c, base);
await c.query("INSERT INTO importacoes (arquivo, sha256, dados_de, resumo) VALUES ('x', $1, $2, '{}')", [antigo.sha256, antigo.dadosDe]);
await assert.rejects(mesclar(c, antigo, opc), ArquivoInvalido);
await assert.rejects(mesclar(c, { ...antigo, sha256: "y", dadosDe: "2020-01-01T00:00" }, opc), ArquivoInvalido);
await c.query("SELECT pg_advisory_unlock_all()");
passo("carga antiga; arquivo repetido e arquivo velho recusados");

const antes = await retrato();
const sim = await mesclar(c, novo, { ...opc, simular: true });
assert.equal(sim.gravado, false);
const igual = await retrato();
for (const t of ORDEM) assert.deepEqual([...igual[t].keys()].filter((l) => !antes[t].has(l)), [], t);
passo("simulação não grava nada");

// Mudanças do site, nas linhas que o Windows também vai mudar
const nb = transformar(base).tabelas, nn = transformar(juntos).tabelas;
const mudou = (t: string, campo: string) => {
  const m = new Map(nb[t].map((l) => [l.id, l]));
  return nn[t].filter((l) => m.has(l.id) && m.get(l.id)![campo] !== l[campo]);
};
const comSaldo = mudou("produtos", "saldo_disponivel")[0].id;
const comEstado = mudou("encomendas", "estado")[0].id;
const livre = nn.clientes[10].id;
const guardado = {
  saldo: (await um("SELECT saldo_disponivel s FROM produtos WHERE id=$1", comSaldo)).s,
  estado: (await um("SELECT estado s FROM encomendas WHERE id=$1", comEstado)).s,
};
const estadoSite = guardado.estado === 4 ? 5 : 4;
await c.query("UPDATE produtos SET saldo_disponivel = saldo_disponivel + 7.5, local = 'SITE' WHERE id=$1", [comSaldo]);
await c.query("UPDATE encomendas SET estado=$2 WHERE id=$1", [comEstado, estadoSite]);
await c.query("UPDATE clientes SET telefone2='SITE' WHERE id=$1", [livre]);
const novaEnc = nn.encomendas.find((e) => !nb.encomendas.some((x) => x.id === e.id))!;
await c.query("INSERT INTO encomendas (id, produto, unidade, cliente_id, quantidade, aceita_aprox) VALUES ($1,'DO SITE','KG',$2,1,true)", [novaEnc.id, livre]);
const travado = await mesclar(c, novo, opc);
assert.equal(travado.gravado, false);
assert.equal(travado.bloqueios.length, 1);
await c.query("DELETE FROM encomendas WHERE id=$1", [novaEnc.id]);
passo("número usado nos dois sistemas impede a importação");

const r = await mesclar(c, novo, opc);
assert.ok(r.gravado);
passo("mesclagem");
console.table(r.tabelas);
console.log(r.avisos, r.conflitos, r.rejeitados.length, "rejeitados");
assert.deepEqual(r.conflitos.map((x) => `${x.tabela}.${x.campo}`), ["encomendas.estado"]);
assert.equal((await um("SELECT estado s FROM encomendas WHERE id=$1", comEstado)).s, estadoSite);
assert.equal((await um("SELECT telefone2 s FROM clientes WHERE id=$1", livre)).s, "SITE");
const saldoWin = nn.produtos.find((p) => p.id === comSaldo)!;
const prod = await um("SELECT saldo_disponivel::float s, local FROM produtos WHERE id=$1", comSaldo);
assert.equal(prod.s, Number(((saldoWin.saldo_disponivel as number) + 7.5).toFixed(3)));
assert.equal(prod.local, "SITE");

// Desfeitas as mudanças do site, tem de ficar idêntico à carga completa
await c.query("UPDATE produtos SET saldo_disponivel=$2, local=$3 WHERE id=$1", [comSaldo, saldoWin.saldo_disponivel, saldoWin.local]);
await c.query("UPDATE encomendas SET estado=$2 WHERE id=$1", [comEstado, nn.encomendas.find((e) => e.id === comEstado)!.estado]);
await c.query("UPDATE clientes SET telefone2=$2 WHERE id=$1", [livre, nn.clientes[10].telefone2]);
const final = await retrato();
for (const t of ORDEM) {
  const falta = [...esperado[t].keys()].filter((l) => !final[t].has(l)), sobra = [...final[t].keys()].filter((l) => !esperado[t].has(l));
  if (falta.length || sobra.length) console.log(t, { falta: falta.length, sobra: sobra.length }, falta.slice(0, 2), sobra.slice(0, 2));
  assert.equal(falta.length + sobra.length, 0, t);
}
passo("resultado idêntico ao da carga completa, tabela por tabela");
const outra = await mesclar(c, { ...novo, sha256: "z" }, opc);
assert.deepEqual([outra.tabelas, outra.conflitos], [[], []]);
passo("importar de novo os mesmos dados não muda nada");

// unidade excluída no site volta quando o Windows passa a usá-la
await c.query("DELETE FROM unidades WHERE codigo='TN'");
const epr = novo.globais.get("EPR")!.map((n) => ({ ...n }));
const alvo = epr.find((n) => n.chave.length === 3 && /^[^^]+\^KG\^/.test(n.valor))!;
alvo.valor = alvo.valor.replace("^KG^", "^TN^");
const comUnidade = await mesclar(c, { ...novo, sha256: "w", globais: new Map([["EPR", epr]]) }, opc);
assert.ok(comUnidade.gravado);
assert.equal((await um("SELECT unidade u FROM produtos WHERE id=$1", Number(alvo.chave[2]))).u, "TN");
passo("unidade excluída no site volta se o Windows a usa");
await c.end();
