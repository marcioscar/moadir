import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import { digitos, lerDocumentos, texto } from "./cadastro.server.ts";
import { banco } from "./cliente.server.ts";
import { fornecedores, movimentosEstoque, produtoFornecedores, produtos } from "./schema.ts";
import { auditar, gravar, Recusa, type Gravado, type Tx } from "./transacao.server.ts";

export type DadosFornecedor = Record<
  "nome" | "cnpj" | "inscricao" | "contato" | "telefone" | "email" | "endereco" | "cidade" | "uf" | "cep" | "observacao",
  string
> & { ativo: boolean };

type Fornecedor = typeof fornecedores.$inferSelect;

/** Nome igual, sem ligar para maiúsculas. Trava a tabela: dois cadastros juntos não repetem nome nem número. */
export async function acharPorNome(tx: Tx, nome: string) {
  await tx.execute(sql`LOCK TABLE fornecedores IN SHARE ROW EXCLUSIVE MODE`);
  const [igual] = await tx.select().from(fornecedores).where(sql`upper(${fornecedores.nome}) = upper(${nome})`);
  return igual;
}

/** Chamar só depois de `acharPorNome`, que trava a numeração. */
export async function incluirFornecedor(tx: Tx, dados: Omit<typeof fornecedores.$inferInsert, "id">, autor: string) {
  const [{ id }] = await tx.select({ id: sql<number>`coalesce(max(${fornecedores.id}), 0)::int + 1` }).from(fornecedores);
  const [novo] = await tx.insert(fornecedores).values({ id, ...dados }).returning();
  await auditar(tx, autor, "fornecedor.criar", id, null, novo);
  return id;
}

async function campos(tx: Tx, p: DadosFornecedor, atual?: Fornecedor) {
  const nome = texto(p.nome);
  if (!nome) throw new Recusa("informe o nome do fornecedor");
  const documentos = lerDocumentos(p, atual);
  const email = texto(p.email);
  if (email && !/^\S+@\S+\.\S+$/.test(email)) throw new Recusa("e-mail invalido");
  const igual = await acharPorNome(tx, nome);
  if (igual && igual.id !== atual?.id) throw new Recusa(`ja existe o fornecedor ${igual.id} com este nome`);
  if (documentos.cnpj && documentos.cnpj !== atual?.cnpj) {
    const [outro] = await tx
      .select()
      .from(fornecedores)
      .where(and(eq(fornecedores.cnpj, documentos.cnpj), atual ? ne(fornecedores.id, atual.id) : undefined))
      .limit(1);
    if (outro) throw new Recusa(`este documento ja e do fornecedor ${outro.id} - ${outro.nome}`);
  }
  return {
    nome, ...documentos, email, inscricao: texto(p.inscricao), contato: texto(p.contato), telefone: digitos(p.telefone),
    endereco: texto(p.endereco), cidade: texto(p.cidade), observacao: texto(p.observacao), ativo: p.ativo,
  };
}

export const criarFornecedor = (p: DadosFornecedor, autor: string) =>
  gravar(async (tx): Promise<Gravado & { id?: number }> => ({
    ok: true, id: await incluirFornecedor(tx, await campos(tx, p), autor),
  }));

export const alterarFornecedor = (id: number, p: DadosFornecedor, autor: string) =>
  gravar(async (tx): Promise<Gravado> => {
    // trava a tabela antes da linha, na mesma ordem do cadastro novo
    await acharPorNome(tx, "");
    const [antes] = await tx.select().from(fornecedores).where(eq(fornecedores.id, id)).for("update");
    if (!antes) throw new Recusa("fornecedor nao encontrado");
    const [depois] = await tx.update(fornecedores).set(await campos(tx, p, antes)).where(eq(fornecedores.id, id)).returning();
    await auditar(tx, autor, "fornecedor.alterar", id, antes, depois);
    return { ok: true };
  });

/** Entradas de material, sem as que foram desfeitas. Nomes por extenso: dentro do EXISTS, "id" seria o de `d`. */
const ehEntrada = sql`movimentos_estoque.operacao = 1 AND NOT EXISTS (
  SELECT 1 FROM movimentos_estoque d WHERE d.estorno_de = movimentos_estoque.id)`;

export async function listarFornecedores() {
  const ultimas = banco()
    .select({ fornecedorId: movimentosEstoque.fornecedorId, data: sql<string>`max(${movimentosEstoque.data})::text`.as("ultima") })
    .from(movimentosEstoque)
    .where(ehEntrada)
    .groupBy(movimentosEstoque.fornecedorId)
    .as("ultimas");
  return banco()
    .select({
      id: fornecedores.id, nome: fornecedores.nome, cnpj: fornecedores.cnpj, contato: fornecedores.contato,
      telefone: fornecedores.telefone, ativo: fornecedores.ativo, ultimaEntrada: ultimas.data,
    })
    .from(fornecedores)
    .leftJoin(ultimas, eq(ultimas.fornecedorId, fornecedores.id))
    .orderBy(desc(fornecedores.ativo), asc(fornecedores.nome));
}

export async function obterFornecedor(id: number) {
  const [[fornecedor], itens, entradas] = await Promise.all([
    banco().select().from(fornecedores).where(eq(fornecedores.id, id)),
    banco()
      .select({ id: produtos.id, nome: produtos.descricao })
      .from(produtoFornecedores)
      .innerJoin(produtos, eq(produtos.id, produtoFornecedores.produtoId))
      .where(eq(produtoFornecedores.fornecedorId, id))
      .orderBy(asc(produtos.descricao)),
    banco()
      .select({
        id: movimentosEstoque.id, data: movimentosEstoque.data, documento: movimentosEstoque.documento,
        numero: movimentosEstoque.documentoNumero, produtoNome: produtos.descricao, unidade: produtos.unidade,
        quantidade: movimentosEstoque.quantidade, valorCentavos: movimentosEstoque.valorCentavos,
      })
      .from(movimentosEstoque)
      .innerJoin(produtos, eq(produtos.id, movimentosEstoque.produtoId))
      .where(and(eq(movimentosEstoque.fornecedorId, id), ehEntrada))
      .orderBy(desc(movimentosEstoque.data), desc(movimentosEstoque.id))
      .limit(20),
  ]);
  if (!fornecedor) return null;
  const { legado: _, ...dados } = fornecedor;
  return { fornecedor: dados, produtos: itens, entradas };
}

/** Para as listas de escolha. */
export const fornecedoresAtivos = () =>
  banco()
    .select({ id: fornecedores.id, nome: fornecedores.nome })
    .from(fornecedores)
    .where(eq(fornecedores.ativo, true))
    .orderBy(asc(fornecedores.nome));
