import type { No } from "./zwr.ts";
import {
  comCasas, data, dataHorolog, documento, hashUnidade, horologDe, inteiro,
  legado, texto, unidadeDoHash,
} from "./converter.ts";

export const GLOBAIS = [
  "EUN", "EIN", "UGE", "RF", "ULC", "UDM", "ECL", "EFO", "FCL", "EPR", "EUI",
  "EEN", "GSM", "GSMREQ", "EMV", "ECS", "GSF", "EPE", "DCP", "EXT",
] as const;
export type Global = (typeof GLOBAIS)[number];

export type Linha = Record<string, unknown>;
export type Ocorrencia = {
  rejeitado: boolean; tabela: string; motivo: string; chave: string; valor: string | null;
};
export type Conta = {
  lidos: number; aproveitados: number; rejeitados: number; ignorados: Record<string, number>;
};

const TIPO = { "1": "E", "2": "P", "3": "U" } as const;
const DIA = 86_400_000;
const NUM = /^\d+$/;

export function transformar(globais: Map<string, No[]>) {
  const tabelas: Record<string, Linha[]> = {};
  const ocorrencias: Ocorrencia[] = [];
  const contas = {} as Record<Global, Conta>;
  /** Situações esperadas e numerosas: só a contagem. */
  const resumo: Record<string, number> = {};

  const nos = (g: Global) => globais.get(g) ?? [];
  for (const g of GLOBAIS)
    contas[g] = { lidos: nos(g).length, aproveitados: 0, rejeitados: 0, ignorados: {} };
  const usar = (g: Global, n = 1) => void (contas[g].aproveitados += n);
  const ignorar = (g: Global, motivo: string) =>
    void (contas[g].ignorados[motivo] = (contas[g].ignorados[motivo] ?? 0) + 1);
  const por = (tabela: string, linha: Linha) => void (tabelas[tabela] ??= []).push(linha);
  const contar = (motivo: string) => void (resumo[motivo] = (resumo[motivo] ?? 0) + 1);
  const rejeitar = (g: Global, tabela: string, motivo: string, no: No) => {
    contas[g].rejeitados++;
    ocorrencias.push({ rejeitado: true, tabela, motivo, chave: legado(no.ref), valor: legado(no.valor) });
  };
  const ressalva = (tabela: string, motivo: string, no: No, valor?: string) =>
    void ocorrencias.push({
      rejeitado: false, tabela, motivo, chave: legado(no.ref), valor: legado(valor ?? no.valor),
    });
  /** número com aviso quando o conteúdo não é número */
  const num = (tabela: string, campo: string, no: No, s: string | undefined) => {
    const n = inteiro(s);
    if (n === null) ressalva(tabela, `${campo} não é número; gravado 0`, no, s);
    return n ?? 0;
  };
  const dia = (tabela: string, campo: string, no: No, s: string | undefined) => {
    const d = data(s);
    if (d === null) ressalva(tabela, `${campo} inválida; ficou em branco`, no, s ?? "");
    return d;
  };
  /** ^G(id\a,id\b,id): fora do lugar, nenhuma tela antiga encontra o registro */
  const chaveDividida = (k: string[], ...divisores: number[]) => {
    const id = k.at(-1)!;
    return k.length === divisores.length + 1 && NUM.test(id) &&
      divisores.every((d, i) => k[i] === String(Math.floor(Number(id) / d)))
      ? Number(id) : null;
  };

  // ── Unidades ───────────────────────────────────────────────────────────────
  const casasPorHash = new Map<number, number>();
  for (const no of nos("EUN")) {
    const h = Number(no.chave[0]);
    if (h === 0 || !Number.isInteger(h)) { ignorar("EUN", "unidade sem nome"); continue; }
    casasPorHash.set(h, num("unidades", "casas decimais", no, no.valor));
    usar("EUN");
  }
  const unidades = new Map<string, number>();
  for (const [h, casas] of casasPorHash) unidades.set(unidadeDoHash(h), casas);
  const unidade = (tabela: string, no: No, bruta: string | undefined) => {
    const codigo = (texto(bruta) ?? "").toUpperCase() || "?";
    // o original procura pelo texto como foi digitado ("Kg" cai em "K")
    const casas = casasPorHash.get(hashUnidade(bruta ?? ""));
    const oficial = unidades.get(codigo);
    if (oficial === undefined) unidades.set(codigo, casas ?? 0);
    if (casas === undefined)
      ressalva(tabela, "unidade não cadastrada; tratada sem casas decimais", no, bruta);
    else if (oficial !== undefined && oficial !== casas)
      ressalva(tabela, "unidade com casas decimais divergentes", no, bruta);
    return { codigo, casas: casas ?? 0 };
  };

  // ── Parâmetros e fatores ───────────────────────────────────────────────────
  const nomesEin: Record<string, string> = { "": "markup", "1": "faixas_desconto", "2": "casas_fator" };
  for (const no of nos("EIN")) {
    const k = no.chave;
    if (k.length <= 1 && (k[0] ?? "") in nomesEin) {
      por("parametros", { chave: nomesEin[k[0] ?? ""], valor: no.valor });
      usar("EIN");
    } else if (k.length === 1 && /^\d{4}$/.test(k[0])) {
      const fator = inteiro(no.valor);
      if (!fator) { rejeitar("EIN", "fatores_semana", "fator inválido", no); continue; }
      por("fatores_semana", { semana: k[0], fator });
      usar("EIN");
    } else ignorar("EIN", k.length === 2 ? "registro de acesso" : "controle interno");
  }
  for (const [g, chave] of [
    ["UGE", "ultima_encomenda"], ["RF", "proxima_requisicao"],
    ["ULC", "ultimo_cliente"], ["UDM", "movimento_listado_ate"],
  ] as const)
    for (const no of nos(g)) {
      if (no.chave.length) { ignorar(g, "controle interno"); continue; }
      por("parametros", { chave, valor: no.valor });
      usar(g);
    }

  // ── Grupos e fornecedores ──────────────────────────────────────────────────
  const codigosGrupo = new Map<string, string>();
  for (const no of nos("ECL")) {
    const nome = texto(no.valor);
    if (no.chave.length > 3) ignorar("ECL", "índice de produtos por família");
    else if (!nome) ignorar("ECL", "nível sem nome");
    else if (!no.chave.every((c) => NUM.test(c))) rejeitar("ECL", "grupos", "código inválido", no);
    else {
      const [grupo, classe = 0, familia = 0] = no.chave.map(Number);
      // o legado tem a mesma família gravada como 1 e como "01"
      const codigo = `${grupo}/${classe}/${familia}`;
      const ja = codigosGrupo.get(codigo);
      if (ja === nome) { ignorar("ECL", "repetido com zero à esquerda"); continue; }
      if (ja) { rejeitar("ECL", "grupos", "código repetido com outro nome", no); continue; }
      codigosGrupo.set(codigo, nome);
      por("grupos", { grupo, classe, familia, nome });
      usar("ECL");
    }
  }
  const fornecedores = new Set<number>();
  for (const no of nos("EFO")) {
    if (no.chave.length !== 2) continue;
    const id = chaveDividida(no.chave, 10);
    const nome = texto(no.valor.split("^")[0]);
    if (id === null || !nome) { rejeitar("EFO", "fornecedores", "código ou nome inválido", no); continue; }
    fornecedores.add(id);
    por("fornecedores", { id, nome, legado: legado(no.valor) });
    usar("EFO");
  }

  // ── Clientes ───────────────────────────────────────────────────────────────
  const clientes = new Map<number, [No?, No?]>();
  for (const no of nos("FCL")) {
    const k = no.chave;
    const m = /^(\d+)([12])$/.exec(k[2] ?? "");
    const id = m ? Number(m[1]) : NaN;
    if (!no.valor.replaceAll("^", "").replace(/^0$/, "")) ignorar("FCL", "registro vazio");
    else if (k.length !== 3 || !m || k[0] !== String(Math.floor(id / 168)) || k[1] !== String(Math.floor(id / 2)))
      rejeitar("FCL", "clientes", "fora da posição esperada; nenhuma tela o encontra", no);
    else {
      const par = clientes.get(id) ?? [];
      par[m[2] === "1" ? 0 : 1] = no;
      clientes.set(id, par);
    }
  }
  for (const [id, [n1, n2]] of clientes) {
    const a = n1?.valor.split("^") ?? [];
    const b = n2?.valor.split("^") ?? [];
    const nome = texto(a[0]);
    if (!n1 || !nome) {
      for (const n of [n1, n2]) if (n) rejeitar("FCL", "clientes", "cliente sem nome", n);
      clientes.delete(id);
      continue;
    }
    por("clientes", {
      id, nome, endereco: texto(a[1]), bairro: texto(a[2]), cidade: texto(a[3]),
      cep: texto(a[4]), uf: texto(a[5]), cnpj: texto(a[7]), inscricao: texto(b[0]),
      telefone1: texto(b[1]), telefone2: texto(b[2]), nome_guerra: texto(b[3]),
      legado1: legado(n1.valor), legado2: n2 ? legado(n2.valor) : null,
    });
    usar("FCL", n2 ? 2 : 1);
  }

  // ── Produtos ───────────────────────────────────────────────────────────────
  const casasProduto = new Map<string, number>(); // "P708" → 3
  const produtos = new Set<number>();
  for (const no of nos("EPR")) {
    if (no.chave.length === 0) { ignorar("EPR", "controle interno"); continue; }
    if (no.chave.length !== 3) continue;
    const id = chaveDividida(no.chave, 336, 4);
    const p = no.valor.split("^");
    const descricao = texto(p[0]);
    if (id === null || !descricao) {
      rejeitar("EPR", "produtos", "código com letra ou sem descrição", no);
      continue;
    }
    const T = "produtos";
    const un = unidade(T, no, p[1]);
    const q = (i: number, campo: string) => comCasas(num(T, campo, no, p[i]), un.casas);
    const forn = num(T, "fornecedor", no, p[20]);
    if (forn && !fornecedores.has(forn)) ressalva(T, "último fornecedor não existe mais", no, p[20]);
    produtos.add(id);
    casasProduto.set(`P${id}`, un.casas);
    por(T, {
      id, descricao, unidade: un.codigo,
      ponto_minimo: q(2, "ponto mínimo"), ponto_pedido: q(3, "ponto de pedido"), ponto_maximo: q(4, "ponto máximo"),
      grupo: num(T, "grupo", no, p[5]), classe: num(T, "classe", no, p[6]), familia: num(T, "família", no, p[7]),
      embalagem: texto(p[8]), indice_custo: num(T, "custo", no, p[9]), indice_venda: num(T, "venda", no, p[10]),
      faixa_desconto: num(T, "faixa de desconto", no, p[11]), local: texto(p[12]),
      peso: comCasas(num(T, "peso", no, p[13]), 1), origem: texto(p[14]), classif_fiscal: texto(p[15]),
      tributa_ipi: p[16] === "S", saldo_disponivel: q(17, "saldo"), saldo_reservado: q(18, "saldo reservado"),
      ultimo_fornecedor_id: fornecedores.has(forn) ? forn : null, legado: legado(no.valor),
    });
    usar("EPR");
  }
  const imediatos = new Set<string>();
  for (const no of nos("EUI")) {
    const id = chaveDividida(no.chave, 336, 4);
    const p = no.valor.split("^");
    const descricao = texto(p[0]);
    const T = "produtos_imediatos";
    if (id === null || !descricao) { rejeitar("EUI", T, "código inválido ou sem descrição", no); continue; }
    const un = unidade(T, no, p[1]);
    const codigo = no.chave[2];
    imediatos.add(codigo);
    casasProduto.set(`U${codigo}`, un.casas);
    por(T, {
      codigo, descricao, unidade: un.codigo, referencia: texto(p[2]), data_cadastro: dia(T, "data", no, p[3]),
      embalagem: texto(p[8]), custo_centavos: num(T, "custo", no, p[9]), venda_centavos: num(T, "venda", no, p[10]),
      local: texto(p[12]), saldo_disponivel: comCasas(num(T, "saldo", no, p[17]), un.casas),
      saldo_reservado: comCasas(num(T, "saldo reservado", no, p[18]), un.casas), legado: legado(no.valor),
    });
    usar("EUI");
  }

  // Quem fornece o quê está nos dois sentidos: ^EFO(..,forn,prod)=data e ^EPR(..,prod,forn)
  const pares = new Map<string, Linha>();
  const parear = (g: Global, no: No, prod: string, forn: string, ultima: string | null) => {
    if (!prod || !forn) return ignorar(g, "índice sem código");
    if (!NUM.test(prod) || !NUM.test(forn) || !produtos.has(+prod) || !fornecedores.has(+forn))
      return ignorar(g, "vínculo com produto ou fornecedor que não existe mais");
    const c = `${+prod}/${+forn}`;
    const ja = pares.get(c);
    if (!ja) pares.set(c, { produto_id: +prod, fornecedor_id: +forn, ultima_compra: ultima });
    else ja.ultima_compra ??= ultima;
    usar(g);
  };
  for (const no of nos("EFO"))
    if (no.chave.length === 3) parear("EFO", no, no.chave[2], no.chave[1], data(no.valor));
    else if (no.chave.length !== 2) ignorar("EFO", "controle interno");
  for (const no of nos("EPR"))
    if (no.chave.length === 4) parear("EPR", no, no.chave[2], no.chave[3], null);
    else if (no.chave.length === 1 || no.chave.length === 2 || no.chave.length > 4) ignorar("EPR", "controle interno");
  tabelas.produto_fornecedores = [...pares.values()];

  // ── Encomendas ─────────────────────────────────────────────────────────────
  const encomendas = new Map<number, { data: string | null; casas: number }>();
  for (const no of nos("EEN")) {
    const T = "encomendas";
    const id = chaveDividida(no.chave, 336, 4);
    const p = no.valor.split("^");
    const produto = texto(p[0]);
    if (id === null || !produto) { rejeitar("EEN", T, "número inválido ou sem produto", no); continue; }
    const cliente = num(T, "cliente", no, p[2]);
    if (!clientes.has(cliente)) { rejeitar("EEN", T, "cliente não existe", no); continue; }
    const estado = num(T, "estado", no, p[25]);
    if (estado < 0 || estado > 9) { rejeitar("EEN", T, "estado desconhecido", no); continue; }
    if (estado === 9) ressalva(T, "estado 9 não tem nome no sistema antigo", no, p[25]);
    const un = unidade(T, no, p[1]);
    const pedido = dia(T, "data do pedido", no, p[3]);
    encomendas.set(id, { data: pedido, casas: un.casas });
    por(T, {
      id, produto, unidade: un.codigo, cliente_id: cliente, data_pedido: pedido,
      quantidade: comCasas(num(T, "quantidade", no, p[4]), un.casas), aceita_aprox: p[5] !== "N",
      embalagem: texto(p[8]), custo_centavos: num(T, "custo", no, p[9]), venda_centavos: num(T, "venda", no, p[10]),
      orcado_centavos: num(T, "valor orçado", no, p[11]), local: texto(p[12]), peso: comCasas(num(T, "peso", no, p[13]), 1),
      origem: texto(p[14]), classif_fiscal: texto(p[15]), tributa_ipi: p[16] === "S",
      saldo_disponivel: comCasas(num(T, "saldo", no, p[17]), un.casas),
      saldo_reservado: comCasas(num(T, "saldo reservado", no, p[18]), un.casas),
      comissao_pct: num(T, "comissão", no, p[22]), dias_prazo: num(T, "prazo", no, p[23]),
      icms_pct: num(T, "ICMS", no, p[24]), estado, legado: legado(no.valor),
    });
    usar("EEN");
  }
  /**
   * O número da encomenda é reaproveitado depois de excluída. Um lançamento só é da
   * encomenda atual se não for mais de 60 dias anterior ao pedido.
   */
  const encomendaNaData = (numero: number | null, quando: string) => {
    const e = numero === null ? undefined : encomendas.get(numero);
    if (!e) return null;
    return e.data && Date.parse(e.data) - Date.parse(quando) > 60 * DIA ? null : numero;
  };

  // ── Guias ──────────────────────────────────────────────────────────────────
  const requisicoes = new Map<number, No>();
  for (const no of nos("GSMREQ")) {
    const n = chaveDividida(no.chave, 336, 4);
    if (n === null) rejeitar("GSMREQ", "guias", "número inválido", no);
    else requisicoes.set(n, no);
  }
  for (const no of nos("GSM")) {
    const T = "guias";
    const numero = chaveDividida(no.chave, 336, 4);
    if (numero === null) { rejeitar("GSM", T, "número inválido", no); continue; }
    const g = no.valor.split("^");
    const n = (i: number, campo: string) => num(T, campo, no, g[i]);
    const pedido = dia(T, "data do pedido", no, g[1]);
    const enc = encomendas.get(numero);
    const mesma = enc !== undefined && pedido !== null && enc.data === pedido;
    if (!mesma) contar(enc ? "guias de uma encomenda anterior com o mesmo número" : "guias de encomenda já excluída");
    const cli = n(3, "cliente");
    const saf = (g[13] ?? "").split(";");
    const req = requisicoes.get(numero);
    por(T, {
      numero, encomenda_id: mesma ? numero : null, cliente_numero: cli, cliente_id: clientes.has(cli) ? cli : null,
      data_pedido: pedido, data_entrega: dia(T, "data de entrega", no, g[2]), quantidade_bruta: n(4, "quantidade"),
      largura_mm: n(5, "largura"), comprimento_mm: n(6, "comprimento"), espessura: n(7, "espessura"),
      metros: n(8, "metros"), largura_extrusao_mm: n(12, "largura de extrusão"),
      sanfona_tipo: saf[0] || null, sanfona_mm: saf[0] ? num(T, "sanfona", no, saf[1]) : null,
      cintados: n(14, "cintados"), pacotes: n(15, "pacotes"), solda: texto(g[16]), impresso: g[17] === "1",
      vias: n(18, "vias"), refile: texto(g[19]), tratamento: texto(g[20]),
      requisicao: req ? inteiro(req.valor) : null, legado: legado(no.valor),
    });
    if (req) { usar("GSMREQ"); requisicoes.delete(numero); }
    for (const [papel, i] of [["mistura", 9], ["polietileno", 10], ["pigmento", 11]] as const) {
      if (!g[i]) continue;
      const [prod, peso] = g[i].split(";");
      const pn = inteiro(prod);
      if (!pn) { ressalva(T, `${papel} ilegível; item não criado`, no, g[i]); continue; }
      if (!produtos.has(pn)) contar("itens de guia com produto já excluído");
      por("guia_itens", {
        guia_numero: numero, papel, produto_numero: pn, produto_id: produtos.has(pn) ? pn : null,
        peso_gramas: num(T, `peso de ${papel}`, no, peso),
      });
    }
    usar("GSM");
  }
  for (const no of requisicoes.values()) rejeitar("GSMREQ", "guias", "requisição de guia que não existe", no);

  // ── Movimentos de estoque: ^EMV (diário, de 2022 em diante) + ^ECS (cartão) ─
  const casasUsadas = new Map<string, number>();
  for (const no of nos("GSF")) {
    const v = no.valor.split("^");
    const c = casasPorHash.get(hashUnidade(v[4] ?? ""));
    if (v[5] && c !== undefined) casasUsadas.set(v[5], c);
  }
  const casasDoItem = (codigo: string, no: No) => {
    if (codigo[0] === "E") {
      const c = encomendas.get(Number(codigo.slice(1)))?.casas;
      return c ?? 3; // MIL e KG, as únicas usadas em encomendas, têm 3 casas
    }
    const c = casasProduto.get(codigo) ?? casasUsadas.get(codigo);
    if (c === undefined) ressalva("movimentos_estoque", "item excluído, unidade desconhecida; assumidas 3 casas", no, codigo);
    return c ?? 3;
  };
  type Mov = Linha & { id: number };
  const porDiaSeq = new Map<string, { mov: Mov; item: string; bruta: number }[]>();
  let proximo = 1;
  const movimento = (
    g: Global, no: No, d: number, opr: string, seq: number, operacao: number, item: string,
    doc: string, ndoc: string, bruta: number, extra: Linha,
  ) => {
    const tipo = item[0];
    const n = Number(item.slice(1));
    const quando = dataHorolog(d);
    const { numero, encomenda } = documento(ndoc);
    const acabado = tipo === "E" ? encomendaNaData(n, quando) : null;
    const achou = tipo === "P" ? produtos.has(n) : tipo === "U" ? imediatos.has(item.slice(1)) : acabado !== null;
    if (!achou) contar(tipo === "E" ? "movimentos de encomenda antiga ou excluída" : "movimentos de produto já excluído");
    const mov: Mov = {
      id: proximo++, data: quando, operacao, documento: doc, documento_numero: numero, item_tipo: tipo, item_numero: n,
      produto_id: tipo === "P" && achou ? n : null, imediato_codigo: tipo === "U" && achou ? item.slice(1) : null, acabado_id: acabado,
      quantidade: comCasas(bruta, casasDoItem(item, no)), encomenda_numero: encomenda,
      encomenda_id: encomendaNaData(encomenda, quando), do_reservado: false, valor_centavos: null, custo_centavos: null,
      ipi_centavos: null, fornecedor_id: null, legado_dia: d, legado_operacao: opr, legado_seq: seq, ...extra,
    };
    por("movimentos_estoque", mov);
    usar(g);
    const c = `${d}/${seq}`;
    const lista = porDiaSeq.get(c);
    if (lista) lista.push({ mov, item, bruta });
    else porDiaSeq.set(c, [{ mov, item, bruta }]);
  };
  const ITEM = /^[PUE]\d{1,6}$/;
  const T = "movimentos_estoque";
  for (const no of nos("EMV")) {
    if (no.chave.length === 1) { ignorar("EMV", "contador do dia"); continue; }
    const [d, opr, s] = no.chave;
    const v = no.valor.split("^");
    const op = Number(opr?.[0]);
    const bruta = inteiro(v[3]);
    if (no.chave.length !== 3 || ![d, opr, s].every((x) => NUM.test(x)) || op < 1 || op > 6 || !ITEM.test(v[2] ?? "") || bruta === null) {
      rejeitar("EMV", T, "movimento ilegível", no);
      continue;
    }
    const forn = num(T, "fornecedor", no, v[6]);
    if (forn && !fornecedores.has(forn)) contar("movimentos com fornecedor já excluído");
    movimento("EMV", no, +d, opr, +s, op, v[2], v[0], v[1], bruta, {
      do_reservado: v[4] === "2", valor_centavos: num(T, "valor", no, v[5]),
      custo_centavos: v[8] === undefined ? null : num(T, "custo", no, v[8]),
      fornecedor_id: fornecedores.has(forn) ? forn : null,
    });
  }
  for (const no of nos("ECS")) {
    const [cod, d, s] = no.chave;
    const tipo = TIPO[cod?.[0] as keyof typeof TIPO];
    const v = no.valor.split("^");
    const bruta = inteiro(no.chave.length === 1 ? v[0] : v[2]);
    const item = `${tipo}${cod?.slice(1)}`;
    if (!tipo || !ITEM.test(item) || bruta === null) { rejeitar("ECS", T, "cartão de estoque ilegível", no); continue; }
    if (no.chave.length === 1) {
      por("estoque_saldos_iniciais", { item_tipo: tipo, item_numero: +cod.slice(1), quantidade: comCasas(bruta, casasDoItem(item, no)) });
      usar("ECS");
      continue;
    }
    const op = Number(v[3]);
    if (no.chave.length !== 3 || !NUM.test(d) || !NUM.test(s) || !(op >= 1 && op <= 6)) {
      rejeitar("ECS", T, "cartão de estoque ilegível", no);
      continue;
    }
    const ipi = num(T, "IPI", no, v[5]);
    const gemeo = porDiaSeq.get(`${+d}/${+s}`)?.find((m) => m.item === item && m.bruta === bruta && m.mov.operacao === op);
    if (gemeo) {
      gemeo.mov.ipi_centavos = ipi;
      usar("ECS");
      contar("lançamentos do cartão que já estavam no diário (unidos)");
    } else {
      if (porDiaSeq.has(`${+d}/${+s}`)) ressalva(T, "cartão não confere com o diário do mesmo dia e número", no);
      movimento("ECS", no, +d, "ECS", +s, op, item, v[0], v[1], bruta, {
        valor_centavos: num(T, "valor", no, v[4]), ipi_centavos: ipi,
      });
      contar("lançamentos que só existem no cartão de estoque");
    }
  }

  // ── Consumos ───────────────────────────────────────────────────────────────
  const consumosSemMov: Record<string, number> = {};
  for (const no of nos("GSF")) {
    const TC = "consumos";
    const numero = chaveDividida(no.chave.slice(0, 2), 9);
    const seq = no.chave[2];
    const v = no.valor.split("^");
    const quando = data(v[0]);
    const op = Number(v[1]);
    const bruta = inteiro(v[3]);
    if (no.chave.length !== 3 || numero === null || !NUM.test(seq) || !quando || !(op >= 1 && op <= 6) || bruta === null || !ITEM.test(v[5] ?? "")) {
      rejeitar("GSF", TC, "consumo ilegível", no);
      continue;
    }
    const un = unidade(TC, no, v[4]);
    const n = +v[5].slice(1);
    const enc = encomendaNaData(numero, quando);
    if (enc === null) contar(encomendas.has(numero) ? "consumos de uma encomenda anterior com o mesmo número" : "consumos de encomenda já excluída");
    const produto = v[5][0] === "P" && produtos.has(n) ? n : null;
    if (v[5][0] === "P" && produto === null) contar("consumos de produto já excluído");
    const mov = porDiaSeq.get(`${horologDe(quando)}/${Number(v[6])}`)?.find((m) => m.item === v[5] && m.bruta === bruta);
    if (!mov) consumosSemMov[quando.slice(0, 7)] = (consumosSemMov[quando.slice(0, 7)] ?? 0) + 1;
    por(TC, {
      encomenda_numero: numero, encomenda_id: enc, sequencia: +seq, data: quando, operacao: op, requisicao: texto(v[2]),
      item_tipo: v[5][0], item_numero: n, produto_id: produto, unidade: un.codigo,
      quantidade: comCasas(bruta, un.casas), movimento_id: mov?.mov.id ?? null,
    });
    usar("GSF");
  }

  // ── Compras ────────────────────────────────────────────────────────────────
  const pedidos = new Set<number>();
  for (const no of nos("EPE")) {
    if (no.chave.length !== 2) continue;
    const numero = chaveDividida(no.chave, 16);
    if (numero === null) { rejeitar("EPE", "pedidos_compra", "número inválido", no); continue; }
    const v = no.valor.split("^");
    pedidos.add(numero);
    por("pedidos_compra", {
      numero, data_pedido: dia("pedidos_compra", "data do pedido", no, v[0]),
      data_entrega: dia("pedidos_compra", "data de entrega", no, v[1]),
    });
    usar("EPE");
  }
  for (const no of nos("EPE")) {
    if (no.chave.length === 2) continue;
    const [, ped, prod] = no.chave;
    const v = no.valor.split("^");
    if (no.chave.length !== 3 || !NUM.test(prod) || !pedidos.has(+ped)) {
      rejeitar("EPE", "pedido_compra_itens", "item sem pedido ou produto", no);
      continue;
    }
    const n = +prod;
    if (!produtos.has(n)) ressalva("pedido_compra_itens", "produto já excluído do cadastro", no);
    const casas = casasProduto.get(`P${n}`) ?? casasUsadas.get(`P${n}`) ?? 3;
    const forn = num("pedido_compra_itens", "fornecedor", no, v[0]);
    por("pedido_compra_itens", {
      pedido_numero: +ped, produto_numero: n, produto_id: produtos.has(n) ? n : null,
      fornecedor_id: fornecedores.has(forn) ? forn : null,
      quantidade: comCasas(num("pedido_compra_itens", "quantidade", no, v[1]), casas),
    });
    usar("EPE");
  }

  // ── Prejuízo ───────────────────────────────────────────────────────────────
  const semanas = new Set<string>();
  // a semana não guarda o ano: vale o do prejuízo mais novo dela
  const anoDaSemana = new Map<string, number>();
  let ultimoAno = 0;
  for (const no of nos("DCP")) {
    const quando = no.chave.length === 2 && NUM.test(no.chave[0]) ? data(no.valor.split("^")[0]) : null;
    if (!quando) continue;
    const ano = Number(quando.slice(0, 4));
    ultimoAno = Math.max(ultimoAno, ano);
    anoDaSemana.set(no.chave[0], Math.max(anoDaSemana.get(no.chave[0]) ?? 0, ano));
  }
  for (const no of nos("DCP")) {
    if (no.chave.length !== 1) continue;
    const v = no.valor.split("^");
    if (!NUM.test(no.chave[0])) { rejeitar("DCP", "prejuizos_semana", "semana inválida", no); continue; }
    semanas.add(no.chave[0]);
    por("prejuizos_semana", {
      ano: anoDaSemana.get(no.chave[0]) ?? ultimoAno, semana: +no.chave[0], guias: num("prejuizos_semana", "guias", no, v[0]),
      total_centavos: num("prejuizos_semana", "total", no, v[1]),
    });
    usar("DCP");
  }
  for (const no of nos("DCP")) {
    if (no.chave.length === 1) continue;
    const [sem, reg] = no.chave;
    const v = no.valor.split("^");
    const quando = data(v[0]);
    const enc = inteiro(v[1]), cli = inteiro(v[2]), valor = inteiro(v[4]);
    if (no.chave.length !== 2 || !NUM.test(reg) || !quando || !enc || cli === null || valor === null) {
      rejeitar("DCP", "prejuizos_historico", "registro ilegível", no);
      continue;
    }
    if (!semanas.has(sem)) { rejeitar("DCP", "prejuizos_historico", "semana sem total", no); continue; }
    por("prejuizos_historico", {
      ano: Number(quando.slice(0, 4)), semana: +sem, registro: +reg, data: quando, encomenda_numero: enc, cliente_numero: cli,
      cliente_id: clientes.has(cli) ? cli : null, descricao: texto(v[3]), valor_centavos: valor,
    });
    usar("DCP");
  }

  // ── Extrusoras ─────────────────────────────────────────────────────────────
  const decimal = (s: string | undefined) => (s && /^\d*\.?\d+$/.test(s) ? Number(s) : null);
  const extrusoras = new Set<string>();
  for (const no of nos("EXT")) {
    if (no.chave.length !== 1) continue;
    const v = no.valor.split("^");
    if (!NUM.test(no.chave[0])) { rejeitar("EXT", "extrusoras", "código inválido", no); continue; }
    extrusoras.add(no.chave[0]);
    por("extrusoras", {
      id: +no.chave[0], largura_min: decimal(v[0]), largura_max: decimal(v[1]), kg_por_hora: decimal(v[2]),
      refile_lateral: v[3] === "1", refile_central: v[4] === "1", corona: v[5] === "1",
    });
    usar("EXT");
  }
  for (const no of nos("EXT")) {
    if (no.chave.length === 1) continue;
    const [maq, ramo, item] = no.chave;
    if (!extrusoras.has(maq) || no.chave.length !== 3) { rejeitar("EXT", "extrusoras", "registro sem extrusora", no); continue; }
    if (ramo === "RESINA" && item) {
      por("extrusora_resinas", { extrusora_id: +maq, resina: item });
      usar("EXT");
      continue;
    }
    const v = no.valor.split("^");
    const kg = decimal(v[1]);
    if (ramo !== "GUIAS" || !NUM.test(item) || Number(item) > 2_000_000_000 || kg === null) {
      rejeitar("EXT", "extrusora_cargas", "guia digitada errada", no);
      continue;
    }
    por("extrusora_cargas", {
      extrusora_id: +maq, guia_numero: +item, data: dia("extrusora_cargas", "data", no, v[0]),
      quantidade_kg: kg, horas: decimal(v[2]) ?? 0, terminada: v[3] === "Terminado",
    });
    usar("EXT");
  }

  tabelas.unidades = [...unidades].map(([codigo, casas]) => ({ codigo, casas }));

  // Nada pode sumir: todo registro lido foi aproveitado, rejeitado ou ignorado com motivo.
  for (const g of GLOBAIS) {
    const c = contas[g];
    const soma = c.aproveitados + c.rejeitados + Object.values(c.ignorados).reduce((a, b) => a + b, 0);
    if (soma !== c.lidos) throw new Error(`^${g}: ${c.lidos} registros lidos, mas só ${soma} têm destino.`);
  }
  return { tabelas, ocorrencias, contas, resumo, consumosSemMov };
}
