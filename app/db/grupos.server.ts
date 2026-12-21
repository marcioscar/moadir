// Grupos de produtos (três níveis: grupo, classe e família) e unidades de medida.
import { and, asc, eq, sql } from "drizzle-orm";
import { texto } from "./cadastro.server.ts";
import { banco } from "./cliente.server.ts";
import { grupos, unidades } from "./schema.ts";
import { auditar, gravar, Recusa, type Gravado, type Tx } from "./transacao.server.ts";

export type Codigo = { grupo: number; classe: number; familia: number };
export type No = Codigo & { codigo: string; nivel: 1 | 2 | 3; nome: string | null; produtos: number };

/** "1.3.13" → os três números; classe e família valem 0 nos níveis de cima. */
export function lerCodigo(s: string): Codigo {
  const m = /^(\d{1,4})\.(\d{1,4})\.(\d{1,4})$/.exec(s.trim());
  const [grupo, classe, familia] = (m ?? []).slice(1).map(Number);
  if (!m || grupo < 1 || (familia > 0 && classe < 1)) throw new Recusa("grupo invalido");
  return { grupo, classe, familia };
}
const escrever = (c: Codigo) => `${c.grupo}.${c.classe}.${c.familia}`;
const eh = (c: Codigo) => and(eq(grupos.grupo, c.grupo), eq(grupos.classe, c.classe), eq(grupos.familia, c.familia));
/** O próprio código e tudo que está dentro dele. */
const dentro = (c: Codigo) =>
  sql`grupo = ${c.grupo} AND (${c.classe} = 0 OR classe = ${c.classe}) AND (${c.familia} = 0 OR familia = ${c.familia})`;

/** Todos os grupos em ordem, incluindo os que os produtos usam mas nunca ganharam nome. */
export async function arvoreDeGrupos(): Promise<No[]> {
  const { rows } = await banco().execute<Codigo & { nome: string | null; produtos: number }>(sql`
    WITH usados AS (
      SELECT grupo, classe, familia, count(*)::int AS n FROM produtos WHERE grupo > 0 AND classe > 0 AND familia > 0 GROUP BY 1, 2, 3
    ), codigos AS (
      SELECT grupo, classe, familia FROM grupos
      UNION SELECT grupo, classe, familia FROM usados
      UNION SELECT grupo, classe, 0 FROM usados
      UNION SELECT grupo, 0, 0 FROM usados
    )
    SELECT c.grupo, c.classe, c.familia, g.nome,
      (SELECT coalesce(sum(u.n), 0)::int FROM usados u WHERE u.grupo = c.grupo
        AND (c.classe = 0 OR u.classe = c.classe) AND (c.familia = 0 OR u.familia = c.familia)) AS produtos
    FROM codigos c LEFT JOIN grupos g USING (grupo, classe, familia) ORDER BY 1, 2, 3`);
  return rows.map((r) => ({ ...r, codigo: escrever(r), nivel: r.familia ? 3 : r.classe ? 2 : 1 }));
}

export type OpcaoDeGrupo = { codigo: string; rotulo: string };
/** Famílias com nome, para escolher no cadastro do produto, com o caminho inteiro no nome. */
export async function opcoesDeGrupo(): Promise<OpcaoDeGrupo[]> {
  const nos = await arvoreDeGrupos();
  const nome = new Map(nos.map((n) => [n.codigo, n.nome]));
  return nos.filter((n) => n.nivel === 3 && n.nome).map((n) => ({
    codigo: n.codigo,
    rotulo: `${n.codigo} — ${[nome.get(`${n.grupo}.0.0`), nome.get(`${n.grupo}.${n.classe}.0`), n.nome].filter(Boolean).join(" / ")}`,
  }));
}

function nomeObrigatorio(s: string) {
  const nome = texto(s);
  if (!nome) throw new Recusa("informe o nome");
  if (nome.length > 40) throw new Recusa("o nome passa de 40 letras");
  return nome;
}

/** `pai` vazio cria um grupo; "1.0.0" cria uma classe nele; "1.3.0", uma família. O número é o próximo livre. */
export const criarGrupo = (pai: string, nomeDigitado: string, autor: string) =>
  gravar(async (tx): Promise<Gravado & { codigo?: string }> => {
    const nome = nomeObrigatorio(nomeDigitado);
    await tx.execute(sql`LOCK TABLE grupos IN SHARE ROW EXCLUSIVE MODE`);
    let onde = sql`true`, coluna = sql.raw("grupo"), novo: (n: number) => Codigo = (n) => ({ grupo: n, classe: 0, familia: 0 });
    if (pai) {
      const p = lerCodigo(pai);
      if (p.familia) throw new Recusa("uma familia nao tem subdivisoes");
      const [existe] = await tx.select().from(grupos).where(eh(p));
      if (!existe) throw new Recusa("de um nome ao grupo de cima primeiro");
      onde = dentro(p);
      coluna = sql.raw(p.classe ? "familia" : "classe");
      novo = (n) => (p.classe ? { ...p, familia: n } : { ...p, classe: n });
    }
    // conta também os códigos que só existem nos produtos, para não juntar coisas diferentes
    const { rows: [{ n }] } = await tx.execute<{ n: number }>(sql`
      SELECT coalesce(max(${coluna}), 0)::int + 1 AS n FROM (
        SELECT grupo, classe, familia FROM grupos UNION ALL SELECT grupo, classe, familia FROM produtos) x WHERE ${onde}`);
    const codigo = novo(n);
    const nivel = pai ? and(sql`${onde}`, sql`${coluna} > 0`, codigo.familia ? undefined : eq(grupos.familia, 0)) : eq(grupos.classe, 0);
    const [igual] = await tx.select().from(grupos).where(and(nivel, sql`upper(${grupos.nome}) = upper(${nome})`)).limit(1);
    if (igual) throw new Recusa(`ja existe ${escrever(igual)} com este nome`);
    const [linha] = await tx.insert(grupos).values({ ...codigo, nome }).returning();
    await auditar(tx, autor, "grupo.criar", escrever(codigo), null, linha);
    return { ok: true, codigo: escrever(codigo) };
  });

/** Troca o nome, ou dá nome a um código que os produtos já usam. */
export const nomearGrupo = (codigo: string, nomeDigitado: string, autor: string) =>
  gravar(async (tx): Promise<Gravado> => {
    const c = lerCodigo(codigo);
    const nome = nomeObrigatorio(nomeDigitado);
    const [antes] = await tx.select().from(grupos).where(eh(c)).for("update");
    if (!antes) {
      const { rows } = await tx.execute(sql`SELECT 1 FROM produtos WHERE ${dentro(c)} LIMIT 1`);
      if (!rows.length) throw new Recusa("grupo nao encontrado");
    }
    const [depois] = await tx.insert(grupos).values({ ...c, nome })
      .onConflictDoUpdate({ target: [grupos.grupo, grupos.classe, grupos.familia], set: { nome } }).returning();
    await auditar(tx, autor, "grupo.nomear", escrever(c), antes, depois);
    return { ok: true };
  });

export const excluirGrupo = (codigo: string, autor: string) =>
  gravar(async (tx): Promise<Gravado> => {
    const c = lerCodigo(codigo);
    await tx.execute(sql`LOCK TABLE grupos IN SHARE ROW EXCLUSIVE MODE`);
    const [antes] = await tx.select().from(grupos).where(eh(c)).for("update");
    if (!antes) throw new Recusa("grupo nao encontrado");
    const { rows: [uso] } = await tx.execute<{ filhos: number; produtos: number }>(sql`SELECT
      (SELECT count(*)::int - 1 FROM grupos WHERE ${dentro(c)}) AS filhos,
      (SELECT count(*)::int FROM produtos WHERE ${dentro(c)}) AS produtos`);
    if (uso.produtos) throw new Recusa(`ha ${uso.produtos} produto(s) neste grupo`);
    if (uso.filhos) throw new Recusa("exclua primeiro o que esta dentro dele");
    await tx.delete(grupos).where(eh(c));
    await auditar(tx, autor, "grupo.excluir", escrever(c), antes, null);
    return { ok: true };
  });

/** Grupo escolhido no produto: uma família com nome. A linha fica travada até gravar, para ninguém a excluir no meio. */
export async function familiaEscolhida(tx: Tx, codigo: string): Promise<Codigo> {
  const c = lerCodigo(codigo);
  const [g] = c.familia ? await tx.select().from(grupos).where(eh(c)).for("share") : [];
  if (!g) throw new Recusa("escolha um grupo cadastrado");
  return c;
}

// ── Unidades ─────────────────────────────────────────────────────────────────

const emUso = sql<boolean>`(EXISTS (SELECT 1 FROM produtos x WHERE x.unidade = unidades.codigo)
  OR EXISTS (SELECT 1 FROM encomendas x WHERE x.unidade = unidades.codigo)
  OR EXISTS (SELECT 1 FROM consumos x WHERE x.unidade = unidades.codigo)
  OR EXISTS (SELECT 1 FROM produtos_imediatos x WHERE x.unidade = unidades.codigo))`;

export const listarUnidades = () =>
  banco()
    .select({
      codigo: unidades.codigo, casas: unidades.casas, emUso,
      produtos: sql<number>`(SELECT count(*)::int FROM produtos x WHERE x.unidade = unidades.codigo)`,
    })
    .from(unidades).orderBy(asc(unidades.codigo));

export const codigosDeUnidade = async () =>
  (await banco().select({ codigo: unidades.codigo }).from(unidades).orderBy(asc(unidades.codigo))).map((u) => u.codigo);

function casasValidas(casas: number) {
  if (!Number.isInteger(casas) || casas < 0 || casas > 3) throw new Recusa("as casas decimais vao de 0 a 3");
  return casas;
}

export const criarUnidade = (codigoDigitado: string, casas: number, autor: string) =>
  gravar(async (tx): Promise<Gravado> => {
    const codigo = codigoDigitado.trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9]{0,2}$/.test(codigo)) throw new Recusa("use de 1 a 3 letras ou numeros, comecando por letra");
    const [nova] = await tx.insert(unidades).values({ codigo, casas: casasValidas(casas) }).onConflictDoNothing().returning();
    if (!nova) throw new Recusa(`a unidade ${codigo} ja existe`);
    await auditar(tx, autor, "unidade.criar", codigo, null, nova);
    return { ok: true };
  });

async function travarSemUso(tx: Tx, codigo: string, motivo: string) {
  const [antes] = await tx.select().from(unidades).where(eq(unidades.codigo, codigo)).for("update");
  if (!antes) throw new Recusa("unidade nao encontrada");
  const [{ usada }] = await tx.select({ usada: emUso }).from(unidades).where(eq(unidades.codigo, codigo));
  if (usada) throw new Recusa(`a unidade ${codigo} esta em uso e nao pode ${motivo}`);
  return antes;
}

/** Só sem uso: as casas decimais entram na conta de preço e quantidade de tudo que já foi lançado. */
export const alterarCasas = (codigo: string, casas: number, autor: string) =>
  gravar(async (tx): Promise<Gravado> => {
    const antes = await travarSemUso(tx, codigo, "mudar de casas decimais");
    const [depois] = await tx.update(unidades).set({ casas: casasValidas(casas) }).where(eq(unidades.codigo, codigo)).returning();
    await auditar(tx, autor, "unidade.alterar", codigo, antes, depois);
    return { ok: true };
  });

export const excluirUnidade = (codigo: string, autor: string) =>
  gravar(async (tx): Promise<Gravado> => {
    const antes = await travarSemUso(tx, codigo, "ser excluida");
    await tx.delete(unidades).where(eq(unidades.codigo, codigo));
    await auditar(tx, autor, "unidade.excluir", codigo, antes, null);
    return { ok: true };
  });
