import { describe, it, expect } from "vitest";
import * as E from "./engine";

const R = (v: number) => Math.round(v * 100);
const plano: E.Plano = {
  rendas: [
    { id: "sal", nome: "Salário fixo", valor: R(2000), garantida: true },
    { id: "loc", nome: "Locação betoneira / martelete", valor: R(2000), garantida: true },
    { id: "free", nome: "Freela", valor: 0, garantida: false },
  ],
  grupos: [
    { id: "merc", nome: "Mercado", teto: R(600), tipo: "essencial", fixo: false },
    { id: "alim", nome: "Alimentação fora", teto: R(600), tipo: "essencial", fixo: false },
    { id: "gas", nome: "Gasolina", teto: R(400), tipo: "essencial", fixo: false },
    { id: "tr", nome: "Transporte", teto: R(240), tipo: "essencial", fixo: false },
    { id: "cel", nome: "Celular", teto: R(80), tipo: "essencial", fixo: true },
    { id: "emp", nome: "Empregada", teto: R(200), tipo: "escolha", fixo: true },
    { id: "acad", nome: "Academia", teto: R(300), tipo: "escolha", fixo: true },
    { id: "laz", nome: "Lazer", teto: R(500), tipo: "escolha", fixo: false },
    { id: "pou", nome: "Poupança", teto: R(100), tipo: "essencial", fixo: true, poupanca: true },
  ],
  dividaBanco: { total: R(6500), meses: 12 },
};

describe("orçamento", () => {
  it("renda garantida soma salário e locação, não o freela", () => {
    expect(E.rendaGarantida(plano)).toBe(R(4000));
  });
  it("parcelas fecham exatamente o total", () => {
    const p = E.parcelasBanco(R(6500), 12);
    expect(p.reduce((a, b) => a + b, 0)).toBe(R(6500));
    expect(p[0]).toBe(54166);
  });
  it("saldo do mês ≈ R$ 438 sem dívidas com pessoas", () => {
    expect(E.saldoDoMes(plano, [], "2026-12")).toBe(R(4000) - R(2920) - R(100) - 54166);
  });
  it("dívida atrasada conta no mês atual, futura só no mês dela", () => {
    const contas: E.ContaPagar[] = [
      { credor: "Mãe", valor: R(300), mes: "2026-11", pago: false },
      { credor: "Scorpius", valor: R(450), mes: "2027-02", pago: false },
      { credor: "Rodrigo", valor: R(99), mes: "2026-12", pago: true },
    ];
    expect(E.venceNoMes(contas, "2026-12", "2026-12")).toBe(R(300));
    expect(E.venceNoMes(contas, "2027-02", "2026-12")).toBe(R(450));
    expect(E.totalDevido(contas)).toBe(R(750));
  });
});

describe("dia a dia", () => {
  const lanc: E.Lancamento[] = [
    { valor: R(42), grupoId: "laz", mes: "2026-12" },
    { valor: R(600), grupoId: "laz", mes: "2026-12" },
    { valor: R(80), grupoId: "cel", mes: "2026-12" },
    { valor: R(10), grupoId: "laz", mes: "2026-11" },
  ];
  it("estouro e quanto resta por grupo", () => {
    const s = E.situacaoGrupos(plano, lanc, "2026-12", 0.5);
    const laz = s.find(x => x.grupo.id === "laz")!;
    expect(laz.gasto).toBe(R(642));
    expect(laz.resta).toBe(R(-142));
    expect(laz.estourou).toBe(true);
    expect(s.find(x => x.grupo.id === "cel")!.estourou).toBe(false);
  });
  it("ritmo alto quando gasto passa o mês andado", () => {
    const s = E.situacaoGrupos(plano, [{ valor: R(400), grupoId: "merc", mes: "2026-12" }], "2026-12", 0.2);
    expect(s.find(x => x.grupo.id === "merc")!.ritmoAlto).toBe(true);
  });
  it("pode gastar ignora fixos e poupança", () => {
    expect(E.podeGastar(plano, lanc, "2026-12")).toBe(R(2340) - R(642));
  });
});

describe("mês a mês", () => {
  const linhas = E.fluxo({
    plano, contas: [], aReceber: [], extras: {}, caixaInicial: 0,
    inicio: "2026-12", fim: "2028-12", anteciparComExtra: true,
  });
  it("vai de dez/26 a dez/28", () => {
    expect(linhas.length).toBe(25);
    expect(linhas.at(-1)!.mes).toBe("2028-12");
  });
  it("dívida com bancos zera no 12º mês", () => {
    expect(E.mesQueZera(linhas, "dividaBanco")).toBe("2027-11");
  });
  it("depois de quitar, sobra cresce a parcela", () => {
    const antes = linhas[0].saldo, depois = linhas[12].saldo;
    expect(depois - antes).toBe(54166);
  });
  it("freela antecipa a dívida", () => {
    const comFreela = { ...plano, rendas: plano.rendas.map(r => r.id === "free" ? { ...r, valor: R(500) } : r) };
    const l = E.fluxo({ plano: comFreela, contas: [], aReceber: [], extras: {}, caixaInicial: 0,
      inicio: "2026-12", fim: "2027-12", anteciparComExtra: true });
    expect(E.mesQueZera(l, "dividaBanco")! < "2027-11").toBe(true);
  });
});
