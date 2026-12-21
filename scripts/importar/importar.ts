// Carrega o PostgreSQL a partir de um `mupip extract -format=ZWR` dos globais.
//   pnpm run importar exports/globais.zwr            grava no banco (precisa estar vazio)
//   pnpm run importar exports/globais.zwr --recarregar  apaga a carga anterior e grava de novo
//   pnpm run importar exports/globais.zwr --simular  só analisa e gera o relatório
// Tudo numa transação: ou entra a carga inteira, ou o banco fica como estava.
import { mkdirSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { getTableName, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import type pg from "pg";
import * as schema from "../../app/db/schema.ts";
import { nomeDoBanco, novoCliente, urlDoBanco } from "../banco/conexao.ts";
import { GLOBAIS, transformar, type Linha } from "./transformar.ts";
import { lerZwr } from "./zwr.ts";

const args = process.argv.slice(2);
const simular = args.includes("--simular");
const arquivo = args.find((a) => !a.startsWith("--"));
const desconhecida = args.find((a) => a.startsWith("--") && a !== "--simular" && a !== "--recarregar");
if (!arquivo || desconhecida) {
  console.error("Uso: pnpm run importar <arquivo.zwr> [--simular] [--recarregar]");
  process.exit(2);
}

// Ordem respeita as chaves estrangeiras. `usuarios` não vem do MUMPS e nunca é apagada.
const ORDEM = [
  "unidades", "parametros", "fatores_semana", "grupos", "fornecedores", "clientes",
  "produtos", "produtos_imediatos", "produto_fornecedores", "encomendas", "guias",
  "guia_itens", "movimentos_estoque", "estoque_saldos_iniciais", "consumos",
  "pedidos_compra", "pedido_compra_itens", "prejuizos_semana", "prejuizos_historico",
  "extrusoras", "extrusora_resinas", "extrusora_cargas",
];
const CONTROLE = ["importacoes", "importacao_ocorrencias", "usuarios"];
const doEsquema = Object.values(schema).filter((t) => is(t, PgTable)).map((t) => getTableName(t as PgTable));
const esquecida = doEsquema.find((t) => !ORDEM.includes(t) && !CONTROLE.includes(t));
if (esquecida) throw new Error(`A tabela ${esquecida} não está na ordem de importação.`);

const t0 = performance.now();
const { globais, sha256, extraidoEm } = await lerZwr(arquivo, new Set(GLOBAIS));
for (const g of ["FCL", "EPR", "EEN", "EIN", "EUN"])
  if (!globais.get(g)?.length) throw new Error(`O arquivo não tem ^${g}: não é um export completo.`);
const r = transformar(globais);
const estranha = Object.keys(r.tabelas).find((t) => !ORDEM.includes(t));
if (estranha) throw new Error(`Tabela sem ordem de carga: ${estranha}`);
console.log(`Lido e analisado em ${((performance.now() - t0) / 1000).toFixed(1)} s.`);

async function inserir(c: pg.Client, tabela: string, linhas: Linha[]) {
  if (!linhas.length) return;
  const cols = Object.keys(linhas[0]).map((x) => `"${x}"`).join(",");
  for (let i = 0; i < linhas.length; i += 5000)
    await c.query(
      `INSERT INTO "${tabela}" (${cols}) OVERRIDING SYSTEM VALUE
       SELECT ${cols} FROM json_populate_recordset(NULL::"${tabela}", $1)`,
      [JSON.stringify(linhas.slice(i, i + 5000))],
    );
}

type Divergencia = { id: number; descricao: string; unidade: string; inicial: string; movimentos: string; atual: string; ultimo: string | null };
let divergencias: Divergencia[] = [];
let banco = "(simulação)";

if (!simular) {
  const url = urlDoBanco();
  banco = nomeDoBanco(url);
  const c = novoCliente(url);
  await c.connect();
  try {
    await c.query("BEGIN");
    const { rows: [ja] } = await c.query(`
      SELECT (SELECT count(*) FROM encomendas) + (SELECT count(*) FROM clientes) AS linhas,
             (SELECT count(*) FROM encomendas WHERE legado IS NULL) + (SELECT count(*) FROM guias WHERE legado IS NULL) +
             (SELECT count(*) FROM clientes WHERE legado1 IS NULL) + (SELECT count(*) FROM movimentos_estoque WHERE legado_dia IS NULL) AS novas`);
    if (Number(ja.novas) > 0)
      throw new Error("O banco já tem registros criados pelo sistema novo; recarregar apagaria esse trabalho.");
    if (Number(ja.linhas) > 0 && !args.includes("--recarregar"))
      throw new Error("O banco já tem dados. Use --recarregar para substituir pela carga deste arquivo.");
    await c.query(`TRUNCATE ${[...ORDEM, "importacao_ocorrencias", "importacoes"].map((t) => `"${t}"`).join(",")} RESTART IDENTITY`);
    for (const t of ORDEM) await inserir(c, t, r.tabelas[t] ?? []);
    await c.query(`SELECT setval(pg_get_serial_sequence('movimentos_estoque','id'), (SELECT coalesce(max(id),1) FROM movimentos_estoque))`);

    for (const t of ORDEM) {
      const { rows } = await c.query(`SELECT count(*)::int AS n FROM "${t}"`);
      const esperado = r.tabelas[t]?.length ?? 0;
      if (rows[0].n !== esperado) throw new Error(`${t}: esperadas ${esperado} linhas, gravadas ${rows[0].n}.`);
    }
    const { rows: [imp] } = await c.query(
      "INSERT INTO importacoes (arquivo, sha256, extraido_em, resumo) VALUES ($1,$2,$3,$4) RETURNING id",
      [basename(arquivo), sha256, extraidoEm, JSON.stringify({ contas: r.contas, resumo: r.resumo })],
    );
    await inserir(c, "importacao_ocorrencias", r.ocorrencias.map((o) => ({ importacao_id: imp.id, ...o })).map((o, i) => ({ id: i + 1, ...o })));
    await c.query(`SELECT setval(pg_get_serial_sequence('importacao_ocorrencias','id'), (SELECT coalesce(max(id),1) FROM importacao_ocorrencias))`);
    divergencias = (await c.query<Divergencia>(`
      SELECT p.id, p.descricao, p.unidade, coalesce(i.quantidade,0) AS inicial, coalesce(m.soma,0) AS movimentos,
             p.saldo_disponivel + p.saldo_reservado AS atual, m.ultimo::text
      FROM produtos p
      LEFT JOIN estoque_saldos_iniciais i ON i.item_tipo = 'P' AND i.item_numero = p.id
      LEFT JOIN (SELECT item_numero, sum(CASE WHEN operacao IN (1,4) THEN quantidade ELSE -quantidade END) AS soma, max(data) AS ultimo
                 FROM movimentos_estoque WHERE item_tipo = 'P' GROUP BY 1) m ON m.item_numero = p.id
      WHERE coalesce(i.quantidade,0) + coalesce(m.soma,0) <> p.saldo_disponivel + p.saldo_reservado
      ORDER BY m.ultimo DESC NULLS LAST, p.id`)).rows;
    await c.query("COMMIT");
    await c.query("ANALYZE");
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    await c.end();
  }
}

// ── Relatório ────────────────────────────────────────────────────────────────
const n = (x: number) => x.toLocaleString("pt-BR");
const tab = (cab: string[], linhas: (string | number)[][]) =>
  [cab, cab.map(() => "---"), ...linhas].map((l) => `| ${l.map((x) => String(x).replaceAll("|", "\\|")).join(" | ")} |`).join("\n");
const motivos = new Map<string, { qtd: number; ex: string[] }>();
for (const o of r.ocorrencias) {
  const k = `${o.rejeitado ? "Rejeitado" : "Entrou com ressalva"}\t${o.tabela}\t${o.motivo}`;
  const m = motivos.get(k) ?? { qtd: 0, ex: [] };
  m.qtd++;
  if (m.ex.length < 3) m.ex.push(`\`${o.chave}\``);
  motivos.set(k, m);
}
const rel = `# Relatório da importação

- Arquivo: ${basename(arquivo)} (extraído em ${extraidoEm})
- sha256: \`${sha256}\`
- Banco: ${banco}

## Destino de cada registro lido

${tab(["Global", "Lidos", "Aproveitados", "Rejeitados", "Ignorados"], GLOBAIS.map((g) => {
  const c = r.contas[g];
  return [`^${g}`, n(c.lidos), n(c.aproveitados), n(c.rejeitados), Object.entries(c.ignorados).map(([m, q]) => `${n(q)} ${m}`).join("; ")];
}))}

## Linhas gravadas

${tab(["Tabela", "Linhas"], ORDEM.map((t) => [t, n(r.tabelas[t]?.length ?? 0)]))}

## Situações esperadas

${tab(["Situação", "Quantidade"], Object.entries(r.resumo).map(([m, q]) => [m, n(q)]))}

## Para conferir

${tab(["Tipo", "Tabela", "Motivo", "Quantidade", "Exemplos"], [...motivos].sort().map(([k, m]) => [...k.split("\t"), n(m.qtd), m.ex.join(" ")]))}

## Consumos sem movimento de estoque correspondente, por mês

${tab(["Mês", "Consumos"], Object.entries(r.consumosSemMov).sort().map(([m, q]) => [m, n(q)]))}

## Produtos cujo saldo não bate com o histórico (${n(divergencias.length)})

O saldo atual é o que vale. Saldo inicial + movimentos deveria dar o mesmo número.

${tab(["Produto", "Descrição", "Un.", "Inicial", "Movimentos", "Atual", "Último movimento"], divergencias.map((d) => [d.id, d.descricao, d.unidade, d.inicial, d.movimentos, d.atual, d.ultimo ?? ""]))}
`;
mkdirSync("exports", { recursive: true });
const saida = `exports/relatorio-importacao${simular ? "-simulacao" : ""}.md`;
writeFileSync(saida, rel);
const rejeitados = r.ocorrencias.filter((o) => o.rejeitado).length;
console.log(`${simular ? "Simulação concluída" : `Gravado em ${banco}`}: ${n(Object.values(r.tabelas).reduce((a, t) => a + t.length, 0))} linhas, ${n(rejeitados)} rejeitados, ${n(r.ocorrencias.length - rejeitados)} ressalvas, em ${((performance.now() - t0) / 1000).toFixed(1)} s.`);
console.log(`Relatório: ${saida}`);
