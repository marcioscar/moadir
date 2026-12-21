import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

// Convenções
//  - quantidades: na unidade do item (KG, MIL...), já com as casas decimais aplicadas
//  - *_centavos: inteiro; indice_*: base que, multiplicada pelo fator da semana, dá o preço
//  - legado: registro original do MUMPS, sem alteração, para auditoria
//  - *_numero sem vínculo + *_id com vínculo: o sistema antigo apagava cadastros e
//    reaproveitava números de encomenda; o número fica sempre, o vínculo só se confere.
const quantidade = (nome: string) =>
  numeric(nome, { precision: 15, scale: 3, mode: "number" });
const medida = (nome: string) =>
  numeric(nome, { precision: 9, scale: 2, mode: "number" });
const idAuto = () =>
  bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity();
const centavos = (nome: string) => bigint(nome, { mode: "number" });

// ── Cadastros ────────────────────────────────────────────────────────────────

export const unidades = pgTable("unidades", {
  codigo: text("codigo").primaryKey(),
  casas: smallint("casas").notNull(),
});

export const parametros = pgTable("parametros", {
  chave: text("chave").primaryKey(),
  valor: text("valor").notNull(),
});

/** semana = AASS, ex. "2636" */
export const fatoresSemana = pgTable(
  "fatores_semana",
  { semana: text("semana").primaryKey(), fator: integer("fator").notNull() },
  (t) => [check("fatores_semana_formato", sql`${t.semana} ~ '^[0-9]{4}$'`)],
);

/** Classificação em 3 níveis; classe/familia = 0 no nível de cima. */
export const grupos = pgTable(
  "grupos",
  {
    grupo: integer("grupo").notNull(),
    classe: integer("classe").notNull().default(0),
    familia: integer("familia").notNull().default(0),
    nome: text("nome").notNull(),
  },
  (t) => [primaryKey({ columns: [t.grupo, t.classe, t.familia] })],
);

export const fornecedores = pgTable("fornecedores", {
  id: integer("id").primaryKey(),
  nome: text("nome").notNull(),
  cnpj: text("cnpj"),
  inscricao: text("inscricao"),
  contato: text("contato"),
  telefone: text("telefone"),
  email: text("email"),
  endereco: text("endereco"),
  cidade: text("cidade"),
  uf: text("uf"),
  cep: text("cep"),
  observacao: text("observacao"),
  /** desativado some das listas de escolha, mas o histórico continua */
  ativo: boolean("ativo").notNull().default(true),
  legado: text("legado"),
});

export const clientes = pgTable(
  "clientes",
  {
    id: integer("id").primaryKey(),
    nome: text("nome").notNull(),
    endereco: text("endereco"),
    bairro: text("bairro"),
    cidade: text("cidade"),
    cep: text("cep"),
    uf: text("uf"),
    cnpj: text("cnpj"),
    inscricao: text("inscricao"),
    telefone1: text("telefone1"),
    telefone2: text("telefone2"),
    nomeGuerra: text("nome_guerra"),
    legado1: text("legado1"),
    legado2: text("legado2"),
  },
  (t) => [index("clientes_nome_idx").on(t.nome)],
);

export const produtos = pgTable("produtos", {
  id: integer("id").primaryKey(),
  descricao: text("descricao").notNull(),
  unidade: text("unidade").notNull().references(() => unidades.codigo),
  grupo: integer("grupo"),
  classe: integer("classe"),
  familia: integer("familia"),
  pontoMinimo: quantidade("ponto_minimo"),
  pontoPedido: quantidade("ponto_pedido"),
  pontoMaximo: quantidade("ponto_maximo"),
  embalagem: text("embalagem"),
  indiceCusto: integer("indice_custo").notNull().default(0),
  indiceVenda: integer("indice_venda").notNull().default(0),
  faixaDesconto: integer("faixa_desconto"),
  local: text("local"),
  peso: numeric("peso", { precision: 12, scale: 1, mode: "number" }),
  origem: text("origem"),
  classifFiscal: text("classif_fiscal"),
  tributaIpi: boolean("tributa_ipi").notNull().default(false),
  saldoDisponivel: quantidade("saldo_disponivel").notNull().default(0),
  saldoReservado: quantidade("saldo_reservado").notNull().default(0),
  ultimoFornecedorId: integer("ultimo_fornecedor_id").references(
    () => fornecedores.id,
  ),
  legado: text("legado"),
});

/** Utilização imediata (código U). O código é texto: "1", "01" e "0001" são itens diferentes. */
export const produtosImediatos = pgTable("produtos_imediatos", {
  codigo: text("codigo").primaryKey(),
  descricao: text("descricao").notNull(),
  unidade: text("unidade").notNull().references(() => unidades.codigo),
  referencia: text("referencia"),
  dataCadastro: date("data_cadastro"),
  embalagem: text("embalagem"),
  custoCentavos: centavos("custo_centavos"),
  vendaCentavos: centavos("venda_centavos"),
  local: text("local"),
  saldoDisponivel: quantidade("saldo_disponivel").notNull().default(0),
  saldoReservado: quantidade("saldo_reservado").notNull().default(0),
  legado: text("legado"),
});

export const produtoFornecedores = pgTable(
  "produto_fornecedores",
  {
    produtoId: integer("produto_id").notNull().references(() => produtos.id),
    fornecedorId: integer("fornecedor_id")
      .notNull()
      .references(() => fornecedores.id),
    ultimaCompra: date("ultima_compra"),
  },
  (t) => [primaryKey({ columns: [t.produtoId, t.fornecedorId] })],
);

// ── Fábrica ──────────────────────────────────────────────────────────────────

export const encomendas = pgTable(
  "encomendas",
  {
    id: integer("id").primaryKey(),
    produto: text("produto").notNull(),
    unidade: text("unidade").notNull().references(() => unidades.codigo),
    clienteId: integer("cliente_id").notNull().references(() => clientes.id),
    dataPedido: date("data_pedido"),
    quantidade: quantidade("quantidade").notNull(),
    aceitaAprox: boolean("aceita_aprox").notNull(),
    embalagem: text("embalagem"),
    custoCentavos: centavos("custo_centavos").notNull().default(0),
    vendaCentavos: centavos("venda_centavos").notNull().default(0),
    orcadoCentavos: centavos("orcado_centavos").notNull().default(0),
    local: text("local"),
    peso: numeric("peso", { precision: 12, scale: 1, mode: "number" }),
    origem: text("origem"),
    classifFiscal: text("classif_fiscal"),
    tributaIpi: boolean("tributa_ipi").notNull().default(false),
    /** campo 18: a API antiga o chama de "quantidade produzida" */
    saldoDisponivel: quantidade("saldo_disponivel").notNull().default(0),
    saldoReservado: quantidade("saldo_reservado").notNull().default(0),
    comissaoPct: integer("comissao_pct").notNull().default(0),
    diasPrazo: integer("dias_prazo").notNull().default(0),
    icmsPct: integer("icms_pct").notNull().default(0),
    estado: smallint("estado").notNull().default(0),
    legado: text("legado"),
  },
  (t) => [
    index("encomendas_cliente_idx").on(t.clienteId),
    index("encomendas_estado_idx").on(t.estado),
    index("encomendas_data_idx").on(t.dataPedido),
    check("encomendas_estado_valido", sql`${t.estado} BETWEEN 0 AND 9`),
  ],
);

export const guias = pgTable(
  "guias",
  {
    numero: integer("numero").primaryKey(),
    encomendaId: integer("encomenda_id").references(() => encomendas.id),
    clienteNumero: integer("cliente_numero"),
    clienteId: integer("cliente_id").references(() => clientes.id),
    dataPedido: date("data_pedido"),
    dataEntrega: date("data_entrega"),
    /** peças, ou gramas quando a encomenda é em KG */
    quantidadeBruta: bigint("quantidade_bruta", { mode: "number" }).notNull(),
    larguraMm: medida("largura_mm"),
    comprimentoMm: medida("comprimento_mm"),
    espessura: medida("espessura"),
    metros: integer("metros"),
    larguraExtrusaoMm: medida("largura_extrusao_mm"),
    sanfonaTipo: text("sanfona_tipo"),
    sanfonaMm: integer("sanfona_mm"),
    cintados: integer("cintados"),
    pacotes: integer("pacotes"),
    solda: text("solda"),
    impresso: boolean("impresso").notNull().default(false),
    vias: smallint("vias"),
    refile: text("refile"),
    tratamento: text("tratamento"),
    requisicao: integer("requisicao"),
    legado: text("legado"),
  },
  (t) => [uniqueIndex("guias_encomenda_idx").on(t.encomendaId)],
);

export const guiaItens = pgTable(
  "guia_itens",
  {
    guiaNumero: integer("guia_numero").notNull().references(() => guias.numero),
    papel: text("papel", {
      enum: ["pigmento", "polietileno", "mistura"],
    }).notNull(),
    produtoNumero: integer("produto_numero").notNull(),
    produtoId: integer("produto_id").references(() => produtos.id),
    pesoGramas: bigint("peso_gramas", { mode: "number" }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.guiaNumero, t.papel] }),
    check(
      "guia_itens_papel_valido",
      sql`${t.papel} IN ('pigmento','polietileno','mistura')`,
    ),
  ],
);

// ── Estoque ──────────────────────────────────────────────────────────────────

/**
 * operacao: 1 entrada, 2 saída, 3 estorno de entrada, 4 estorno de saída,
 * 5 transferência, 6 perda. Somam no saldo: 1 e 4.
 * item_tipo: P produto, U utilização imediata, E encomenda acabada.
 */
export const movimentosEstoque = pgTable(
  "movimentos_estoque",
  {
    id: idAuto(),
    data: date("data").notNull(),
    operacao: smallint("operacao").notNull(),
    documento: text("documento").notNull(),
    documentoNumero: text("documento_numero"),
    itemTipo: text("item_tipo", { enum: ["P", "U", "E"] }).notNull(),
    itemNumero: integer("item_numero").notNull(),
    produtoId: integer("produto_id").references(() => produtos.id),
    imediatoCodigo: text("imediato_codigo").references(
      () => produtosImediatos.codigo,
    ),
    acabadoId: integer("acabado_id").references(() => encomendas.id),
    quantidade: quantidade("quantidade").notNull(),
    /** encomenda em que o material foi usado */
    encomendaNumero: integer("encomenda_numero"),
    encomendaId: integer("encomenda_id").references(() => encomendas.id),
    doReservado: boolean("do_reservado").notNull().default(false),
    valorCentavos: centavos("valor_centavos"),
    custoCentavos: centavos("custo_centavos"),
    ipiCentavos: centavos("ipi_centavos"),
    fornecedorId: integer("fornecedor_id").references(() => fornecedores.id),
    /** motivo da perda ou do ajuste */
    observacao: text("observacao"),
    /** pedido de compra que esta entrada atende */
    pedidoNumero: integer("pedido_numero").references((): AnyPgColumn => pedidosCompra.numero),
    /** movimento que este desfaz; cada um só pode ser desfeito uma vez */
    estornoDe: bigint("estorno_de", { mode: "number" }).references(
      (): AnyPgColumn => movimentosEstoque.id,
    ),
    legadoDia: integer("legado_dia"),
    legadoOperacao: text("legado_operacao"),
    legadoSeq: integer("legado_seq"),
  },
  (t) => [
    uniqueIndex("movimentos_legado_idx").on(
      t.legadoDia,
      t.legadoOperacao,
      t.legadoSeq,
    ),
    uniqueIndex("movimentos_estorno_idx").on(t.estornoDe),
    index("movimentos_pedido_idx").on(t.pedidoNumero),
    index("movimentos_acabado_idx").on(t.acabadoId),
    index("movimentos_item_idx").on(t.itemTipo, t.itemNumero, t.data),
    index("movimentos_data_idx").on(t.data),
    index("movimentos_encomenda_idx").on(t.encomendaId),
    check("movimentos_operacao_valida", sql`${t.operacao} BETWEEN 1 AND 6`),
    check("movimentos_item_valido", sql`${t.itemTipo} IN ('P','U','E')`),
    check(
      "movimentos_vinculo_coerente",
      sql`(${t.produtoId} IS NULL OR ${t.itemTipo} = 'P') AND (${t.imediatoCodigo} IS NULL OR ${t.itemTipo} = 'U') AND (${t.acabadoId} IS NULL OR ${t.itemTipo} = 'E')`,
    ),
  ],
);

/** Saldo do cartão de estoque antes do primeiro movimento guardado. */
export const estoqueSaldosIniciais = pgTable(
  "estoque_saldos_iniciais",
  {
    itemTipo: text("item_tipo", { enum: ["P", "U", "E"] }).notNull(),
    itemNumero: integer("item_numero").notNull(),
    quantidade: quantidade("quantidade").notNull(),
  },
  (t) => [primaryKey({ columns: [t.itemTipo, t.itemNumero] })],
);

/** Material e horas-máquina lançados em cada encomenda; base da planilha de custo. */
export const consumos = pgTable(
  "consumos",
  {
    id: idAuto(),
    encomendaNumero: integer("encomenda_numero").notNull(),
    encomendaId: integer("encomenda_id").references(() => encomendas.id),
    sequencia: integer("sequencia").notNull(),
    data: date("data").notNull(),
    operacao: smallint("operacao").notNull(),
    requisicao: text("requisicao"),
    itemTipo: text("item_tipo", { enum: ["P", "U", "E"] }).notNull(),
    itemNumero: integer("item_numero").notNull(),
    produtoId: integer("produto_id").references(() => produtos.id),
    unidade: text("unidade").notNull().references(() => unidades.codigo),
    quantidade: quantidade("quantidade").notNull(),
    movimentoId: bigint("movimento_id", { mode: "number" }).references(
      () => movimentosEstoque.id,
    ),
  },
  (t) => [
    uniqueIndex("consumos_numero_seq_idx").on(t.encomendaNumero, t.sequencia),
    index("consumos_encomenda_idx").on(t.encomendaId),
    index("consumos_produto_idx").on(t.produtoId),
    check("consumos_operacao_valida", sql`${t.operacao} BETWEEN 1 AND 6`),
  ],
);

// ── Compras ──────────────────────────────────────────────────────────────────

export const pedidosCompra = pgTable("pedidos_compra", {
  numero: integer("numero").primaryKey(),
  dataPedido: date("data_pedido"),
  dataEntrega: date("data_entrega"),
  fornecedorId: integer("fornecedor_id").references(() => fornecedores.id),
  observacao: text("observacao"),
  /** não se espera mais nada dele, mesmo que tenha faltado material */
  encerrado: boolean("encerrado").notNull().default(false),
});

export const pedidoCompraItens = pgTable(
  "pedido_compra_itens",
  {
    pedidoNumero: integer("pedido_numero")
      .notNull()
      .references(() => pedidosCompra.numero),
    produtoNumero: integer("produto_numero").notNull(),
    produtoId: integer("produto_id").references(() => produtos.id),
    fornecedorId: integer("fornecedor_id").references(() => fornecedores.id),
    quantidade: quantidade("quantidade").notNull(),
    valorUnitario: numeric("valor_unitario", { precision: 14, scale: 4, mode: "number" }),
  },
  (t) => [primaryKey({ columns: [t.pedidoNumero, t.produtoNumero] })],
);

// ── Prejuízo (histórico gravado pelo sistema antigo) ─────────────────────────

/** O sistema antigo recomeça a semana 1 todo ano, por isso o ano faz parte da chave. */
export const prejuizosSemana = pgTable(
  "prejuizos_semana",
  {
    ano: integer("ano").notNull(),
    semana: integer("semana").notNull(),
    guias: integer("guias").notNull(),
    totalCentavos: centavos("total_centavos").notNull(),
  },
  (t) => [primaryKey({ columns: [t.ano, t.semana] })],
);

export const prejuizosHistorico = pgTable(
  "prejuizos_historico",
  {
    ano: integer("ano").notNull(),
    semana: integer("semana").notNull(),
    registro: integer("registro").notNull(),
    data: date("data").notNull(),
    encomendaNumero: integer("encomenda_numero").notNull(),
    clienteNumero: integer("cliente_numero").notNull(),
    clienteId: integer("cliente_id").references(() => clientes.id),
    descricao: text("descricao"),
    valorCentavos: centavos("valor_centavos").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.ano, t.semana, t.registro] }),
    index("prejuizos_data_idx").on(t.data),
  ],
);

/** Planilha fechada pelo site: congela o resultado e entra na semana do fechamento. */
export const fechamentos = pgTable(
  "fechamentos",
  {
    encomendaId: integer("encomenda_id").primaryKey().references(() => encomendas.id),
    data: date("data").notNull(),
    ano: integer("ano").notNull(),
    semana: integer("semana").notNull(),
    vendaCentavos: centavos("venda_centavos").notNull(),
    custoCentavos: centavos("custo_centavos").notNull(),
    resultadoCentavos: centavos("resultado_centavos").notNull(),
    /** para devolver a encomenda ao estágio em que estava, se reabrir */
    estadoAntes: smallint("estado_antes").notNull(),
    autor: text("autor").notNull(),
  },
  (t) => [index("fechamentos_semana_idx").on(t.ano, t.semana)],
);

// ── UNIEX ────────────────────────────────────────────────────────────────────

export const extrusoras = pgTable("extrusoras", {
  id: integer("id").primaryKey(),
  larguraMin: numeric("largura_min", { precision: 8, scale: 2, mode: "number" }),
  larguraMax: numeric("largura_max", { precision: 8, scale: 2, mode: "number" }),
  kgPorHora: numeric("kg_por_hora", { precision: 8, scale: 2, mode: "number" }),
  refileLateral: boolean("refile_lateral").notNull().default(false),
  refileCentral: boolean("refile_central").notNull().default(false),
  corona: boolean("corona").notNull().default(false),
});

export const extrusoraResinas = pgTable(
  "extrusora_resinas",
  {
    extrusoraId: integer("extrusora_id")
      .notNull()
      .references(() => extrusoras.id),
    resina: text("resina").notNull(),
  },
  (t) => [primaryKey({ columns: [t.extrusoraId, t.resina] })],
);

export const extrusoraCargas = pgTable(
  "extrusora_cargas",
  {
    extrusoraId: integer("extrusora_id")
      .notNull()
      .references(() => extrusoras.id),
    guiaNumero: integer("guia_numero").notNull(),
    data: date("data"),
    quantidadeKg: quantidade("quantidade_kg").notNull(),
    horas: numeric("horas", { precision: 10, scale: 2, mode: "number" }).notNull(),
    terminada: boolean("terminada").notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.extrusoraId, t.guiaNumero] })],
);

// ── Usuários ─────────────────────────────────────────────────────────────────

export const usuarios = pgTable(
  "usuarios",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    nome: text("nome").notNull(),
    role: text("role", { enum: ["admin", "gerente", "operador"] }).notNull(),
    passwordHash: text("password_hash").notNull(),
    salt: text("salt").notNull(),
    trocarSenha: boolean("trocar_senha").notNull().default(true),
    criadoEm: timestamp("criado_em", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("usuarios_email_idx").on(sql`lower(${t.email})`),
    check(
      "usuarios_role_valido",
      sql`${t.role} IN ('admin','gerente','operador')`,
    ),
  ],
);

/** Horas de máquina marcadas pela leitura do QR da guia: uma leitura abre, a seguinte fecha. */
export const apontamentosHora = pgTable(
  "apontamentos_hora",
  {
    id: idAuto(),
    encomendaId: integer("encomenda_id").notNull().references(() => encomendas.id),
    /** a hora-máquina, que é um produto do cadastro */
    produtoId: integer("produto_id").notNull().references(() => produtos.id),
    inicio: timestamp("inicio", { withTimezone: true }).notNull(),
    fim: timestamp("fim", { withTimezone: true }),
    autorInicio: text("autor_inicio").notNull(),
    autorFim: text("autor_fim"),
    horas: numeric("horas", { precision: 9, scale: 2, mode: "number" }),
    consumoId: bigint("consumo_id", { mode: "number" }).references(() => consumos.id),
    cancelado: boolean("cancelado").notNull().default(false),
  },
  (t) => [
    uniqueIndex("apontamentos_aberto_idx").on(t.encomendaId, t.produtoId).where(sql`${t.fim} IS NULL`),
    index("apontamentos_inicio_idx").on(t.inicio),
  ],
);

/** Quem mudou o quê. `antes` e `depois` guardam o registro inteiro. */
export const auditoria = pgTable(
  "auditoria",
  {
    id: idAuto(),
    quando: timestamp("quando", { withTimezone: true }).notNull().defaultNow(),
    autor: text("autor").notNull(),
    acao: text("acao").notNull(),
    chave: text("chave").notNull(),
    antes: jsonb("antes"),
    depois: jsonb("depois"),
  },
  (t) => [index("auditoria_chave_idx").on(t.acao, t.chave), index("auditoria_quando_idx").on(t.quando)],
);

// ── Controle da importação ───────────────────────────────────────────────────

export const importacoes = pgTable("importacoes", {
  id: idAuto(),
  arquivo: text("arquivo").notNull(),
  sha256: text("sha256").notNull(),
  extraidoEm: text("extraido_em"),
  /** momento em que os dados saíram do sistema antigo; arquivo mais velho que o último é recusado */
  dadosDe: timestamp("dados_de", { mode: "string" }),
  importadoEm: timestamp("importado_em", { withTimezone: true })
    .notNull()
    .defaultNow(),
  resumo: jsonb("resumo").notNull(),
});

/** Última versão conhecida dos registros do sistema antigo: a base para saber o que mudou lá. */
export const legadoGlobais = pgTable("legado_globais", {
  global: text("global").primaryKey(),
  /** JSON [[chave, valor], ...] compactado com gzip, em base64 */
  conteudo: text("conteudo").notNull(),
  registros: integer("registros").notNull(),
});

export const importacaoOcorrencias = pgTable(
  "importacao_ocorrencias",
  {
    id: idAuto(),
    importacaoId: bigint("importacao_id", { mode: "number" }).notNull(),
    /** true = o registro não entrou; false = entrou com ressalva */
    rejeitado: boolean("rejeitado").notNull(),
    tabela: text("tabela").notNull(),
    motivo: text("motivo").notNull(),
    chave: text("chave").notNull(),
    valor: text("valor"),
  },
  (t) => [
    foreignKey({ columns: [t.importacaoId], foreignColumns: [importacoes.id] }),
    index("ocorrencias_motivo_idx").on(t.importacaoId, t.tabela, t.motivo),
  ],
);
