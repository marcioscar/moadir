import { dec, type Decimal } from "./decimal.ts";
import { FATOR_BASE } from "./precos.ts";
import { comSinal, valorDoConsumo } from "./estoque.ts";

const INDIRETO_PCT = 11;
/** Custo financeiro por dia de prazo, em centésimos de milésimo da venda (0,085%). */
const FINANCEIRO_DIA = 85;
/** IR, PIS, COFINS e contribuição social: 5,94%. */
const IMPOSTOS = 594;

export type EntradaPlanilha = {
  casas: number;
  /** fator da semana do pedido */
  fator: number;
  quantidadeBruta: number;
  produzidaBruta: number;
  aceitaAprox: boolean;
  vendaCentavos: number;
  pesoDecimos: number;
  comissaoPct: number;
  diasPrazo: number;
  icmsPct: number;
  consumos: {
    operacao: number;
    unidade: string;
    casas: number;
    quantidadeBruta: number;
    /** 0 quando o produto não existe mais */
    indiceCusto: number;
    /** custo guardado no dia do lançamento, sem sinal; sem ele vale o custo atual do cadastro */
    custoCentavos?: number | null;
  }[];
};

/** Planilha de custo do encomendado. Valores em centavos; prejuízo = resultado negativo. */
export function calcularPlanilha(e: EntradaPlanilha) {
  const div = 10 ** e.casas;
  // quem aceita quantidade aproximada paga pelo que foi produzido
  const qtdBase = (e.aceitaAprox ? e.produzidaBruta : e.quantidadeBruta) || e.produzidaBruta;

  const consumos = e.consumos.map((c) =>
    c.custoCentavos == null
      ? valorDoConsumo({ ...c, fator: e.fator })
      : comSinal(c.operacao, c.custoCentavos),
  );
  const direto = consumos.reduce((a, b) => a + b, 0);
  let kg = 0;
  e.consumos.forEach((c, i) => {
    if (c.unidade.startsWith("K")) kg += consumos[i] < 0 ? -c.quantidadeBruta : c.quantidadeBruta;
  });

  const vendasTotal = dec(qtdBase).vezes(e.vendaCentavos).dividirInteiro(div).numero();
  const parte = (peso: Decimal | number, por: number) =>
    dec(vendasTotal).vezes(peso).dividirInteiro(por).numero();
  const indireto = parte(INDIRETO_PCT, 100);
  const custoVendas = parte(e.comissaoPct, 100);
  const cFinanceiro = parte(e.diasPrazo * FINANCEIRO_DIA, 100_000);
  const icms = parte(e.icmsPct, 100);
  const irPisCofins = parte(IMPOSTOS, 10_000);
  const subtotal = direto + indireto + custoVendas + cFinanceiro;
  const total = subtotal + icms + irPisCofins;

  const pesoTotal = dec(e.pesoDecimos).vezes(e.produzidaBruta).dividirInteiro(1000).numero();
  const posCalc = qtdBase > 0 ? dec(total).vezes(div).dividirInteiro(qtdBase).numero() : 0;
  return {
    qtdBase,
    consumos,
    resumo: {
      direto,
      indireto,
      custoVendasPct: e.comissaoPct,
      custoVendas,
      cFinanceiroDias: e.diasPrazo,
      cFinanceiro,
      subtotal,
      icmsPct: e.icmsPct,
      icms,
      irPisCofins,
      total,
      vendasTotal,
      resultado: vendasTotal - total,
      pesoTotal,
      posCalc,
      posCalcFator:
        e.fator > 0 ? dec(posCalc).vezes(FATOR_BASE).dividirInteiro(e.fator).numero() : 0,
      paraLucro: pesoTotal > 0 ? dec(total).vezes(1000).dividirInteiro(pesoTotal).numero() : 0,
      kgDif: kg - pesoTotal,
    },
  };
}
