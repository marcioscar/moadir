// Orçamento de bobinas tubulares e de laminado plano para cobertura (rotinas OR5/OR6 e OR4 do sistema antigo).
// As contas cortam as casas como o MUMPS (divisão inteira), na mesma ordem.
import { FATOR_BASE } from "./precos.ts";

/** O preço parte do custo do PEAD BF 4810 (produto 266), como no sistema antigo. */
export const PRODUTO_BASE_BOBINA = 266;
/** Acréscimo da impressão por cor, frente e verso (^ORC do sistema antigo, sem mudança desde 1986). */
const IMPRESSAO = {
  frente: [1440, 1520, 1680, 1760],
  verso: [880, 920, 960, 1000],
  frenteChapado: [1680, 1760, 1920, 2000],
  versoChapado: [920, 1000, 1080, 1120],
};
/** Desconto em décimos de % por quantas vezes o pedido cabe na quantidade mínima: 2 vezes 15%, ..., 12 ou mais 21,5%. */
const DESCONTOS = [150, 165, 170, 175, 180, 185, 190, 195, 200, 205, 210, 215];
const ACRESCIMO_PIGMENTO = 8;
export const MINIMO_KG = { liso: 80, impresso: 125 };

export type PedidoBobina = {
  quantidadeKg: number;
  /** largura da bobina em milímetros (o terminal pedia cm com uma casa) */
  larguraMm: number;
  /** espessura das duas paredes em centésimos de milímetro: 10 = 0,010 */
  espessura: number;
  pigmentado: boolean;
  /** cores na frente (0 = sem impressão) e no verso */
  frente: number;
  verso: number;
  chapado: boolean;
};

export type CotacaoBobina = {
  codigo: string;
  quantidadeKg: number;
  minimoKg: number;
  abaixoDoMinimo: boolean;
  descontoPct: number;
  precoKgCentavos: number;
  totalCentavos: number;
};

const div = (a: number, b: number) => Math.trunc(a / b);

export function validarBobina(p: PedidoBobina): string | null {
  if (!Number.isInteger(p.quantidadeKg) || p.quantidadeKg < 1 || p.quantidadeKg > 9999) return "quantidade de 1 a 9999 kg";
  if (!Number.isInteger(p.larguraMm) || p.larguraMm < 40 || p.larguraMm > 9999) return "largura de 4,0 a 999,9 cm";
  if (!Number.isInteger(p.espessura) || p.espessura < 1 || p.espessura > 99) return "espessura de 0,001 a 0,099";
  if (!Number.isInteger(p.frente) || p.frente < 0 || p.frente > 4) return "frente de 0 a 4 cores";
  if (!Number.isInteger(p.verso) || p.verso < 0 || p.verso > 2) return "verso de 0 a 2 cores";
  if (p.verso && !p.frente) return "verso so com impressao na frente";
  return null;
}

/** `indiceBase` é o índice de custo do produto 266; `fator`, o fator da semana. */
export function cotarBobina(p: PedidoBobina, indiceBase: number, fator: number): CotacaoBobina {
  const erro = validarBobina(p);
  if (erro) throw new Error(erro);
  const custo = div(div(fator * (indiceBase * 180), FATOR_BASE), 10);
  const area = p.larguraMm * 100;
  const tamanho = div(area * p.espessura, 100);
  const impresso = p.frente > 0;
  const minimoKg = impresso ? MINIMO_KG.impresso : MINIMO_KG.liso;
  const vezes = div(p.quantidadeKg, minimoKg);
  const sobra = p.quantidadeKg % minimoKg;

  // bobina estreita ou fina custa mais por kg: até 50%
  let indice = 100 + Math.min(div(50_000, tamanho), 50);
  if (p.pigmentado) indice = div(indice * (100 + ACRESCIMO_PIGMENTO), 100);
  let valor = indice * 1000;
  if (impresso) {
    const [frente, verso] = p.chapado ? [IMPRESSAO.frenteChapado, IMPRESSAO.versoChapado] : [IMPRESSAO.frente, IMPRESSAO.verso];
    valor += div(frente[p.frente - 1] * area, 10_000) + (p.verso ? div(verso[p.verso - 1] * area, 10_000) : 0);
  }
  const faixa = Math.min(vezes, 12);
  const desconto = (vezes > 1 || (vezes > 0 && sobra > 0)) && faixa >= 2 ? DESCONTOS[faixa - 2] : 0;
  valor = div(valor * (1000 - desconto), 1000);

  const precoKgCentavos = div(valor * custo * 112, 100_000_000);
  const quantidadeKg = p.quantidadeKg > minimoKg ? p.quantidadeKg : minimoKg;
  const codigo = `B${p.pigmentado ? "P" : "T"}${impresso ? `I${p.chapado ? "C" : ""}${p.frente}${p.verso ? `+${p.verso}` : ""}` : ""}`;
  return {
    codigo, quantidadeKg, minimoKg, abaixoDoMinimo: p.quantidadeKg < minimoKg, descontoPct: desconto / 10,
    precoKgCentavos, totalCentavos: quantidadeKg * precoKgCentavos,
  };
}

export type PedidoCobertura = { larguraCm: number; espessura: number; areaM2: number };

export function validarCobertura(p: PedidoCobertura): string | null {
  if (!Number.isInteger(p.larguraCm) || p.larguraCm < 10 || p.larguraCm > 99_999) return "largura da folha aberta a partir de 10 cm";
  if (!Number.isInteger(p.espessura) || p.espessura < 2 || p.espessura > 50) return "espessura de 0,002 a 0,050";
  if (!Number.isFinite(p.areaM2) || p.areaM2 < 1 || p.areaM2 > 1_000_000) return "informe a area a cobrir";
  return null;
}

/**
 * Laminado plano de PEBD: metros e peso como no OR4. O preço do OR4 usava um fator em cruzeiros de 1986,
 * por isso o kg sai da bobina lisa que gera a folha: a folha aberta é a bobina tubular cortada, com metade da largura.
 */
export function cotarCobertura(p: PedidoCobertura, indiceBase: number, fator: number) {
  const erro = validarCobertura(p);
  if (erro) throw new Error(erro);
  const metros = div(Math.trunc(p.areaM2) * 100, p.larguraCm);
  const pesoGramas = div(p.larguraCm * metros * p.espessura, 10);
  const bobina = cotarBobina(
    { quantidadeKg: Math.max(1, Math.ceil(pesoGramas / 1000)), larguraMm: p.larguraCm * 5, espessura: p.espessura,
      pigmentado: false, frente: 0, verso: 0, chapado: false },
    indiceBase, fator,
  );
  return { ...bobina, codigo: "LAM", metros, pesoKg: pesoGramas / 1000 };
}
