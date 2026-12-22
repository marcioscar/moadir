// Números inventados, com contas feitas à mão. A conferência com o MUMPS é scripts/conferir.
import assert from "node:assert/strict";
import { test } from "node:test";
import { dec, paraBruto } from "./decimal.ts";
import { calcularConsumo, valorDoConsumo } from "./estoque.ts";
import { calcularGuia, medidasDoProduto } from "./guia.ts";
import { normalizarDimensoes } from "../lib/produto.ts";
import { cotarBobina, cotarCobertura, validarBobina } from "./bobina.ts";
import { calcularItemOrcamento } from "./orcamento.ts";
import { calcularPlanilha } from "./planilha.ts";
import { indiceDoPreco, precoDoIndice } from "./precos.ts";
import { semanaDaData, semanaDoFechamento } from "./semana.ts";

test("decimal não perde centavo e corta em direção ao zero", () => {
  assert.equal(paraBruto(1.005, 2), 101);
  assert.equal(paraBruto("-1.005", 2), -101);
  assert.equal(paraBruto(1e-7, 3), 0);
  assert.equal(dec(-7).dividirInteiro(2).numero(), -3);
  assert.equal(dec(0.1).mais(0.2).toString(), "0.3");
  assert.equal(dec("-0.05").toString(), "-0.05");
  assert.throws(() => dec("1,5"));
  assert.throws(() => dec(1).dividirInteiro(0));
});

test("semana vira no 7º dia do ano", () => {
  assert.equal(semanaDaData("2026-01-06").chave, "2601");
  assert.equal(semanaDaData("2026-01-07").chave, "2602");
  assert.equal(semanaDaData("2024-12-31").rotulo, "24/53");
  assert.throws(() => semanaDaData("31/12/2024"));
});

test("preço da semana e volta para o índice", () => {
  assert.equal(precoDoIndice(1000, 15000), 1500);
  assert.equal(precoDoIndice(333, 15000), 499);
  assert.equal(indiceDoPreco(15, 15000), 1000);
});

test("valor do consumo corta duas vezes, na ordem", () => {
  const c = { quantidadeBruta: 1999, casas: 3, indiceCusto: 333, fator: 15001 };
  // 333 x 15001 \ 1000 = 4995; 4995 x 1999 \ 10000 = 998
  assert.equal(valorDoConsumo({ ...c, operacao: 2 }), 998);
  assert.equal(valorDoConsumo({ ...c, operacao: 4 }), -998);
});

test("consumo respeita saldo e encomenda fechada", () => {
  const p = {
    estadoEncomenda: 2, operacao: 2, quantidade: 1.5, unidade: "KG", casas: 3,
    saldoBruto: 1500, indiceCusto: 1000, fator: 10000,
  };
  assert.deepEqual(calcularConsumo(p), { ok: true, quantidadeBruta: 1500, saldoBruto: 0, valorCentavos: 1500 });
  assert.equal(calcularConsumo({ ...p, quantidade: 1.501 }).ok, false);
  assert.equal(calcularConsumo({ ...p, estadoEncomenda: 6 }).ok, false);
  const volta = calcularConsumo({ ...p, operacao: 4 });
  assert.ok(volta.ok && volta.saldoBruto === 3000 && volta.valorCentavos === -1500);
});

const planilha = {
  casas: 3, fator: 10000, quantidadeBruta: 10000, produzidaBruta: 9000, aceitaAprox: true,
  vendaCentavos: 10000, pesoDecimos: 50000, comissaoPct: 3, diasPrazo: 28, icmsPct: 12,
  consumos: [
    { operacao: 2, unidade: "KG", casas: 3, quantidadeBruta: 50000, indiceCusto: 1000 },
    { operacao: 4, unidade: "KG", casas: 3, quantidadeBruta: 2000, indiceCusto: 100 },
  ],
};

test("planilha de custo", () => {
  const { qtdBase, consumos, resumo: r } = calcularPlanilha(planilha);
  assert.equal(qtdBase, 9000);
  assert.deepEqual(consumos, [50000, -200]);
  assert.equal(r.vendasTotal, 90000);
  assert.deepEqual(
    [r.direto, r.indireto, r.custoVendas, r.cFinanceiro, r.icms, r.irPisCofins],
    [49800, 9900, 2700, 2142, 10800, 5346],
  );
  assert.equal(r.total, 80688);
  assert.equal(r.resultado, 9312);
  assert.equal(r.kgDif, 48000 - 450000);
});

test("planilha: quem não aceita aproximado paga o pedido; sem produção não divide por zero", () => {
  assert.equal(calcularPlanilha({ ...planilha, aceitaAprox: false }).qtdBase, 10000);
  const vazia = calcularPlanilha({ ...planilha, produzidaBruta: 0 });
  assert.equal(vazia.resumo.vendasTotal, 0);
  assert.equal(vazia.resumo.posCalc, 0);
  assert.equal(vazia.resumo.paraLucro, 0);
});

test("medidas saem do nome do produto", () => {
  const m = medidasDoProduto("SLBNI2 30x40,5X0,010 20l");
  assert.deepEqual(
    [m.largura.numero(), m.comprimento.numero(), m.espessura.numero(), m.cores, m.solda],
    [300, 405, 10, 2, "SL"],
  );
});

test("espessura com duas casas vale o mesmo que com três", () => {
  const milesimos = (p: string) => medidasDoProduto(p).espessura.numero();
  assert.equal(milesimos("SFBN 60X80X0,06 texto"), 60);
  assert.equal(milesimos("SFBN 60X80X0,060"), 60);
  assert.equal(milesimos("SFBN 60X80X0,0125"), 12.5);
  assert.equal(milesimos("SFBN 60X80"), 0);
  assert.equal(normalizarDimensoes("60 x 80 x 0,06 TEXTO"), "60X80X0,060 TEXTO");
  assert.equal(normalizarDimensoes("60x80,5x0,008"), "60X80,5X0,008");
  assert.equal(normalizarDimensoes("74X0,08"), "74X0,08");
});

test("guia: metros e pesos", () => {
  const p = {
    produto: "SFBN 30X40X0,010", quantidadeBruta: 10000, larguraDupla: false, temPigmento: true,
    pesos: { modo: "pct" as const, polietilenoPct: 60, pigmentoPct: 2.5 },
  };
  const g = calcularGuia(p);
  // 10000 x 300 x 400 x 10 \ 10^7 x 94 = 112800 g
  assert.deepEqual(g.gramas, { polietileno: 67680, mistura: 42300, pigmento: 2820 });
  assert.equal(g.metros, 4000);
  assert.equal(g.larguraExtrusaoMm, 300);
  const dupla = calcularGuia({ ...p, produto: "SLBN 30X40X0,010", larguraDupla: true });
  assert.deepEqual([dupla.metros, dupla.larguraExtrusaoMm, dupla.larguraDupla], [1500, 800, true]);
});

test("orçamento", () => {
  const indice = (id: number) => ({ 300: 1000, 7: 500, 8: 2000 })[id] ?? 0;
  const item = { codigo: "SBPI2", quantidadeKg: 0, larguraCm: 50, pigmentoId: 7, tintaId: 8 };
  // (1000 + 500 + 0,5 m x 2000 x 1,5) x 1,2 = 3600
  assert.deepEqual(calcularItemOrcamento(item, indice, 12000), {
    quantidadeKg: 120, precoKgCentavos: 3600, valorCentavos: 432000,
  });
  assert.equal(calcularItemOrcamento({ ...item, codigo: "XZ" }, indice, 12000), null);
});

test("entrega: IPI, valor e estágios", async () => {
  const e = await import("./entrega.ts");
  // casos reais do histórico: letra A = 15%, D = 12%, com corte de centavo
  assert.equal(e.ipiCentavos(1362797, "A", true), 204419);
  assert.equal(e.ipiCentavos(10300500, "D", true), 1236060);
  assert.equal(e.ipiCentavos(1362797, "A", false), 0);
  assert.equal(e.ipiCentavos(1000, null, true), 0);
  assert.equal(e.valorDaQuantidade(236680, 5600, 3), 1325408);
  assert.equal(e.valorDaQuantidade(57502, 23700, 3), 1362797);
  assert.deepEqual([e.estadoAposProducao(3, true), e.estadoAposProducao(3, false), e.estadoAposProducao(7, true)], [6, 3, 7]);
  assert.deepEqual([e.estadoAposEntrega(0, false), e.estadoAposEntrega(0, true), e.estadoAposEntrega(5, false)], [8, 7, 7]);
  assert.equal(e.estadoAposEstorno({ estado: 8, saldoBruto: 5, entregueBruto: 0 }), 6);
  assert.equal(e.estadoAposEstorno({ estado: 8, saldoBruto: 5, entregueBruto: 3 }), 7);
  assert.equal(e.estadoAposEstorno({ estado: 6, saldoBruto: 0, entregueBruto: 0 }), 5);
  assert.equal(e.estadoAposEstorno({ estado: 3, saldoBruto: 0, entregueBruto: 0 }), 3);
});

test("planilha: custo guardado vale mais que o do cadastro", () => {
  const consumo = { unidade: "KG", casas: 3, quantidadeBruta: 1000, indiceCusto: 999 };
  const r = calcularPlanilha({
    ...planilha,
    consumos: [
      { ...consumo, operacao: 2, custoCentavos: 500 },
      { ...consumo, operacao: 4, custoCentavos: 120 },
      { ...consumo, operacao: 2, custoCentavos: 0 },
    ],
  });
  assert.deepEqual(r.consumos, [500, -120, 0]);
  assert.equal(r.resumo.direto, 380);
});

test("horas: leitura do QR alterna início e fim", async () => {
  const { decidirLeitura, horasEntre } = await import("./horas.ts");
  const em = (min: number) => new Date(Date.UTC(2026, 11, 21, 8, min));
  assert.equal(decidirLeitura(undefined, em(0)), "inicio");
  assert.equal(decidirLeitura({ inicio: em(0), fim: null }, new Date(em(0).getTime() + 59_000)), "repetida");
  assert.equal(decidirLeitura({ inicio: em(0), fim: null }, em(90)), "fim");
  assert.equal(decidirLeitura({ inicio: em(0), fim: em(90) }, em(90)), "repetida");
  assert.equal(decidirLeitura({ inicio: em(0), fim: em(90) }, em(95)), "inicio");
  assert.equal(decidirLeitura({ inicio: em(0), fim: null }, em(24 * 60 + 5)), "conferir");
  assert.deepEqual([horasEntre(em(0), em(90)), horasEntre(em(0), em(20)), horasEntre(em(0), em(0))], [1.5, 0.33, 0.01]);
});

test("documento: CPF, CNPJ e o CNPJ com letras", async () => {
  const { documentoValido, formatarDocumento, limparDocumento } = await import("./documento.ts");
  // exemplos públicos da Receita e da documentação do CPF
  for (const ok of ["11.222.333/0001-81", "12.ABC.345/01DE-35", "111.444.777-35"])
    assert.equal(documentoValido(limparDocumento(ok)), true, ok);
  for (const ruim of ["11.222.333/0001-82", "12.ABC.345/01DE-36", "111.444.777-36", "00000000000", "123", ""])
    assert.equal(documentoValido(limparDocumento(ruim)), false, ruim);
  assert.equal(formatarDocumento("12ABC34501DE35"), "12.ABC.345/01DE-35");
});

test("extrusora: a menos carregada entre as que servem", async () => {
  const { horasDaCarga, resinaDoProduto, sugerirExtrusora } = await import("./extrusora.ts");
  const m = (id: number, larguraMin: number | null, larguraMax: number, resinas: string[], carga: number, corona = true) => ({
    id, larguraMin, larguraMax, kgPorHora: 30, refileLateral: true, refileCentral: false, corona, resinas, carga,
  });
  const maquinas = [m(1, 33, 66, ["PP"], 0), m(10, null, 125, ["PEBD"], 40), m(12, 60, 100, ["PEBD"], 8, false), m(14, 33, 65, ["PEBD"], 20)];
  const s = { larguraCm: 62, resina: "PEBD", refile: "", tratamento: "" };
  assert.equal(sugerirExtrusora(maquinas, s), 12);
  assert.equal(sugerirExtrusora(maquinas, { ...s, tratamento: "F" }), 14);
  assert.equal(sugerirExtrusora(maquinas, { ...s, larguraCm: 20 }), 10);
  assert.equal(sugerirExtrusora(maquinas, { ...s, refile: "C" }), null);
  assert.equal(sugerirExtrusora(maquinas, { ...s, resina: "PEAD" }), null);
  assert.deepEqual([resinaDoProduto("SLBNI4+4 22X36"), resinaDoProduto("BTAN 1X1"), resinaDoProduto("OUTRO")], ["PEBD", "PEAD", null]);
  assert.equal(horasDaCarga(395, 25), 15.8);
});

test("cartão de estoque: saldo volta do atual até o início", async () => {
  const { comSaldo } = await import("./movimento.ts");
  const movs = [[1, 100.5], [2, 20.1], [4, 0.1], [6, 5], [5, 7], [3, 10]].map(([operacao, quantidade]) => ({ operacao, quantidade }));
  assert.deepEqual(comSaldo(movs, 65.5, 3).map((m) => m.saldo), [100.5, 80.4, 80.5, 75.5, 75.5, 65.5]);
});

test("semana do fechamento, conferida com os prejuízos do sistema antigo", () => {
  for (const [data, semana] of [["2026-01-02", 1], ["2026-01-07", 1], ["2026-01-08", 2], ["2026-08-28", 35], ["2026-09-04", 36], ["2026-12-31", 53]] as const)
    assert.deepEqual(semanaDoFechamento(data), { ano: 2026, semana });
});

test("bobina e cobertura: contas do OR5/OR6 feitas à mão", () => {
  const base = { pigmentado: false, frente: 0, verso: 0, chapado: false };
  // custo = 19401 * (593*180) \ 10000 \ 10 = 20708
  const lisa = cotarBobina({ ...base, quantidadeKg: 500, larguraMm: 600, espessura: 10 }, 593, 19401);
  // tamanho 6000 → +8%; 500 kg = 6 vezes o mínimo de 80 → 18%; 108000*0,82 = 88560 → 88560*20708*112\1e8
  assert.deepEqual(lisa, { codigo: "BT", quantidadeKg: 500, minimoKg: 80, abaixoDoMinimo: false, descontoPct: 18, precoKgCentavos: 2053, totalCentavos: 1_026_500 });
  const imp = cotarBobina({ quantidadeKg: 100, larguraMm: 400, espessura: 5, pigmentado: true, frente: 2, verso: 1, chapado: true }, 593, 19401);
  // tamanho 2000 → +25%; pigmento 125*1,08 = 135; chapado 2 cores 1760*4 = 7040, verso 920*4 = 3680; abaixo de 125 kg cobra 125
  assert.deepEqual(imp, { codigo: "BPIC2+1", quantidadeKg: 125, minimoKg: 125, abaixoDoMinimo: true, descontoPct: 0, precoKgCentavos: 3379, totalCentavos: 422_375 });
  assert.match(validarBobina({ ...base, quantidadeKg: 10, larguraMm: 600, espessura: 10, verso: 1 })!, /verso/);
  assert.match(validarBobina({ ...base, quantidadeKg: 10, larguraMm: 39, espessura: 10 })!, /largura/);
  // 1000 m² com folha de 4 m = 250 m; 400*250*10\10 = 100 kg; bobina de 2 m: +2%, sem desconto (1 vez e sobra)
  const cob = cotarCobertura({ larguraCm: 400, espessura: 10, areaM2: 1000 }, 593, 19401);
  assert.equal(cob.metros, 250);
  assert.equal(cob.pesoKg, 100);
  assert.equal(cob.precoKgCentavos, 2365);
  assert.equal(cob.totalCentavos, 236_500);
});
