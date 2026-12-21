import { dec, paraBruto, type Decimal } from "./decimal.ts";

/** Número no começo do texto, como o MUMPS lê: "30cm" → 30, "abc" → 0. */
const numeroInicial = (s: string) => dec(/^-?(\d+\.?\d*|\.\d+)/.exec(s)?.[0] ?? 0);

/** "SBNI2 30X40,5X0,010" → medidas em mm e espessura em milésimos. */
export function medidasDoProduto(produto: string) {
  const partes = (produto.split(" ")[1] ?? "").replaceAll("x", "X").split("X");
  const milimetros = (s = ""): Decimal => {
    const [inteiro, fracao = "0"] = s.split(",");
    return numeroInicial(`${numeroInicial(inteiro)}${fracao}`);
  };
  return {
    largura: milimetros(partes[0]),
    comprimento: milimetros(partes[1]),
    // em milésimos: 0,010 → 10 e 0,06 → 60 (o legado lia 0,06 como 6)
    espessura: dec(`0.${/^\d*/.exec((partes[2] ?? "").split(",")[1] ?? "")![0]}`).vezes(1000),
    cores: produto[4] === "I" ? numeroInicial(produto[5] ?? "").numero() : 0,
    solda: produto.startsWith("SL") ? ("SL" as const) : ("SF" as const),
  };
}

export type PesosGuia =
  | { modo: "pct"; polietilenoPct: number; pigmentoPct: number }
  | { modo: "manual"; polietilenoKg: number; misturaKg: number; pigmentoKg: number };

/** Extrusão de uma encomenda: metros, largura e gramas de cada material. */
export function calcularGuia(p: {
  produto: string;
  quantidadeBruta: number;
  larguraDupla: boolean;
  temPigmento: boolean;
  pesos: PesosGuia;
}) {
  const { largura, comprimento, espessura, cores, solda } = medidasDoProduto(p.produto);
  // impressão perde 2% de material por cor, mais 2% fixos
  const comPerda = (v: Decimal) =>
    cores ? v.vezes(102 + 2 * cores).dividirInteiro(100) : v;

  const pesoTotal = comPerda(
    dec(p.quantidadeBruta)
      .vezes(largura)
      .vezes(comprimento)
      .vezes(espessura)
      .dividirInteiro(10_000_000)
      .vezes(94),
  );

  // solda de fundo extruda na largura do saco; solda lateral, no comprimento
  let larguraExtrusao = solda === "SF" ? largura : comprimento;
  let metros = dec(p.quantidadeBruta)
    .vezes(solda === "SF" ? comprimento : largura)
    .dividirInteiro(1000);
  const dupla = solda === "SL" && p.larguraDupla;
  if (dupla) {
    metros = metros.dividirInteiro(2);
    larguraExtrusao = larguraExtrusao.vezes(2);
  }
  metros = comPerda(metros);

  const porPct = (pct: Decimal) => pesoTotal.vezes(pct).dividirInteiro(100).numero();
  let gramas: { polietileno: number; mistura: number; pigmento: number };
  if (p.pesos.modo === "manual") {
    gramas = {
      polietileno: paraBruto(p.pesos.polietilenoKg, 3),
      mistura: paraBruto(p.pesos.misturaKg, 3),
      pigmento: p.temPigmento ? paraBruto(p.pesos.pigmentoKg, 3) : 0,
    };
  } else {
    const poli = dec(p.pesos.polietilenoPct);
    const pig = dec(p.pesos.pigmentoPct);
    gramas = {
      polietileno: porPct(poli),
      mistura: porPct(dec(100).mais(poli.vezes(-1)).mais(pig.vezes(-1))),
      pigmento: p.temPigmento ? porPct(pig) : 0,
    };
  }
  return {
    larguraMm: largura.numero(),
    comprimentoMm: comprimento.numero(),
    espessura: espessura.numero(),
    solda,
    impresso: cores > 0,
    metros: metros.numero(),
    larguraExtrusaoMm: larguraExtrusao.numero(),
    larguraDupla: dupla,
    gramasPorMetro: larguraExtrusao.vezes(espessura).dividirInteiro(94).numero(),
    gramas,
  };
}
