import { describe, it, expect } from "vitest";
import * as C from "./caixa";

const contas: C.Conta[] = [
  { id: "cart", nome: "Carteira", saldo_inicial: 5000, saldo_desde: "2026-12-09" },
  { id: "banco", nome: "Banco", saldo_inicial: 50000, saldo_desde: "2026-12-09" },
];
const mv = (x: Partial<C.Mov>): C.Mov => ({ id: Math.random().toString(), tipo: "gasto", conta_id: "banco", valor: 0, data: "2026-12-10", mes: "2026-12", ...x });

describe("saldo das contas", () => {
  it("ignora movimentos antes do saldo inicial", () => {
    expect(C.saldoTotal(contas, [mv({ valor: 999, data: "2026-12-08" })])).toBe(55000);
  });
  it("gasto sai, renda entra, transferência só muda de conta, ajuste corrige", () => {
    const movs = [
      mv({ valor: 3000 }),
      mv({ tipo: "renda", valor: 200000 }),
      mv({ tipo: "transferencia", conta_id: "banco", conta_destino_id: "cart", valor: 10000 }),
      mv({ tipo: "ajuste", conta_id: "cart", valor: -500 }),
    ];
    expect(C.saldoConta(contas[0], movs)).toBe(5000 + 10000 - 500);
    expect(C.saldoConta(contas[1], movs)).toBe(50000 - 3000 + 200000 - 10000);
  });
});

describe("compromissos", () => {
  const p: C.Parcela = { id: "p1", compromisso_id: "c1", numero: 1, mes: "2026-12", valor: 25000 };
  it("pagamento parcial deixa o restante em aberto", () => {
    const movs = [mv({ tipo: "pagamento", parcela_id: "p1", valor: 10000 })];
    expect(C.restanteParcela(p, movs)).toBe(15000);
  });
  it("dividir fecha o total", () => {
    const d = C.dividir(10000, 3);
    expect(d.reduce((a, b) => a + b, 0)).toBe(10000);
    expect(d).toEqual([3333, 3333, 3334]);
  });
  it("atrasada conta no mês atual; antecipada some do mês dela", () => {
    const ps: C.Parcela[] = [
      { id: "a", compromisso_id: "c", numero: 1, mes: "2026-11", valor: 100 },
      { id: "b", compromisso_id: "c", numero: 2, mes: "2027-03", valor: 200 },
    ];
    const movs = [mv({ tipo: "pagamento", parcela_id: "b", valor: 200 })];
    expect(C.aPagarNoMes(ps, movs, "2026-12", "2026-12")).toBe(100);
    expect(C.aPagarNoMes(ps, movs, "2027-03", "2026-12")).toBe(0);
  });
});

describe("orçamento por competência", () => {
  it("parcela de compra conta no grupo no mês dela", () => {
    const comps: C.Compromisso[] = [{ id: "c", tipo: "parcelado", credor: "Loja", grupo_id: "laz", total: 30000 }];
    const ps: C.Parcela[] = [1, 2, 3].map(n => ({ id: "p" + n, compromisso_id: "c", numero: n, mes: ["2026-12", "2027-01", "2027-02"][n - 1], valor: 10000 }));
    const g = C.gastoGrupos("2027-01", [mv({ grupo_id: "laz", valor: 500, mes: "2027-01", data: "2027-01-05" })], comps, ps);
    expect(g.laz).toBe(10500);
  });
});

describe("fluxo de caixa", () => {
  const grupos: C.GrupoTeto[] = [{ id: "laz", teto: 50000, fixo: false, poupanca: false }];
  const base = { contas, comps: [] as C.Compromisso[], ps: [] as C.Parcela[], grupos, rendaGarantida: 400000, mesAtual: "2026-12" };
  it("não desconta duas vezes o que já foi gasto no mês atual", () => {
    const movs = [mv({ grupo_id: "laz", valor: 20000 })];
    const [dez] = C.fluxoCaixa({ ...base, movs, inicio: "2026-12", fim: "2026-12" });
    // hoje: 55000 - 20000 = 35000; falta entrar 400000; falta sair 30000 (resto do lazer)
    expect(dez.acumulado).toBe(35000 + 400000 - 30000);
    expect(dez.saidas).toBe(50000);
  });
  it("projeção soma a sobra mês a mês e inclui dívida que vence", () => {
    const comps: C.Compromisso[] = [{ id: "pai", tipo: "pessoa", credor: "Pai", total: 270000 }];
    const ps: C.Parcela[] = [{ id: "x", compromisso_id: "pai", numero: 1, mes: "2027-02", valor: 270000 }];
    const l = C.fluxoCaixa({ ...base, comps, ps, movs: [], inicio: "2026-12", fim: "2027-02" });
    expect(l[1].saldo).toBe(400000 - 50000);
    expect(l[2].saldo).toBe(400000 - 50000 - 270000);
    expect(l[2].acumulado).toBe(l[1].acumulado + l[2].saldo);
  });
  it("meses passados mostram o real e o saldo no fim de cada um", () => {
    const movs = [mv({ tipo: "renda", valor: 100000, data: "2026-11-05", mes: "2026-11" }), mv({ valor: 30000, data: "2026-12-10" })];
    const [nov] = C.fluxoCaixa({ ...base, movs, inicio: "2026-11", fim: "2026-11" });
    expect(nov.real).toBe(true);
    expect(nov.entradas).toBe(100000);
    expect(nov.acumulado).toBe(55000 - 30000 + 30000); // fim de nov = início de dez
  });
});

describe("resumo do mês", () => {
  it("dinheiro de verdade limita o que o orçamento permite", () => {
    const grupos: C.GrupoTeto[] = [
      { id: "laz", teto: 50000, fixo: false, poupanca: false },
      { id: "acad", teto: 30000, fixo: true, poupanca: false },
      { id: "pou", teto: 10000, fixo: true, poupanca: true },
    ];
    const comps: C.Compromisso[] = [{ id: "ac", tipo: "acordo", credor: "Rodrigo", total: 54166 }];
    const ps: C.Parcela[] = [{ id: "p", compromisso_id: "ac", numero: 1, mes: "2026-12", valor: 54166 }];
    const movs = [
      mv({ tipo: "renda", renda_id: "loc", valor: 80000 }), // locação rendeu 800 de 2.000
      mv({ grupo_id: "laz", valor: 10000 }),
    ];
    const r = C.resumoMes({ mes: "2026-12", contas, movs, comps, ps, grupos,
      rendas: [{ id: "sal", valor: 200000 }, { id: "loc", valor: 200000 }] });
    expect(r.temAgora).toBe(55000 + 80000 - 10000);
    expect(r.faltaEntrar).toBe(200000 + 120000); // salário inteiro + o que falta da garantia
    expect(r.fixosAPagar).toBe(40000);
    expect(r.dividasAPagar).toBe(54166);
    expect(r.livre).toBe(125000 + 320000 - 40000 - 54166);
    expect(r.podeOrcamento).toBe(40000);
    expect(r.podeDeVerdade).toBe(40000);
  });
  it("complemento do Rodrigo conta para a garantia da locação", () => {
    const movs = [mv({ tipo: "renda", renda_id: "loc", valor: 80000 }), mv({ tipo: "renda", renda_id: "comp", valor: 120000 })];
    const r = C.resumoMes({ mes: "2026-12", contas, movs, comps: [], ps: [], grupos: [], rendas: [{ id: "loc", valor: 200000, somaCom: ["comp"] }] });
    expect(r.faltaEntrar).toBe(0);
  });
  it("sem a renda, o livre manda", () => {
    const r = C.resumoMes({ mes: "2026-12", contas, movs: [], comps: [], ps: [], grupos: [{ id: "laz", teto: 50000, fixo: false, poupanca: false }], rendas: [] });
    expect(r.podeDeVerdade).toBe(55000 > 50000 ? 50000 : 55000);
  });
});

describe("previsão de quitação", () => {
  it("pelas parcelas e acelerando com a sobra", () => {
    const comps: C.Compromisso[] = [{ id: "ac", tipo: "acordo", credor: "Rodrigo", total: 1200000 }];
    const ps: C.Parcela[] = Array.from({ length: 12 }, (_, i) => ({ id: "p" + i, compromisso_id: "ac", numero: i + 1, mes: ["2026-12","2027-01","2027-02","2027-03","2027-04","2027-05","2027-06","2027-07","2027-08","2027-09","2027-10","2027-11"][i], valor: 100000 }));
    const q = C.previsaoQuitacao({ mesAtual: "2026-12", contas, movs: [], comps, ps, grupos: [{ id: "laz", teto: 200000, fixo: false, poupanca: false }], rendaGarantida: 400000 });
    expect(q.pelasParcelas).toBe("2027-11");
    // sobra por mês = 400k - 200k - 100k = 100k; dívida 1.2M cai 200k/mês (parcela + sobra) → 6 meses
    expect(q.comSobra).toBe("2027-05");
    expect(q.porCredor[0]).toEqual({ credor: "Rodrigo", resta: 1200000, ultimo: "2027-11" });
  });
});

describe("detalheMes", () => {
  it("separa em mãos, a receber, a pagar e orçamento, e bate com o resumo", () => {
    const contas = [{ id: "b", nome: "Banco", saldo_inicial: 100000, saldo_desde: "2026-12-01" }];
    const movs: C.Mov[] = [
      { id: "1", tipo: "gasto", conta_id: "b", valor: 30000, data: "2026-12-05", mes: "2026-12", grupo_id: "laz" },
      { id: "2", tipo: "gasto", conta_id: "b", valor: 5000, data: "2026-12-05", mes: "2026-12", grupo_id: "pre" },
      { id: "3", tipo: "renda", conta_id: "b", valor: 50000, data: "2026-12-05", mes: "2026-12", renda_id: "sal" },
    ];
    const comps: C.Compromisso[] = [{ id: "c1", tipo: "pessoa", credor: "Mãe", total: 40000 }];
    const ps: C.Parcela[] = [
      { id: "p1", compromisso_id: "c1", numero: 1, mes: "2026-11", valor: 10000 },
      { id: "p2", compromisso_id: "c1", numero: 2, mes: "2026-12", valor: 10000 },
      { id: "p3", compromisso_id: "c1", numero: 3, mes: "2027-01", valor: 20000 },
    ];
    const grupos = [
      { id: "laz", teto: 50000, fixo: false, poupanca: false },
      { id: "pre", teto: 0, fixo: false, poupanca: false },
      { id: "cel", teto: 7000, fixo: true, poupanca: false },
    ];
    const rendas = [{ id: "sal", valor: 200000 }];
    const r = C.detalheMes({ mes: "2026-12", contas, movs, comps, ps, grupos, rendas });
    const res = C.resumoMes({ mes: "2026-12", contas, movs, comps, ps, grupos, rendas });
    expect(r.totais.emMaos).toBe(res.temAgora);
    expect(r.totais.aReceber).toBe(150000);
    expect(r.dividas).toEqual([expect.objectContaining({ credor: "Mãe", valor: 20000, atrasada: true })]);
    expect(r.totais.aPagar).toBe(res.fixosAPagar + res.dividasAPagar);
    expect(r.totais.orcamento).toBe(20000); // estourado (pre) conta zero
    expect(r.totais.sobra).toBe(r.totais.emMaos + 150000 - 27000 - 20000);
  });
});

describe("datas", () => {
  const comp = (id: string, total: number): C.Compromisso => ({ id, tipo: "pessoa", credor: id, total });
  it("parcelas mantêm o dia e respeitam mês curto", () => {
    const p = C.gerarParcelas(10000, 3, "2026-12-31");
    expect(p.map(x => x.vence)).toEqual(["2026-12-31", "2027-01-31", "2027-02-28"]);
    expect(p.map(x => x.mes)).toEqual(["2026-12", "2027-01", "2027-02"]);
    expect(p.reduce((a, x) => a + x.valor, 0)).toBe(10000);
  });
  it("avisa quando a dívida vence antes do salário", () => {
    const r = C.agenda({
      hoje: "2026-12-22", ate: "2027-01-31", emMaos: 10000, movs: [], comps: [comp("Mãe", 30000)],
      ps: [{ id: "p", compromisso_id: "Mãe", numero: 1, mes: "2027-01", vence: "2027-01-05", valor: 30000 }],
      rendas: [{ id: "s", nome: "Salário", dia: 10, valor: 200000, faltaAtual: 0 }],
    });
    expect(r.itens.map(i => i.saldo)).toEqual([-20000, 180000]);
    expect(r.aperto?.nome).toBe("Mãe");
  });
  it("conta fixa entra no dia dela, desconta o que já foi pago e ignora a sem data", () => {
    const r = C.agenda({
      hoje: "2026-12-22", ate: "2027-01-31", emMaos: 50000, comps: [], ps: [], rendas: [],
      movs: [mv({ grupo_id: "cel", valor: 7000, data: "2026-12-11", mes: "2026-12" })],
      fixas: [{ id: "cel", nome: "Celular", dia: 10, teto: () => 7000 }, { id: "aca", nome: "Academia", dia: 28, teto: () => 20000 }, { id: "net", nome: "Internet", dia: null, teto: () => 4000 }],
    });
    expect(r.itens.map(i => [i.nome, i.data, i.saldo])).toEqual([["Academia", "2026-12-28", 30000], ["Celular", "2027-01-10", 23000], ["Academia", "2027-01-28", 3000]]);
  });
  it("renda atrasada não conta; dívida atrasada conta hoje; paga some", () => {
    const pago: C.Mov = { id: "m", tipo: "pagamento", conta_id: null, valor: 500, data: "2026-12-10", mes: "2026-12", parcela_id: "b" };
    const r = C.agenda({
      hoje: "2026-12-22", ate: "2026-12-31", emMaos: 5000, movs: [pago], comps: [comp("A", 1000), comp("B", 500)],
      ps: [{ id: "a", compromisso_id: "A", numero: 1, mes: "2026-12", vence: "2026-12-20", valor: 1000 }, { id: "b", compromisso_id: "B", numero: 1, mes: "2026-12", vence: "2026-12-10", valor: 500 }],
      rendas: [{ id: "s", nome: "Salário", dia: 10, valor: 9000, faltaAtual: 9000 }],
    });
    expect(r.itens).toHaveLength(2);
    expect(r.itens.find(i => i.tipo === "entra")?.saldo).toBeNull();
    expect(r.itens.find(i => i.tipo === "sai")).toMatchObject({ saldo: 4000, atrasada: true });
    expect(r.aperto).toBeNull();
  });
});

describe("quanto do orçamento cabe no dinheiro", () => {
  const g = (id: string, teto: number, tipo = "essencial", fixo = false) => ({ id, nome: id, tipo, teto, fixo, poupanca: false });
  const conta = (v: number): C.Conta[] => [{ id: "c", nome: "C6", saldo_inicial: v, saldo_desde: "2026-01-01" }];
  const base = { mesAtual: "2026-12", movs: [] as C.Mov[], comps: [] as C.Compromisso[], ps: [] as C.Parcela[], rendaGarantida: 0, faltaEntrar: 0 };
  it("orçamento de 2.600 com 1.000 em mãos: gasta 1.000, economiza 1.600", () => {
    const [p] = C.planoOrcamento({ ...base, fim: "2026-12", contas: conta(100000), grupos: [g("Mercado", 160000), g("Lazer", 100000, "escolha")] });
    expect(p).toMatchObject({ orcamento: 260000, pode: 100000, cortar: 160000, falta: 0, fim: 0 });
    expect(p.cortes).toEqual([{ id: "Lazer", de: 100000, para: 0 }, { id: "Mercado", de: 160000, para: 100000 }]);
  });
  it("dívida e conta fixa saem antes; o que falta vira extra do mês, sem contar de novo no seguinte", () => {
    const ps: C.Parcela[] = [{ id: "p", compromisso_id: "x", numero: 1, mes: "2027-01", vence: "2027-01-15", valor: 300000 }];
    const r = C.planoOrcamento({ ...base, fim: "2027-02", contas: conta(100000), rendaGarantida: 200000, ps, comps: [{ id: "x", tipo: "pessoa", credor: "x", total: 300000 }], grupos: [g("Mercado", 50000), g("Net", 10000, "essencial", true)] });
    expect(r[1].itens).toEqual({ dividas: [{ id: "p", valor: 300000 }], fixos: [{ id: "Net", valor: 10000 }], orcamento: [{ id: "Mercado", valor: 50000 }] });
    expect(r.map(p => [p.disponivel, p.pode, p.cortar, p.falta, p.fim])).toEqual([[90000, 50000, 0, 0, 40000], [-70000, 0, 50000, 70000, 0], [190000, 50000, 0, 0, 140000]]);
  });
  it("sem aperto, fecha igual ao fluxo de caixa", () => {
    const grupos = [g("Mercado", 50000)], o = { ...base, contas: conta(500000), rendaGarantida: 200000, faltaEntrar: 200000 };
    const f = C.fluxoCaixa({ ...o, inicio: "2026-12", fim: "2027-03", grupos });
    expect(C.planoOrcamento({ ...o, fim: "2027-03", grupos }).map(p => p.fim)).toEqual(f.map(l => l.acumulado));
  });
});

it("renda variável: conta só no mês em que tem valor, no plano e no fluxo", () => {
  const o = { mesAtual: "2026-12", contas: [{ id: "c", nome: "C6", saldo_inicial: 0, saldo_desde: "2026-01-01" }], movs: [], comps: [], ps: [], faltaEntrar: 90000, rendaGarantida: (m: string) => 200000 + (m === "2027-02" ? 50000 : 0) };
  const grupos = [{ id: "m", nome: "Mercado", tipo: "essencial", teto: 10000, fixo: false, poupanca: false }];
  expect(C.planoOrcamento({ ...o, fim: "2027-03", grupos }).map(p => p.entra)).toEqual([90000, 200000, 250000, 200000]);
  expect(C.fluxoCaixa({ ...o, inicio: "2026-12", fim: "2027-03", grupos }).map(l => l.entradas)).toEqual([90000, 200000, 250000, 200000]);
});

describe("seguro da locação", () => {
  const conta: C.Conta[] = [{ id: "c", nome: "C6", saldo_inicial: 0, saldo_desde: "2026-01-01" }];
  const grupos = [{ id: "m", nome: "Mercado", tipo: "essencial", teto: 300000, fixo: false, poupanca: false }];
  const base = { mesAtual: "2026-12", contas: conta, movs: [] as C.Mov[], comps: [] as C.Compromisso[], ps: [] as C.Parcela[], faltaEntrar: 0, grupos };
  it("cobre até o limite menos a locação, acumula como dívida e a sobra devolve", () => {
    const renda: Record<string, number> = { "2027-01": 50000, "2027-02": 250000, "2027-03": 400000 }, loc: Record<string, number> = { "2027-02": 120000 };
    const r = C.planoOrcamento({ ...base, fim: "2027-03", rendaGarantida: m => renda[m] ?? 0, seguro: { limite: 200000, desde: "2027-01", locacao: m => loc[m] ?? 0 } });
    expect(r.map(p => [p.seguroLimite, p.seguro, p.aindaFalta, p.devolve, p.seguroDeve])).toEqual([
      [0, 0, 300000, 0, 0], [200000, 200000, 50000, 0, 200000], [80000, 50000, 0, 0, 250000], [200000, 0, 0, 100000, 150000]]);
  });
  it("o que já foi usado no mês reduz o limite", () => {
    const comps: C.Compromisso[] = [{ id: "s", tipo: "emprestimo", credor: "Rodrigo", total: 50000, seguro: true }];
    const movs = [mv({ tipo: "emprestimo", conta_id: "c", valor: 50000, compromisso_id: "s" })];
    const [p] = C.planoOrcamento({ ...base, movs, comps, fim: "2026-12", rendaGarantida: 0, seguro: { limite: 200000, desde: "2026-12", locacao: 0 } });
    expect([p.seguroLimite, p.seguro, p.aindaFalta]).toEqual([150000, 150000, 100000]);
  });
});
