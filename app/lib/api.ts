// Formatos trocados entre o servidor e as telas. As leituras estão em
// app/db/consultas.server.ts e as gravações em app/db/gravacoes.server.ts.

export type ClienteResumo = {
  id: number;
  nome: string;
  cidade: string;
  uf: string;
  cnpj: string;
};

export type ClientesResposta = {
  total: number;
  clientes: ClienteResumo[];
};

export type ClienteDetalhe = {
  id: number;
  nome: string;
  endereco: string;
  bairro: string;
  cidade: string;
  cep: string;
  uf: string;
  cnpj: string;
  inscricao: string;
  telefone1: string;
  telefone2: string;
  fantasia: string;
};

export type RelatorioResposta = {
  periodo: { dini: string; dfim: string };
  totalGeral: number;
  clientes: { id: number; nome: string; total: number }[];
};

export type FatorSemana = {
  semana: string;
  chave: string;
  fator: number;
};

export type FatoresResposta = {
  semanaAtual: string;
  chaveAtual: string;
  fatorAtual: number;
  markup: number;
  fatores: FatorSemana[];
};

export type Produto = {
  id: number;
  descricao: string;
  unidade: string;
  grupo: string;
  custo: number;
  venda: number;
  local: string;
  disponivel: number;
  reservado: number;
  estoque: number;
};

export type ProdutosResposta = {
  total: number;
  /** Semana de referência do fator (ex: "26/26" = semana 26 do ano 2026) */
  semana: string;
  /** Fator semanal aplicado aos preços base (÷10000 = multiplicador) */
  fator: number;
  produtos: Produto[];
};

export type ProdutoDetalhe = Produto & {
  peso: number;
  origem: string;
  classifFiscal: string;
  tributadoIpi: string;
};

export type SalvarProdutoParams = {
  descricao: string;
  unidade: string;
  /** "grupo.classe.familia"; vazio mantém o atual, ou copia o do produto modelo */
  grupo?: string;
  /** Preço em R$ de hoje (o backend converte pro índice base gravado) */
  custo: number;
  venda: number;
  local: string;
  peso: number;
  origem: string;
  classifFiscal: string;
  tributadoIpi: string;
};

export type SalvarProdutoResposta = {
  ok: boolean;
  id?: number;
  erro?: string;
};

export type RegistroDcp = {
  id: number;
  data: string;
  produtoId: number;
  clienteId: number;
  clienteNome: string;
  descricao: string;
  valor: number;
};

export type SemanaDcp = {
  semana: number;
  numGS: number;
  totalLP: number;
  subtotal: number;
  registros: RegistroDcp[];
};

export type DcpResposta = {
  filtro: { ini: number; fim: number; ano: number };
  anos: number[];
  totalGeral: number;
  semanas: SemanaDcp[];
};

export type Encomenda = {
  id: number;
  produto: string;
  unidade: string;
  clienteId: number;
  clienteNome: string;
  dataPedido: string;
  qtdPedida: number;
  qtdProduzida: number;
  embalagem: number;
  precoCusto: number;
  precoVenda: number;
  valorOrcado: number;
  pesoKg: number;
  aceitaAprox: string;
  localizacaoAlmox: string;
  codOrigem: string;
  classifFiscal: string;
  tributadoIpi: string;
  comissaoVenda: number;
  diasPrazo: number;
  icmPct: number;
  estado: number;
  estadoNome: string;
};

export type EncomendasResposta = {
  total: number;
  encomendas: Encomenda[];
};

export type MovimentoGSF = {
  seq: number;
  data: string;
  tipo: number;
  requisicao: number;
  quantidade: number;
  unidade: string;
  produtoId: number;
  produtoNome: string;
};

export type EncomendaDetalhe = {
  id: number;
  produto: string;
  unidade: string;
  clienteId: number;
  clienteNome: string;
  dataPedido: string;
  qtdPedida: number;
  qtdProduzida: number;
  embalagem: number;
  precoCusto: number;
  precoVenda: number;
  valorOrcado: number;
  pesoKg: number;
  aceitaAprox: string;
  localizacaoAlmox: string;
  codOrigem: string;
  classifFiscal: string;
  tributadoIpi: string;
  comissaoVenda: number;
  diasPrazo: number;
  icmPct: number;
  estado: number;
  estadoNome: string;
  movimentos: MovimentoGSF[];
};

export type NovaEncomendaParams = {
  pr1: string;
  pr2: string;
  pr3: number;
  pr4: string;
  pr5: number;
  pr6: string;
  pr9: number;
  pr10: number;
  pr11: number;
  pr12: number;
  pr13: string;
  pr14: number;
  pr15: string;
  pr16: string;
  pr17: string;
  pr23: number;
  pr24: number;
  pr25: number;
};

export type EncomendaResposta = { ok: boolean; id?: number; erro?: string };

export type EstadoAtualizacao = { ok: boolean; id: number; estado: number };

export type MovimentoPlanilha = {
  seq: number;
  data: string;
  tipo: number;
  reg: number;
  qtdRaw: number;
  qtdDec: number;
  unidade: string;
  produtoCod: string;
  produtoId: number;
  produtoNome: string;
  /** Valor em centavos (negativo = crédito, ex.: aparas) */
  valorCentavos: number;
};

export type ResumoPlanilha = {
  /** Soma dos movimentos (materiais + mão de obra), em centavos */
  direto: number;
  indireto: number;
  custoVendasPct: number;
  custoVendas: number;
  cFinanceiroDias: number;
  cFinanceiro: number;
  subtotal: number;
  icmsPct: number;
  icms: number;
  irPisCofins: number;
  total: number;
  /** Quantidade base × preço de venda, em centavos */
  vendasTotal: number;
  /** vendasTotal - total; negativo = prejuízo */
  resultado: number;
  /** Peso total em gramas×10 (mesma escala de pesoKgUnit) */
  pesoTotal: number;
  /** Custo pós-cálculo por unidade, em centavos */
  posCalc: number;
  /** posCalc convertido para o fator base (sem o multiplicador semanal) */
  posCalcFator: number;
  /** Preço por kg necessário para lucro zero, em centavos */
  paraLucro: number;
  /** Diferença entre kg movimentados e kg apurados pelo peso cadastrado */
  kgDif: number;
};

// Planilha de Custo de Encomendado — equivalente à rotina P34/PRO do sistema original.
export type PlanilhaCusto = {
  /** entregue, mas sem produção lançada no estoque: venda e resultado não valem */
  semProducao: boolean;
  id: number;
  produto: string;
  unidade: string;
  clienteId: number;
  clienteNome: string;
  dataPedido: string;
  qtdPedida: number;
  qtdProduzida: number;
  aceitaAprox: string;
  precoVenda: number;
  precoCusto: number;
  pesoKgUnit: number;
  estado: number;
  estadoNome: string;
  /** Semana/ano do fator aplicado (semana do pedido), formato "AA/SS" */
  semana: string;
  fator: number;
  qtdBase: number;
  movimentos: MovimentoPlanilha[];
  resumo: ResumoPlanilha;
  origem: string;
  classifFiscal: string;
  ipi: string;
};

export type ComposicaoItem = {
  produtoId: number;
  produtoNome: string;
  pesoKg: number;
  localizacao: string;
} | null;

export type GuiaServicoEncomenda = {
  produto: string;
  unidade: string;
  clienteId: number;
  clienteNome: string;
  dataPedido: string;
  qtdPedida: number;
  embalagem: number;
};

export type GuiaServicoDados = {
  dataPrevisaoEntrega: string;
  composicao: {
    pigmento: ComposicaoItem;
    polietileno: ComposicaoItem;
    mistura: ComposicaoItem;
  };
  sanfona: { tipo: "L" | "F" | "N"; mm: number };
  larguraDupla: boolean;
  metrosExtrudar: number;
  larguraExtrusaoCm: number;
  pesoMetroGramas: number;
  pacotes: number;
  cintados: number;
  via: number;
  /** "" = nenhum, "C" = centro, "1" = um lado, "2" = dois lados */
  refile: "" | "C" | "1" | "2";
  /** "" = nenhum, "F" = frente, "FV" = frente e verso */
  tratamento: "" | "F" | "FV";
  requisicaoNumero: number | null;
};

export type GuiaServicoResposta = {
  encomendaId: number;
  existeGuia: boolean;
  encomenda: GuiaServicoEncomenda;
  guia: GuiaServicoDados | null;
  erro?: string;
};

export type SalvarGuiaServicoParams = {
  id: number;
  dpe: string;
  pigId: number;
  pigPct: number;
  poliId: number;
  poliPct: number;
  mistId: number;
  sanfonaTipo: "L" | "F" | "N";
  sanfonaMm: number;
  larguraDupla: boolean;
  cintados: number;
  /** "manual" usa poliPesoKg/mistPesoKg/pigPesoKg em vez dos percentuais */
  modoPeso?: "pct" | "manual";
  poliPesoKg?: number;
  mistPesoKg?: number;
  pigPesoKg?: number;
  refile?: "" | "C" | "1" | "2";
  tratamento?: "" | "F" | "FV";
};

export type GuiaServicoSalvarResposta = {
  ok: boolean;
  id?: number;
  erro?: string;
};

export type LancarConsumoParams = {
  id: number;
  produtoId: number;
  /** 2 = Consumo/Saída, 4 = Devolução/Apara */
  tipo: 2 | 4;
  quantidade: number;
  reg?: number;
  /** YYYY-MM-DD; default hoje no backend */
  data?: string;
};

export type LancarConsumoResposta = {
  ok: boolean;
  seq?: number;
  valorCentavos?: number;
  erro?: string;
};

export type OrcamentoItemInput = {
  qtd: number;
  cod: string;
  l: number;
  c: number;
  e: number;
  /** Produto de pigmento (usado quando o código contém "P") */
  pigId?: number;
  /** Produto de tinta (usado quando o código contém "I") */
  tintaId?: number;
};

export type OrcamentoItemResultado = {
  item: number;
  codigo: string;
  dimensoes: string;
  qtd_kg: number;
  preco_kg: string;
  valor_item: string;
};

export type OrcamentoResposta = {
  status: string;
  itens: OrcamentoItemResultado[];
};

