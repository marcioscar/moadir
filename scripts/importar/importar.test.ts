import assert from "node:assert/strict";
import { test } from "node:test";
import * as c from "./converter.ts";
import { gzipSync } from "node:zlib";
import { ArquivoInvalido, lerGlb } from "./glb.ts";
import { sobrepor } from "./mesclar.ts";
import { lerLinha } from "./zwr.ts";

test("linha simples, com aspas e com $C()", () => {
  assert.deepEqual(lerLinha('^EIN(9901)="123"').chave, ["9901"]);
  const l = lerLinha('^X(1,"a,)=""b""",-1.5)="cm "_$C(13,10)_"fim=(1)"');
  assert.deepEqual(l.chave, ["1", 'a,)="b"', "-1.5"]);
  assert.equal(l.valor, "cm \r\nfim=(1)");
  assert.equal(l.ref, '^X(1,"a,)=""b""",-1.5)');
  assert.deepEqual(lerLinha('^RF="29544"'), {
    global: "RF", chave: [], valor: "29544", ref: "^RF",
  });
  assert.equal(lerLinha('^A("")=$C(200)').valor, "\xc8");
  assert.throws(() => lerLinha("^A(1)"));
  assert.throws(() => lerLinha('^A(1)="aberto'));
});

test("texto aceita latin1 e UTF-8", () => {
  assert.equal(c.texto("Extrus\xe3o "), "Extrusão");
  assert.equal(c.texto(Buffer.from("João", "utf8").toString("latin1")), "João");
  assert.equal(c.texto("a\r\nb"), "a b");
  assert.equal(c.texto("  "), null);
});

test("datas", () => {
  assert.equal(c.data("15012024"), "2024-01-15");
  assert.equal(c.data("150220"), "2020-02-15");
  assert.equal(c.data("010184"), "1984-01-01");
  assert.equal(c.data("02/01/2026"), "2026-01-02");
  for (const ruim of ["31022024", "00000000", "", undefined, "27062202", "123"])
    assert.equal(c.data(ruim), null);
  assert.equal(c.dataHorolog(67820), "2026-09-07");
  assert.equal(c.horologDe("2026-09-07"), 67820);
});

test("inteiros e casas", () => {
  assert.equal(c.inteiro(""), 0);
  assert.equal(c.inteiro("00"), 0);
  assert.equal(c.inteiro("-25"), -25);
  assert.equal(c.inteiro("1,5"), null);
  assert.equal(c.inteiro("KG"), null);
  assert.equal(c.comCasas(850005, 3), 850.005);
  assert.equal(c.comCasas(7, 0), 7);
});

test("unidades: mesmo hash do MUMPS, ida e volta", () => {
  assert.equal(c.hashUnidade("KG"), 15318);
  assert.equal(c.hashUnidade("Kg"), 15059);
  assert.equal(c.unidadeDoHash(15318), "KG");
  for (const u of ["MIL", "PC", "HC", "M2"]) assert.equal(c.unidadeDoHash(c.hashUnidade(u)), u);
});

test("documento do movimento", () => {
  assert.deepEqual(c.documento("162*-162"), { numero: "162", encomenda: 162 });
  assert.deepEqual(c.documento("2504"), { numero: "2504", encomenda: null });
  assert.deepEqual(c.documento("-2607"), { numero: null, encomenda: 2607 });
});

const glb = (corpo: string, cab = "Visual Tech Client v5.0 r101 - Globais - Diretório 2 - 04/09/26 - 16:33") =>
  Buffer.from(`${cab}\r\n*GLB 4.9.26\r\n${corpo}`, "latin1");

test("arquivo .glb: pares, valor que começa com ^, compactado e recusas", () => {
  const usa = new Set(["EIN", "RF"]);
  const corpo = '^EIN(0,"")\r\n^x^1\r\n^XX(1)\r\n9\r\n^RF\r\n29\r\n**FIM**\r\n';
  for (const b of [glb(corpo), gzipSync(glb(corpo))]) {
    const r = lerGlb(b, usa);
    assert.equal(r.dadosDe, "2026-09-04T16:33");
    assert.deepEqual(r.globais.get("EIN")!.map((n) => [n.chave, n.valor]), [[["0", ""], "^x^1"]]);
    assert.deepEqual([...r.globais.keys()], ["EIN", "RF"]);
  }
  for (const ruim of [glb("^RF\r\n29\r\n"), glb("^RF\r\n29\r\n^RF(1)\r\n**FIM**\r\n"), glb("^RF\r\n2\r\nquebrou\r\n^RF(1)\r\n3\r\n**FIM**"),
    glb("^XX\r\n1\r\n**FIM**"), glb(corpo, "outra coisa"), gzipSync(glb(corpo)).subarray(0, 60)])
    assert.throws(() => lerGlb(ruim, usa), ArquivoInvalido);
});

test("sobrepor: muda, acrescenta e nunca apaga", () => {
  const no = (k: string, valor: string) => ({ chave: [k], valor, ref: "" });
  const { novo, contas } = sobrepor(new Map([["EIN", [no("1", "a"), no("2", "b")]]]), new Map([["EIN", [no("2", "B"), no("3", "c")]]]));
  assert.deepEqual(novo.get("EIN")!.map((n) => n.valor), ["a", "B", "c"]);
  assert.deepEqual(contas.find((x) => x.global === "EIN"), { global: "EIN", noArquivo: 2, naBase: 2, novos: 1, mudados: 1 });
});
