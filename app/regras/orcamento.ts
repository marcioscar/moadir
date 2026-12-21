import { dec, type Decimal } from "./decimal.ts";
import { FATOR_BASE, fatorOuBase } from "./precos.ts";

/** Produto que dá o custo de cada material, pela 2ª letra do código do saco. */
export const PRODUTO_DO_MATERIAL: Record<string, number> = {
  B: 300, // PEBD
  A: 393, // PEAD
  P: 256, // PP
};
const QTD_PADRAO_KG = 120;
/** Peso da tinta por número de cores, em décimos: 1 cor = 1,0; cada cor a mais soma 0,5. */
const decimosPorCores = (cores: number) => (cores >= 1 && cores <= 6 ? 5 + cores * 5 : 10);

/**
 * Cotação de um item. Devolve null se o código não indicar um material conhecido.
 * `indice` devolve o índice de custo do produto, ou 0 se não existir.
 */
export function calcularItemOrcamento(
  item: { codigo: string; quantidadeKg: number; larguraCm: number; pigmentoId?: number; tintaId?: number },
  indice: (produtoId: number) => number,
  fator: number,
): { quantidadeKg: number; precoKgCentavos: number; valorCentavos: number } | null {
  const material = PRODUTO_DO_MATERIAL[item.codigo[1]];
  const indiceMaterial = material ? indice(material) : 0;
  if (!indiceMaterial) return null;

  let base: Decimal = dec(indiceMaterial);
  if (item.codigo.includes("P") && item.pigmentoId) base = base.mais(indice(item.pigmentoId));
  if (item.codigo.includes("I") && item.tintaId) {
    const cores = Number(/\d$/.exec(item.codigo)?.[0] ?? 0);
    const tinta = dec(item.larguraCm).vezes(indice(item.tintaId)).vezes(decimosPorCores(cores));
    base = base.mais(tinta.vezes(dec("0.001"))); // largura em metros e décimos
  }
  const quantidadeKg = item.quantidadeKg || QTD_PADRAO_KG;
  const precoKg = base.vezes(fatorOuBase(fator)).vezes(dec(1 / FATOR_BASE));
  return {
    quantidadeKg,
    precoKgCentavos: precoKg.arredondar(),
    valorCentavos: precoKg.vezes(quantidadeKg).arredondar(),
  };
}
