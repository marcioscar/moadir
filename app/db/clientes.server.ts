import { and, eq, ne, sql } from "drizzle-orm";
import { documentoValido, limparDocumento } from "../regras/documento.ts";
import { clientes } from "./schema.ts";
import { auditar, gravar, lerContador, Recusa, salvarContador, type Tx } from "./transacao.server.ts";

export type DadosCliente = Record<
  "nome" | "fantasia" | "cnpj" | "inscricao" | "endereco" | "bairro" | "cidade" | "uf" | "cep" | "telefone1" | "telefone2",
  string
> & { aceitarRepetido: boolean };

type Salvo = { ok: boolean; erro?: string; id?: number; repetido?: boolean };
class Repetido extends Recusa {}

async function campos(tx: Tx, p: DadosCliente, atual?: typeof clientes.$inferSelect) {
  const texto = (s: string) => s.trim().replace(/\s+/g, " ") || null;
  const digitos = (s: string) => s.replace(/\D/g, "") || null;
  const nome = texto(p.nome);
  if (!nome) throw new Recusa("informe o nome do cliente");
  const uf = texto(p.uf)?.toUpperCase() ?? null;
  if (uf && !/^[A-Z]{2}$/.test(uf)) throw new Recusa("UF invalida");
  const cep = digitos(p.cep);
  if (cep && cep.length !== 8 && cep !== atual?.cep) throw new Recusa("o CEP deve ter 8 digitos");
  const cnpj = limparDocumento(p.cnpj) || null;
  // documento antigo que não mudou passa: há cadastros velhos com número errado
  if (cnpj && cnpj !== atual?.cnpj) {
    if (!documentoValido(cnpj)) throw new Recusa("CNPJ ou CPF invalido: confira os digitos");
    const [outro] = await tx
      .select({ id: clientes.id, nome: clientes.nome })
      .from(clientes)
      .where(and(eq(clientes.cnpj, cnpj), atual ? ne(clientes.id, atual.id) : undefined))
      .limit(1);
    if (outro && !p.aceitarRepetido) throw new Repetido(`este documento ja e do cliente ${outro.id} - ${outro.nome}`);
  }
  return {
    nome, cnpj, uf, cep, inscricao: texto(p.inscricao), endereco: texto(p.endereco), bairro: texto(p.bairro),
    cidade: texto(p.cidade), telefone1: digitos(p.telefone1), telefone2: digitos(p.telefone2), nomeGuerra: texto(p.fantasia),
  };
}

/** Marca quando a recusa foi por documento repetido, para a tela oferecer seguir mesmo assim. */
async function gravarCliente(acao: (tx: Tx) => Promise<Salvo>): Promise<Salvo> {
  let repetido = false;
  const r = await gravar(async (tx) => {
    try {
      return await acao(tx);
    } catch (e) {
      repetido = e instanceof Repetido;
      throw e;
    }
  });
  return repetido ? { ...r, repetido } : r;
}

export const criarCliente = (p: DadosCliente, autor: string) =>
  gravarCliente(async (tx) => {
    const ultimo = await lerContador(tx, "ultimo_cliente");
    const dados = await campos(tx, p);
    const { rows } = await tx.execute<{ id: number }>(sql`
      SELECT n AS id FROM generate_series(${ultimo + 1}::int, ${ultimo + 100_000}::int) n
      WHERE NOT EXISTS (SELECT 1 FROM clientes WHERE id = n)
        AND NOT EXISTS (SELECT 1 FROM guias WHERE cliente_numero = n)
      ORDER BY n LIMIT 1`);
    const id = rows[0].id;
    const [novo] = await tx.insert(clientes).values({ id, ...dados }).returning();
    await salvarContador(tx, "ultimo_cliente", id);
    await auditar(tx, autor, "cliente.criar", id, null, novo);
    return { ok: true, id };
  });

export const alterarCliente = (id: number, p: DadosCliente, autor: string) =>
  gravarCliente(async (tx) => {
    const [antes] = await tx.select().from(clientes).where(eq(clientes.id, id)).for("update");
    if (!antes) throw new Recusa("cliente nao encontrado");
    const [depois] = await tx.update(clientes).set(await campos(tx, p, antes)).where(eq(clientes.id, id)).returning();
    await auditar(tx, autor, "cliente.alterar", id, antes, depois);
    return { ok: true, id };
  });
