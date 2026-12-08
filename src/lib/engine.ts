// Regras do acordo — lógica pura, sem banco nem tela. Valores em centavos.

export type Mes = string; // "YYYY-MM"

export interface Renda { id: string; nome: string; valor: number; garantida: boolean }
export interface Grupo {
  id: string; nome: string; teto: number;
  tipo: "essencial" | "escolha"; fixo: boolean;
  poupanca?: boolean;
}
export interface Plano {
  rendas: Renda[];
  grupos: Grupo[]; // inclui o grupo de poupança (poupanca: true)
  dividaBanco: { total: number; meses: number };
}
export interface Lancamento { valor: number; grupoId: string; mes: Mes }
export interface ContaPagar { credor: string; valor: number; mes: Mes; pago: boolean }
export interface AReceber { valor: number; mes: Mes }
export interface ExtraMes { entra: number; sai: number }

// ---------- meses ----------
export const mesDe = (d: Date): Mes =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
export function somaMes(m: Mes, n: number): Mes {
  const [a, b] = m.split("-").map(Number);
  return mesDe(new Date(a, b - 1 + n, 1));
}
export const diasNoMes = (m: Mes) => {
  const [a, b] = m.split("-").map(Number);
  return new Date(a, b, 0).getDate();
};
export function mesesEntre(inicio: Mes, fim: Mes): Mes[] {
  const out: Mes[] = [];
  for (let m = inicio; m <= fim; m = somaMes(m, 1)) out.push(m);
  return out;
}

// ---------- renda e orçamento ----------
export const rendaGarantida = (p: Plano) =>
  p.rendas.filter(r => r.garantida).reduce((a, r) => a + r.valor, 0);
export const rendaExtra = (p: Plano) =>
  p.rendas.filter(r => !r.garantida).reduce((a, r) => a + r.valor, 0);
export const grupoPoupanca = (p: Plano) => p.grupos.find(g => g.poupanca);
export const gastosOrcados = (p: Plano) =>
  p.grupos.filter(g => !g.poupanca).reduce((a, g) => a + g.teto, 0);
export const poupancaMensal = (p: Plano) => grupoPoupanca(p)?.teto ?? 0;

/** Parcelas inteiras em centavos; a última absorve o arredondamento. */
export function parcelasBanco(total: number, meses: number): number[] {
  if (total <= 0 || meses <= 0) return [];
  const base = Math.floor(total / meses);
  const out = Array(meses).fill(base);
  out[meses - 1] += total - base * meses;
  return out;
}
export const parcelaBanco = (p: Plano) =>
  parcelasBanco(p.dividaBanco.total, p.dividaBanco.meses)[0] ?? 0;

/** Dívidas com pessoas que vencem no mês. No mês atual, as atrasadas também contam. */
export function venceNoMes(contas: ContaPagar[], mes: Mes, mesAtual: Mes): number {
  return contas
    .filter(c => !c.pago && (mes === mesAtual ? c.mes <= mes : c.mes === mes))
    .reduce((a, c) => a + c.valor, 0);
}
export const totalDevido = (contas: ContaPagar[]) =>
  contas.filter(c => !c.pago).reduce((a, c) => a + c.valor, 0);

/** Regra 1: só a renda garantida paga as contas. */
export function saldoDoMes(p: Plano, contas: ContaPagar[], mesAtual: Mes): number {
  return rendaGarantida(p) - gastosOrcados(p) - poupancaMensal(p)
    - parcelaBanco(p) - venceNoMes(contas, mesAtual, mesAtual);
}

// ---------- dia a dia ----------
export interface SituacaoGrupo {
  grupo: Grupo; gasto: number; resta: number;
  estourou: boolean; ritmoAlto: boolean;
}
export function gastoPorGrupo(lanc: Lancamento[], mes: Mes): Record<string, number> {
  const o: Record<string, number> = {};
  for (const l of lanc) if (l.mes === mes) o[l.grupoId] = (o[l.grupoId] ?? 0) + l.valor;
  return o;
}
/** fracaoMes: 0..1 do mês já andado (1 para mês fechado). Ritmo alto = gasto passa 10 p.p. do mês. */
export function situacaoGrupos(p: Plano, lanc: Lancamento[], mes: Mes, fracaoMes: number): SituacaoGrupo[] {
  const g = gastoPorGrupo(lanc, mes);
  return p.grupos.map(grupo => {
    const gasto = g[grupo.id] ?? 0, resta = grupo.teto - gasto;
    const ritmoAlto = !grupo.fixo && grupo.teto > 0 && gasto / grupo.teto > fracaoMes + 0.1;
    return { grupo, gasto, resta, estourou: !grupo.poupanca && gasto > grupo.teto, ritmoAlto };
  });
}
/** Pode gastar ainda = soma dos tetos variáveis menos o que já saiu deles. */
export function podeGastar(p: Plano, lanc: Lancamento[], mes: Mes): number {
  const g = gastoPorGrupo(lanc, mes);
  return p.grupos.filter(x => !x.fixo && !x.poupanca)
    .reduce((a, x) => a + x.teto - (g[x.id] ?? 0), 0);
}
/** Regra 5: sobra líquida dos grupos variáveis vai pra dívida ou poupança. */
export function sobraDoMes(p: Plano, lanc: Lancamento[], mes: Mes): number {
  return Math.max(0, podeGastar(p, lanc, mes));
}

// ---------- mês a mês ----------
export interface LinhaFluxo {
  mes: Mes; entradas: number; saidas: number; saldo: number; caixa: number;
  dividaBanco: number; dividaPessoas: number; reserva: number; antecipado: number;
}
export function fluxo(opts: {
  plano: Plano; contas: ContaPagar[]; aReceber: AReceber[];
  extras: Record<Mes, ExtraMes>; caixaInicial: number;
  inicio: Mes; fim: Mes; anteciparComExtra: boolean;
  dividaBancoRestante?: number; reservaInicial?: number;
}): LinhaFluxo[] {
  const { plano: p, contas, aReceber, extras, inicio, fim } = opts;
  const parcelas = parcelasBanco(p.dividaBanco.total, p.dividaBanco.meses);
  let db = opts.dividaBancoRestante ?? p.dividaBanco.total;
  let pessoas = totalDevido(contas), caixa = opts.caixaInicial, reserva = opts.reservaInicial ?? 0;
  const garantida = rendaGarantida(p), orcado = gastosOrcados(p), poup = poupancaMensal(p);
  return mesesEntre(inicio, fim).map((mes, i) => {
    const x = extras[mes] ?? { entra: 0, sai: 0 };
    const extra = rendaExtra(p) + aReceber.filter(r => r.mes === mes).reduce((a, r) => a + r.valor, 0) + x.entra;
    const pB = Math.min(db, parcelas[Math.min(i, parcelas.length - 1)] ?? 0); db -= pB;
    const pP = Math.min(pessoas, venceNoMes(contas, mes, inicio)); pessoas -= pP;
    let antecipado = 0;
    if (opts.anteciparComExtra) { antecipado = Math.min(db, extra); db -= antecipado; }
    reserva += poup;
    const entradas = garantida + extra;
    const saidas = orcado + x.sai + pB + pP + poup + antecipado;
    const saldo = entradas - saidas;
    caixa += saldo;
    return { mes, entradas, saidas, saldo, caixa, dividaBanco: db, dividaPessoas: pessoas, reserva, antecipado };
  });
}
export const mesQueZera = (linhas: LinhaFluxo[], campo: "dividaBanco" | "dividaPessoas") =>
  linhas.find(l => l[campo] <= 0)?.mes ?? null;
