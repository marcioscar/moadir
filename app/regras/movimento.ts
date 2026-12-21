// Nomes e efeito dos movimentos de estoque.

export const PERDA = 6;
/** Documento dos ajustes feitos pela contagem. */
export const INVENTARIO = "IN";

/** Quanto o movimento soma (+1) ou tira (-1) do estoque. A transferência só troca o material de lugar. */
export const sinalDoMovimento = (operacao: number): number =>
  operacao === 1 || operacao === 4 ? 1 : operacao === 5 ? 0 : -1;

export function nomeDoMovimento(m: { operacao: number; documento: string; itemTipo: string; encomendaNumero: number | null }): string {
  const { operacao: o } = m;
  if (o === 5) return "Transferência";
  if (o === PERDA) return "Perda";
  if (m.itemTipo === "E") return ["Produção", "Entrega", "Produção desfeita", "Entrega desfeita"][o - 1];
  if (m.documento === INVENTARIO && o <= 2) return o === 1 ? "Ajuste a mais" : "Ajuste a menos";
  if (o === 3) return m.documento === INVENTARIO ? "Ajuste desfeito" : "Entrada desfeita";
  if (o === 4) return m.encomendaNumero ? "Devolução da fábrica" : "Saída desfeita";
  if (o === 2) return m.encomendaNumero ? "Consumo na fábrica" : "Saída";
  return "Entrada";
}

/** Saldo depois de cada movimento, contando de trás para a frente a partir do saldo de hoje. */
export function comSaldo<T extends { operacao: number; quantidade: number }>(
  movimentos: T[], saldoAtual: number, casas: number,
): (T & { saldo: number })[] {
  const escala = 10 ** casas;
  let saldo = Math.round(saldoAtual * escala);
  const saida: (T & { saldo: number })[] = [];
  for (const m of [...movimentos].reverse()) {
    saida.push({ ...m, saldo: saldo / escala });
    saldo -= sinalDoMovimento(m.operacao) * Math.round(m.quantidade * escala);
  }
  return saida.reverse();
}
