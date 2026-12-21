import assert from "node:assert/strict";
import { test } from "node:test";
import * as c from "./converter.ts";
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
