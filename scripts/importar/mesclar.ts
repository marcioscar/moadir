// Traz para o PostgreSQL só o que mudou no sistema antigo desde a última importação.
//
// São três versões de cada registro: a base (como estava no Windows na última vez), a nova (como
// está no arquivo) e a do site. Campo que mudou só no Windows é atualizado; campo que mudou só no
// site fica; campo que mudou dos dois lados é conflito. Saldo não conflita: soma-se a diferença.
// Nada é apagado por faltar no arquivo, porque a exportação pode vir só com o final dos movimentos.
import { gunzipSync, gzipSync } from "node:zlib";
import type pg from "pg";
import { ArquivoInvalido, type Glb } from "./glb.ts";
import { GLOBAIS, transformar, type Linha } from "./transformar.ts";
import type { No } from "./zwr.ts";

/** Ordem de gravação: respeita as chaves estrangeiras. */
export const ORDEM = [
  "unidades", "parametros", "fatores_semana", "grupos", "fornecedores", "clientes",
  "produtos", "produtos_imediatos", "produto_fornecedores", "encomendas", "guias",
  "guia_itens", "movimentos_estoque", "estoque_saldos_iniciais", "consumos",
  "pedidos_compra", "pedido_compra_itens", "prejuizos_semana", "prejuizos_historico",
  "extrusoras", "extrusora_resinas", "extrusora_cargas",
];
const CHAVES: Record<string, string[]> = {
  unidades: ["codigo"], parametros: ["chave"], fatores_semana: ["semana"],
  grupos: ["grupo", "classe", "familia"], fornecedores: ["id"], clientes: ["id"], produtos: ["id"],
  produtos_imediatos: ["codigo"], produto_fornecedores: ["produto_id", "fornecedor_id"],
  encomendas: ["id"], guias: ["numero"], guia_itens: ["guia_numero", "papel"],
  movimentos_estoque: ["legado_dia", "legado_operacao", "legado_seq"],
  estoque_saldos_iniciais: ["item_tipo", "item_numero"], consumos: ["encomenda_numero", "sequencia"],
  pedidos_compra: ["numero"], pedido_compra_itens: ["pedido_numero", "produto_numero"],
  prejuizos_semana: ["ano", "semana"], prejuizos_historico: ["ano", "semana", "registro"],
  extrusoras: ["id"], extrusora_resinas: ["extrusora_id", "resina"],
  extrusora_cargas: ["extrusora_id", "guia_numero"],
};
/** Número criado dos dois lados: só é o mesmo cadastro se isto também for igual. */
const IDENTIDADE: Record<string, string[]> = {
  clientes: ["nome"], produtos: ["descricao"], fornecedores: ["nome"],
  encomendas: ["cliente_id", "produto", "data_pedido"], pedidos_compra: ["data_pedido"],
};
const SOMAM = new Set(["saldo_disponivel", "saldo_reservado"]);
const CONTADORES = new Set(["ultima_encomenda", "proxima_requisicao", "ultimo_cliente"]);

type Globais = Map<string, No[]>;
type Reg = Record<string, any>;
export type Conflito = { tabela: string; chave: string; campo: string; site: string; windows: string };
export type Resultado = {
  ok: true; gravado: boolean; dadosDe: string; anterior: string | null; diretorio: string;
  globais: { global: string; noArquivo: number; naBase: number; novos: number; mudados: number }[];
  tabelas: { tabela: string; novas: number; alteradas: number }[];
  conflitos: Conflito[];
  bloqueios: string[];
  avisos: string[];
  rejeitados: { motivo: string; chave: string }[];
};

// ── Base guardada ────────────────────────────────────────────────────────────
const semZero = (s: string) => s.replaceAll("\0", "");
const idNo = (n: No) => JSON.stringify(n.chave);

export async function salvarBase(c: pg.ClientBase, globais: Globais) {
  for (const [g, nos] of globais)
    await c.query(
      `INSERT INTO legado_globais (global, conteudo, registros) VALUES ($1,$2,$3)
       ON CONFLICT (global) DO UPDATE SET conteudo = excluded.conteudo, registros = excluded.registros`,
      [g, gzipSync(JSON.stringify(nos.map((n) => [n.chave, semZero(n.valor)]))).toString("base64"), nos.length],
    );
}

const referencia = (g: string, chave: string[]) =>
  `^${g}${chave.length ? `(${chave.map((k) => (/^-?(0|[1-9]\d*)$/.test(k) ? k : JSON.stringify(k))).join(",")})` : ""}`;

async function lerBase(c: pg.ClientBase): Promise<Globais> {
  const { rows } = await c.query<{ global: string; conteudo: string }>("SELECT global, conteudo FROM legado_globais");
  if (!rows.length) throw new Error("O banco não tem a base do sistema antigo.");
  return new Map(rows.map((r) => [
    r.global,
    (JSON.parse(gunzipSync(Buffer.from(r.conteudo, "base64")).toString()) as [string[], string][]).map(
      ([chave, valor]) => ({ chave, valor, ref: referencia(r.global, chave) })),
  ]));
}

/** Base + arquivo. O que não veio no arquivo continua como estava. */
export function sobrepor(base: Globais, arquivo: Globais) {
  const novo: Globais = new Map(base);
  const contas: Resultado["globais"] = [];
  for (const g of GLOBAIS) {
    const antes = base.get(g) ?? [];
    const chegou = new Map((arquivo.get(g) ?? []).map((n) => [idNo(n), { ...n, valor: semZero(n.valor) }]));
    const conta = { global: g as string, noArquivo: chegou.size, naBase: antes.length, novos: 0, mudados: 0 };
    contas.push(conta);
    if (!chegou.size) continue;
    const lista = antes.map((n) => {
      const id = idNo(n);
      const x = chegou.get(id);
      chegou.delete(id);
      if (!x || x.valor === n.valor) return n;
      conta.mudados++;
      return { ...n, valor: x.valor };
    });
    conta.novos = chegou.size;
    lista.push(...[...chegou.values()].map((n) => ({ ...n, ref: referencia(g, n.chave) })));
    if (conta.novos || conta.mudados) novo.set(g, lista);
  }
  return { novo, contas };
}

// ── Diferença entre duas transformações ──────────────────────────────────────
type Mudanca = { b: Linha | null; n: Linha };
const chaveDe = (t: string, l: Reg) => CHAVES[t].map((k) => l[k]).join("/");

/** O id do movimento é da carga, não do banco: troca pela chave do sistema antigo. */
function preparar(tabelas: Record<string, Linha[]>) {
  const porId = new Map((tabelas.movimentos_estoque ?? []).map((m) => [m.id, chaveDe("movimentos_estoque", m)]));
  const r: Record<string, Map<string, Linha>> = {};
  for (const t of ORDEM)
    r[t] = new Map((tabelas[t] ?? []).map((l) => {
      let x = l;
      if (t === "movimentos_estoque") {
        const { id: _, ...resto } = l;
        x = resto;
      } else if (t === "consumos") x = { ...l, movimento_id: l.movimento_id === null ? null : porId.get(l.movimento_id) };
      return [chaveDe(t, x), x];
    }));
  return r;
}

function comparar(base: Record<string, Map<string, Linha>>, novo: Record<string, Map<string, Linha>>) {
  const mudancas: Record<string, Mudanca[]> = {};
  const sumiram: Record<string, Linha[]> = {};
  for (const t of ORDEM) {
    mudancas[t] = [];
    for (const [k, n] of novo[t]) {
      const b = base[t].get(k);
      if (!b) mudancas[t].push({ b: null, n });
      else if (JSON.stringify(b) !== JSON.stringify(n)) mudancas[t].push({ b, n });
    }
    sumiram[t] = [...base[t]].filter(([k]) => !novo[t].has(k)).map(([, l]) => l);
  }
  // Movimento que só existia no cartão e agora chegou no diário: é o mesmo, muda só a chave.
  const T = "movimentos_estoque";
  const mesmo = (l: Reg) => [l.legado_dia, l.legado_seq, l.item_tipo, l.item_numero, l.operacao, l.quantidade].join("/");
  const doCartao = new Map(sumiram[T].map((l) => [mesmo(l), l]));
  const trocas = new Map<string, string>();
  for (const m of mudancas[T]) {
    const antigo = m.b ? undefined : doCartao.get(mesmo(m.n));
    if (!antigo) continue;
    m.b = antigo;
    doCartao.delete(mesmo(m.n));
    trocas.set(chaveDe(T, antigo), chaveDe(T, m.n));
  }
  sumiram[T] = [...doCartao.values()];
  return { mudancas, sumiram, trocas };
}

// ── Gravação ─────────────────────────────────────────────────────────────────
const LOTE = 5000;
const lotes = <T>(v: T[]) => Array.from({ length: Math.ceil(v.length / LOTE) }, (_, i) => v.slice(i * LOTE, (i + 1) * LOTE));
const lista = (cols: string[], pre = "") => cols.map((c) => `${pre}"${c}"`).join(",");
const junta = (a: string, b: string, cols: string[]) => cols.map((k) => `${a}."${k}" = ${b}."${k}"`).join(" AND ");
const mostrar = (v: unknown) => (v === null || v === undefined || v === "" ? "(vazio)" : v === true ? "sim" : v === false ? "não" : String(v));

export async function mesclar(
  c: pg.ClientBase, arq: Glb, o: { simular: boolean; preferir: "site" | "windows"; autor: string },
): Promise<Resultado> {
  const { rows: [trava] } = await c.query("SELECT pg_try_advisory_lock(20261221) AS ok");
  if (!trava.ok) throw new ArquivoInvalido("Já existe uma importação em andamento. Espere terminar.");
  const { rows: [ultima] } = await c.query(
    `SELECT to_char(max(dados_de), 'YYYY-MM-DD"T"HH24:MI') AS dados_de, bool_or(sha256 = $1) AS repetido FROM importacoes`, [arq.sha256]);
  if (ultima.repetido) throw new ArquivoInvalido("Este arquivo já foi importado.");
  const br = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)} ${s.slice(11, 16)}`;
  if (ultima.dados_de && arq.dadosDe < ultima.dados_de)
    throw new ArquivoInvalido(`Este arquivo é de ${br(arq.dadosDe)}, mais velho que o último importado (${br(ultima.dados_de)}). Ele traria dados antigos de volta.`);

  const base = await lerBase(c);
  const { novo, contas } = sobrepor(base, arq.globais);
  const tb = transformar(base), tn = transformar(novo);
  const { mudancas, sumiram, trocas } = comparar(preparar(tb.tabelas), preparar(tn.tabelas));

  const r: Resultado = {
    ok: true, gravado: false, dadosDe: arq.dadosDe, anterior: ultima.dados_de, diretorio: arq.diretorio,
    globais: contas, tabelas: [], conflitos: [], bloqueios: [], avisos: [], rejeitados: [],
  };
  const conhecidas = new Set(tb.ocorrencias.map((x) => `${x.chave}\t${x.motivo}\t${x.valor}`));
  const ocorrencias = tn.ocorrencias.filter((x) => !conhecidas.has(`${x.chave}\t${x.motivo}\t${x.valor}`));
  r.rejeitados = ocorrencias.filter((x) => x.rejeitado).map((x) => ({ motivo: `${x.tabela}: ${x.motivo}`, chave: x.chave }));
  avisarFaltas(base, arq.globais, contas, r.avisos);

  await c.query("BEGIN");
  try {
    // o site continua abrindo; quem for gravar espera a importação terminar
    await c.query(`LOCK TABLE ${lista(ORDEM)} IN SHARE ROW EXCLUSIVE MODE`);
    // unidade sem uso pode ter sido excluída no site: volta se o Windows passou a usá-la
    const usadas = new Set(Object.values(mudancas).flat().map((m) => m.n.unidade).filter(Boolean));
    await c.query("INSERT INTO unidades SELECT * FROM json_populate_recordset(NULL::unidades, $1) ON CONFLICT DO NOTHING",
      [JSON.stringify((tn.tabelas.unidades ?? []).filter((u) => usadas.has(u.codigo)))]);
    for (const t of ORDEM) {
      if (t === "consumos") await ligarMovimentos(c, mudancas[t], trocas);
      const conta = { tabela: t, novas: 0, alteradas: 0 };
      if (mudancas[t].length) {
        const { rows: [{ cols }] } = await c.query(
          "SELECT array_agg(column_name::text) AS cols FROM information_schema.columns WHERE table_schema='public' AND table_name=$1", [t]);
        const campos = Object.keys(mudancas[t][0].n).filter((k) => cols.includes(k));
        for (const lote of lotes(mudancas[t])) await gravarLote(c, t, campos, lote, o.preferir, r, conta);
      }
      if (conta.novas || conta.alteradas) r.tabelas.push(conta);
    }
    await tirarItensDeGuia(c, sumiram.guia_itens);
    if (r.bloqueios.length || o.simular) {
      await c.query("ROLLBACK");
      return r;
    }
    await salvarBase(c, new Map([...novo].filter(([g, nos]) => nos !== base.get(g))));
    const { rows: [imp] } = await c.query(
      "INSERT INTO importacoes (arquivo, sha256, extraido_em, dados_de, resumo) VALUES ('globais.glb',$1,$2::text,$2::text::timestamp,$3) RETURNING id",
      [arq.sha256, arq.dadosDe, JSON.stringify(r)]);
    const registro = [
      ...ocorrencias,
      ...r.conflitos.map((x) => ({
        rejeitado: o.preferir === "site", tabela: x.tabela, chave: x.chave,
        motivo: `${x.campo} mudou nos dois sistemas; ficou o do ${o.preferir === "site" ? "site" : "Windows"}`,
        valor: `site: ${x.site} | windows: ${x.windows}`,
      })),
    ].map((x) => ({ importacao_id: imp.id, ...x }));
    for (const l of lotes(registro))
      await c.query(
        `INSERT INTO importacao_ocorrencias (importacao_id, rejeitado, tabela, motivo, chave, valor)
         SELECT importacao_id, rejeitado, tabela, motivo, chave, valor FROM json_populate_recordset(NULL::importacao_ocorrencias, $1)`,
        [JSON.stringify(l)]);
    await c.query("INSERT INTO auditoria (autor, acao, chave, depois) VALUES ($1,'importacao.windows',$2,$3)",
      [o.autor, String(imp.id), JSON.stringify({ dadosDe: r.dadosDe, tabelas: r.tabelas, conflitos: r.conflitos.length })]);
    await c.query("COMMIT");
    r.gravado = true;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  }
  await c.query("ANALYZE");
  return r;
}

async function gravarLote(
  c: pg.ClientBase, t: string, campos: string[], lote: Mudanca[], preferir: "site" | "windows",
  r: Resultado, conta: { novas: number; alteradas: number },
) {
  const chaves = CHAVES[t];
  // o próprio banco converte base e nova, para comparar números e datas na mesma forma
  const { rows } = await c.query<{ b: Reg | null; n: Reg; t: Reg | null }>(
    `SELECT CASE WHEN json_typeof(e.v->'b') = 'object' THEN row_to_json(b) END AS b, row_to_json(n) AS n, row_to_json(t) AS t
     FROM json_array_elements($1::json) WITH ORDINALITY e(v, ord)
     CROSS JOIN LATERAL json_populate_record(NULL::"${t}", e.v->'n') n
     CROSS JOIN LATERAL json_populate_record(NULL::"${t}", CASE WHEN json_typeof(e.v->'b') = 'object' THEN e.v->'b' ELSE e.v->'n' END) b
     LEFT JOIN "${t}" t ON ${junta("t", "b", chaves)}
     ORDER BY e.ord`,
    [JSON.stringify(lote)]);
  const novas: Reg[] = [], alteradas: Reg[] = [];
  for (const { b, n, t: atual } of rows) {
    const chave = chaves.map((k) => n[k]).join("/");
    if (!atual) {
      if (b) r.avisos.push(`${t} ${chave}: mudou no Windows, mas foi apagado no site. Não voltou.`);
      else novas.push(n);
      continue;
    }
    if (!b && t === "consumos") {
      novas.push({ ...n, sequencia: null }); // o site usou este número na mesma encomenda: vai para o fim da lista
      continue;
    }
    if (!b && IDENTIDADE[t]?.some((k) => atual[k] !== n[k])) {
      r.bloqueios.push(`${t} ${chave}: no site é "${mostrar(atual.nome ?? atual.descricao ?? atual.produto ?? atual.data_pedido)}" e no Windows é "${mostrar(n.nome ?? n.descricao ?? n.produto ?? n.data_pedido)}"`);
      continue;
    }
    const final = { ...atual };
    let mudou = false;
    for (const k of campos) {
      const site = atual[k], win = n[k], antes = b ? b[k] : null;
      if (site === win || (b && antes === win)) continue;
      let valor = win;
      if (b && SOMAM.has(k)) valor = Number((site + win - antes).toFixed(3));
      else if (k.startsWith("legado") || site === antes) valor = win;
      else if ((t === "parametros" && CONTADORES.has(n.chave)) || k === "ultima_compra") {
        const maior = k === "ultima_compra" ? win > site : Number(win) > Number(site);
        if (!maior) continue;
      } else {
        r.conflitos.push({ tabela: t, chave, campo: k, site: mostrar(site), windows: mostrar(win) });
        if (preferir === "site") continue;
      }
      final[k] = valor;
      mudou = true;
    }
    if (mudou) alteradas.push(final);
  }
  const numerar = novas.filter((n) => t === "consumos" && n.sequencia === null);
  if (numerar.length) {
    const { rows: ult } = await c.query<{ e: number; s: number }>(
      "SELECT encomenda_numero AS e, max(sequencia) AS s FROM consumos WHERE encomenda_numero = ANY($1) GROUP BY 1", [numerar.map((n) => n.encomenda_numero)]);
    const seq = new Map(ult.map((x) => [x.e, x.s]));
    for (const n of novas) if (n.sequencia !== null) seq.set(n.encomenda_numero, Math.max(seq.get(n.encomenda_numero) ?? 0, n.sequencia));
    for (const n of numerar) seq.set(n.encomenda_numero, (n.sequencia = seq.get(n.encomenda_numero)! + 1));
    r.avisos.push(`Encomendas com consumo lançado nos dois sistemas (confira se não é repetido): ${[...new Set(numerar.map((n) => n.encomenda_numero))].join(", ")}.`);
  }
  if (novas.length)
    await c.query(
      `INSERT INTO "${t}" (${lista(campos)}) SELECT ${lista(campos)} FROM json_populate_recordset(NULL::"${t}", $1)`, [JSON.stringify(novas)]);
  if (alteradas.length)
    await c.query(
      `UPDATE "${t}" t SET ${campos.map((k) => `"${k}" = x."${k}"`).join(",")}
       FROM json_populate_recordset(NULL::"${t}", $1) x WHERE ${junta("t", "x", t === "movimentos_estoque" ? ["id"] : chaves)}`,
      [JSON.stringify(alteradas)]);
  conta.novas += novas.length;
  conta.alteradas += alteradas.length;
}

/** Troca a chave antiga do movimento pelo id que ele tem no banco. */
async function ligarMovimentos(c: pg.ClientBase, consumos: Mudanca[], trocas: Map<string, string>) {
  const atual = (k: unknown) => (typeof k === "string" ? trocas.get(k) ?? k : null);
  const chaves = [...new Set(consumos.flatMap((m) => [atual(m.b?.movimento_id), atual(m.n.movimento_id)]).filter((k) => k !== null))];
  if (!chaves.length) return;
  const partes = chaves.map((k) => k.split("/"));
  const { rows } = await c.query(
    `SELECT m.id, m.legado_dia || '/' || m.legado_operacao || '/' || m.legado_seq AS k FROM movimentos_estoque m
     JOIN unnest($1::int[], $2::text[], $3::int[]) x(d, o, s) ON m.legado_dia = x.d AND m.legado_operacao = x.o AND m.legado_seq = x.s`,
    [partes.map((p) => +p[0]), partes.map((p) => p[1]), partes.map((p) => +p[2])]);
  const ids = new Map(rows.map((x) => [x.k, Number(x.id)]));
  const id = (l: Linha): Linha => ({ ...l, movimento_id: ids.get(atual(l.movimento_id) ?? "") ?? null });
  for (const m of consumos) {
    m.n = id(m.n);
    if (m.b) m.b = id(m.b);
  }
}

/** A guia refeita no Windows sem um dos materiais: tira o item, se o site não mexeu nele. */
async function tirarItensDeGuia(c: pg.ClientBase, itens: Linha[]) {
  if (itens.length)
    await c.query(
      `DELETE FROM guia_itens t USING json_populate_recordset(NULL::guia_itens, $1) x
       WHERE ${junta("t", "x", ["guia_numero", "papel", "produto_numero", "peso_gramas"])}`, [JSON.stringify(itens)]);
}

const DIA_ZERO = Date.UTC(1840, 11, 31);
const diaBr = (d: number) => new Date(DIA_ZERO + d * 86_400_000).toISOString().slice(0, 10).split("-").reverse().join("/");

function avisarFaltas(base: Globais, arquivo: Globais, contas: Resultado["globais"], avisos: string[]) {
  const nomes: Record<string, string> = {
    EEN: "encomendas", FCL: "clientes", EPR: "produtos", GSM: "guias de serviço", GSF: "consumos",
    EMV: "movimentos de estoque", ECS: "cartão de estoque", EIN: "fatores", DCP: "prejuízos", EPE: "pedidos de compra",
  };
  const faltam = contas.filter((g) => nomes[g.global] && !g.noArquivo).map((g) => nomes[g.global]);
  if (faltam.length) avisos.push(`O arquivo não trouxe: ${faltam.join(", ")}. Continuam como estavam.`);
  const dias = (g?: No[]) => (g ?? []).map((n) => Number(n.chave[0])).filter((d) => d > 60_000 && d < 90_000);
  const tem = dias(base.get("EMV")), vem = dias(arquivo.get("EMV"));
  if (!vem.length || !tem.length) return;
  const ultimo = tem.reduce((a, b) => Math.max(a, b)), primeiro = vem.reduce((a, b) => Math.min(a, b));
  if (primeiro > ultimo + 4)
    avisos.push(`O arquivo só tem movimentos de estoque a partir de ${diaBr(primeiro)}, e os do site param em ${diaBr(ultimo)}. O intervalo vai ficar sem histórico; os saldos ficam certos.`);
}
