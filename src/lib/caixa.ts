// Caixa v2: contas, movimentos (extrato) e compromissos com parcelas. Valores em centavos.
import { diasNoMes, mesesEntre, somaMes, type Mes } from "./engine";

export type TipoMov = "gasto" | "renda" | "extra" | "emprestimo" | "pagamento" | "transferencia" | "ajuste";
export interface Conta { id: string; nome: string; saldo_inicial: number; saldo_desde: string }
export interface Mov {
  id: string; tipo: TipoMov; conta_id: string | null; conta_destino_id?: string | null;
  valor: number; data: string; mes: Mes; grupo_id?: string | null; renda_id?: string | null;
  parcela_id?: string | null; compromisso_id?: string | null; descricao?: string | null;
}
export interface Compromisso { id: string; tipo: "acordo" | "pessoa" | "parcelado" | "fiado" | "emprestimo"; credor: string; descricao?: string | null; grupo_id?: string | null; total: number; seguro?: boolean }
export interface Parcela { id: string; compromisso_id: string; numero: number; mes: Mes; valor: number; vence?: string | null }
export interface GrupoTeto { id: string; teto: number; fixo: boolean; poupanca: boolean }

const ENTRADAS: TipoMov[] = ["renda", "extra", "emprestimo"];
const SAIDAS: TipoMov[] = ["gasto", "pagamento"];

/** Efeito de um movimento numa conta (+ entra, − sai). */
export function efeito(m: Mov, contaId: string): number {
  if (m.tipo === "transferencia") return (m.conta_destino_id === contaId ? m.valor : 0) - (m.conta_id === contaId ? m.valor : 0);
  if (m.conta_id !== contaId) return 0;
  if (m.tipo === "ajuste") return m.valor;
  return ENTRADAS.includes(m.tipo) ? m.valor : -m.valor;
}
export function saldoConta(c: Conta, movs: Mov[]): number {
  return movs.filter(m => m.data >= c.saldo_desde).reduce((a, m) => a + efeito(m, c.id), c.saldo_inicial);
}
export const saldoTotal = (cs: Conta[], movs: Mov[]) => cs.reduce((a, c) => a + saldoConta(c, movs), 0);

// ---------- compromissos ----------
export const pagoParcela = (p: Parcela, movs: Mov[]) =>
  movs.filter(m => m.tipo === "pagamento" && m.parcela_id === p.id).reduce((a, m) => a + m.valor, 0);
export const restanteParcela = (p: Parcela, movs: Mov[]) => Math.max(0, p.valor - pagoParcela(p, movs));
export function restanteCompromisso(c: Compromisso, ps: Parcela[], movs: Mov[]) {
  return ps.filter(p => p.compromisso_id === c.id).reduce((a, p) => a + restanteParcela(p, movs), 0);
}
/** Parcelas divididas em centavos; a última absorve o arredondamento. */
export function dividir(total: number, n: number): number[] {
  const base = Math.floor(total / n), out = Array(n).fill(base);
  out[n - 1] += total - base * n;
  return out;
}
/** Dia dentro do mês; se o mês não tem esse dia (31 em fev), usa o último. */
export const diaNoMes = (mes: Mes, dia: number) => `${mes}-${String(Math.min(dia, diasNoMes(mes))).padStart(2, "0")}`;
/** Parcelas mensais a partir da data da primeira, sempre no mesmo dia. */
export const gerarParcelas = (total: number, n: number, primeira: string) => dividir(total, n).map((valor, i) => {
  const mes = somaMes(primeira.slice(0, 7), i);
  return { numero: i + 1, mes, vence: diaNoMes(mes, +primeira.slice(8, 10)), valor };
});
/** Com data: atrasa no dia seguinte ao vencimento. Sem data: só quando o mês vira. */
export const atrasada = (p: Parcela, hoje: string) => (p.vence ? p.vence < hoje : p.mes < hoje.slice(0, 7));

// ---------- agenda: o que entra e o que vence, dia a dia ----------
export interface ItemAgenda { id: string; tipo: "entra" | "sai"; nome: string; data: string; valor: number; atrasada: boolean; semData: boolean; saldo: number | null }
/**
 * Parte do dinheiro em mãos e soma/desconta por data. Renda atrasada aparece, mas não conta (saldo null).
 * Dívida atrasada ou sem data (do mês ou antes) conta como se fosse hoje. Dívida sem data de mês futuro: dia 1º.
 * No mesmo dia, o que sai vem antes do que entra. Conta fixa sem dia fica de fora. Não inclui gastos do dia a dia.
 */
export function agenda(o: {
  hoje: string; ate: string; emMaos: number; movs: Mov[]; comps: Compromisso[]; ps: Parcela[];
  rendas: { id: string; nome: string; dia: number | null; valor: PorMes; faltaAtual: number }[];
  fixas?: { id: string; nome: string; dia: number | null; teto: (mes: Mes) => number }[];
}): { itens: ItemAgenda[]; aperto: ItemAgenda | null } {
  const mesAtual = o.hoje.slice(0, 7), itens: ItemAgenda[] = [];
  for (const r of o.rendas) {
    if (!r.dia) continue;
    for (const mes of mesesEntre(mesAtual, o.ate.slice(0, 7))) {
      const valor = mes === mesAtual ? r.faltaAtual : noMes(r.valor, mes), data = diaNoMes(mes, r.dia);
      if (valor > 0 && data <= o.ate) itens.push({ id: r.id + mes, tipo: "entra", nome: r.nome, data, valor, atrasada: data < o.hoje, semData: false, saldo: null });
    }
  }
  for (const mes of mesesEntre(mesAtual, o.ate.slice(0, 7))) {
    const gasto = gastoGrupos(mes, o.movs, o.comps, o.ps);
    for (const g of o.fixas ?? []) {
      if (!g.dia) continue;
      const valor = g.teto(mes) - (gasto[g.id] ?? 0), data = diaNoMes(mes, g.dia);
      if (valor > 0 && data <= o.ate) itens.push({ id: g.id + mes, tipo: "sai", nome: g.nome, data, valor, atrasada: data < o.hoje, semData: false, saldo: null });
    }
  }
  for (const p of o.ps) {
    const valor = restanteParcela(p, o.movs), data = p.vence ?? p.mes + "-01";
    if (valor <= 0 || data > o.ate) continue;
    itens.push({ id: p.id, tipo: "sai", nome: o.comps.find(c => c.id === p.compromisso_id)?.credor ?? "?", data, valor, atrasada: atrasada(p, o.hoje), semData: !p.vence, saldo: null });
  }
  const efetiva = (i: ItemAgenda) => (i.data < o.hoje ? o.hoje : i.data);
  itens.sort((a, b) => efetiva(a).localeCompare(efetiva(b)) || (a.tipo === b.tipo ? a.data.localeCompare(b.data) : a.tipo === "sai" ? -1 : 1));
  let saldo = o.emMaos, aperto: ItemAgenda | null = null;
  for (const i of itens) {
    if (i.tipo === "entra" && i.atrasada) continue;
    saldo += i.tipo === "entra" ? i.valor : -i.valor;
    i.saldo = saldo;
    if (saldo < 0 && !aperto) aperto = i;
  }
  return { itens, aperto };
}
/** Em aberto que vence no mês. No mês atual, as atrasadas também entram. */
export function aPagarNoMes(ps: Parcela[], movs: Mov[], mes: Mes, mesAtual: Mes): number {
  return ps.filter(p => (mes === mesAtual ? p.mes <= mes : p.mes === mes)).reduce((a, p) => a + restanteParcela(p, movs), 0);
}

// ---------- orçamento por competência ----------
/** Gasto do grupo no mês: gastos à vista do mês + parcelas de compras (parcelado/fiado) que vencem no mês. */
export function gastoGrupos(mes: Mes, movs: Mov[], comps: Compromisso[], ps: Parcela[]): Record<string, number> {
  const o: Record<string, number> = {};
  for (const m of movs) if (m.tipo === "gasto" && m.mes === mes && m.grupo_id) o[m.grupo_id] = (o[m.grupo_id] ?? 0) + m.valor;
  for (const p of ps) {
    if (p.mes !== mes) continue;
    const c = comps.find(x => x.id === p.compromisso_id);
    if (c?.grupo_id && (c.tipo === "parcelado" || c.tipo === "fiado")) o[c.grupo_id] = (o[c.grupo_id] ?? 0) + p.valor;
  }
  return o;
}

// ---------- fluxo de caixa ----------
/** Valor igual todo mês ou uma função do mês. */
export type PorMes = number | ((mes: Mes) => number);
const noMes = (v: PorMes, mes: Mes) => (typeof v === "number" ? v : v(mes));
export interface LinhaCaixa {
  mes: Mes; real: boolean; atual: boolean;
  entradas: number; saidas: number; saldo: number; acumulado: number; aPagar: number;
}
/**
 * Meses passados e o atual: o que aconteceu (movimentos). Mês atual soma também o que ainda falta
 * (renda garantida não recebida, o que resta dos tetos, parcelas em aberto). Meses futuros: projeção
 * "se mantiver o orçamento". `acumulado` = dinheiro em mãos no fim do mês.
 */
export function fluxoCaixa(o: {
  inicio: Mes; fim: Mes; mesAtual: Mes; contas: Conta[]; movs: Mov[];
  comps: Compromisso[]; ps: Parcela[]; grupos: GrupoTeto[]; rendaGarantida: PorMes; faltaEntrar?: number;
}): LinhaCaixa[] {
  const { movs, comps, ps, grupos, mesAtual } = o;
  const dentro = (m: Mov) => m.tipo !== "transferencia" && m.tipo !== "ajuste";
  const ent = (mes: Mes) => movs.filter(m => dentro(m) && m.mes === mes && ENTRADAS.includes(m.tipo)).reduce((a, m) => a + m.valor, 0);
  const sai = (mes: Mes) => movs.filter(m => dentro(m) && m.mes === mes && SAIDAS.includes(m.tipo)).reduce((a, m) => a + m.valor, 0);
  const rendaRecebida = (mes: Mes) => movs.filter(m => m.tipo === "renda" && m.mes === mes).reduce((a, m) => a + m.valor, 0);
  const compraIds = new Set(comps.filter(c => c.tipo === "parcelado" || c.tipo === "fiado").map(c => c.id));
  // parcelas que não são de compra (acordo, pessoas, empréstimos) saem à parte do orçamento
  const psDivida = ps.filter(p => !compraIds.has(p.compromisso_id));
  const restoTetos = (mes: Mes) => {
    const g = gastoGrupos(mes, movs, comps, ps);
    return grupos.reduce((a, x) => a + Math.max(0, x.teto - (g[x.id] ?? 0)), 0);
  };
  // projeção de um mês futuro: tetos cheios (já incluem parcelas de compras) + dívidas que vencem nele
  const tetoTotal = grupos.reduce((a, x) => a + x.teto, 0);

  const faltaEntrar = o.faltaEntrar ?? Math.max(0, noMes(o.rendaGarantida, mesAtual) - rendaRecebida(mesAtual));
  // acumulado no fim de cada mês: parte do saldo de hoje e anda para trás e para frente
  const hoje = saldoTotal(o.contas, movs);
  const meses = mesesEntre(o.inicio < mesAtual ? o.inicio : mesAtual, o.fim > mesAtual ? o.fim : mesAtual);
  const linhas = new Map<Mes, LinhaCaixa>();
  for (const mes of meses) {
    const atual = mes === mesAtual, real = mes < mesAtual;
    let entradas = ent(mes), saidas = sai(mes);
    if (atual) {
      entradas += faltaEntrar;
      saidas += restoTetos(mes) + aPagarNoMes(psDivida, movs, mes, mesAtual);
    } else if (!real) {
      entradas = noMes(o.rendaGarantida, mes);
      saidas = tetoTotal + aPagarNoMes(psDivida, movs, mes, mesAtual);
    }
    linhas.set(mes, { mes, real, atual, entradas, saidas, saldo: entradas - saidas, acumulado: 0, aPagar: aPagarNoMes(ps, movs, mes, mesAtual) });
  }
  // fim do mês atual = hoje + o que ainda falta acontecer no mês
  const atualL = linhas.get(mesAtual)!;
  const faltaSair = restoTetos(mesAtual) + aPagarNoMes(psDivida, movs, mesAtual, mesAtual);
  atualL.acumulado = hoje + faltaEntrar - faltaSair;
  let acc = atualL.acumulado;
  for (let m = somaMes(mesAtual, 1); m <= meses[meses.length - 1]; m = somaMes(m, 1)) { const l = linhas.get(m)!; acc += l.saldo; l.acumulado = acc; }
  // para trás: fim do mês anterior = início do mês seguinte (só movimentos reais)
  acc = hoje - ent(mesAtual) + sai(mesAtual);
  for (let m = somaMes(mesAtual, -1); m >= meses[0]; m = somaMes(m, -1)) { const l = linhas.get(m)!; l.acumulado = acc; acc = acc - l.entradas + l.saidas; }
  return meses.filter(m => m >= o.inicio && m <= o.fim).map(m => linhas.get(m)!);
}

// ---------- quanto do orçamento cabe no dinheiro ----------
export interface PlanoMes {
  mes: Mes; atual: boolean; inicio: number; entra: number; dividas: number; fixos: number;
  disponivel: number; // o que fica pros gastos do dia a dia (negativo = nem dívida e conta fixa cabem)
  orcamento: number; pode: number; cortar: number; falta: number; fim: number;
  cortes: { id: string; de: number; para: number }[];
  seguro: number;       // quanto do seguro da locação cobre a falta (vira dívida)
  seguroLimite: number; // quanto do seguro está disponível no mês
  aindaFalta: number;   // o que falta mesmo usando o seguro
  devolve: number;      // sobra do mês usada pra devolver seguro de meses anteriores da projeção
  seguroDeve: number;   // seguro acumulado a devolver no fim do mês (só o projetado)
  itens: { dividas: ItemPlano[]; fixos: ItemPlano[]; orcamento: ItemPlano[] }; // o que compõe cada total
}
export interface ItemPlano { id: string; valor: number }
/** Seguro da locação já usado no mês (empréstimos marcados como seguro). */
export const seguroUsado = (mes: Mes, movs: Mov[], comps: Compromisso[]) => {
  const ids = new Set(comps.filter(c => c.seguro).map(c => c.id));
  return movs.filter(m => m.tipo === "emprestimo" && m.mes === mes && m.compromisso_id && ids.has(m.compromisso_id)).reduce((a, m) => a + m.valor, 0);
};
/** Limite do mês menos o que a locação rende e o que já foi usado. Antes de `desde`, zero. */
export const seguroDisponivel = (s: { limite: number; desde: Mes } | undefined, mes: Mes, locacao: number, usado: number) =>
  s && mes >= s.desde ? Math.max(0, s.limite - locacao - usado) : 0;
/**
 * Do mês atual até `fim`, em sequência: dinheiro + renda garantida − dívidas − contas fixas e poupança = o que dá pra gastar,
 * no máximo o orçamento (tetos variáveis, já sem o gasto e as parcelas de compras do mês).
 * O mês seguinte começa com o que sobrou, supondo que o mês fechou: gastou só o que cabia e a falta foi coberta com extra.
 */
export function planoOrcamento(o: {
  fim: Mes; mesAtual: Mes; contas: Conta[]; movs: Mov[]; comps: Compromisso[]; ps: Parcela[];
  grupos: (GrupoTeto & { nome: string; tipo: string })[]; rendaGarantida: PorMes; faltaEntrar: number;
  seguro?: { limite: number; desde: Mes; locacao: PorMes };
}): PlanoMes[] {
  let caixa = saldoTotal(o.contas, o.movs);
  let deve = 0;
  if (o.fim < o.mesAtual) return [];
  return mesesEntre(o.mesAtual, o.fim).map(mes => {
    const atual = mes === o.mesAtual, g = gastoGrupos(mes, o.movs, o.comps, o.ps);
    const abertos = o.grupos.map(x => ({ ...x, resta: Math.max(0, x.teto - (g[x.id] ?? 0)) }));
    const vars = abertos.filter(x => !x.fixo && !x.poupanca && x.resta > 0), soma = (xs: { resta: number }[]) => xs.reduce((a, x) => a + x.resta, 0);
    const inicio = caixa, entra = atual ? o.faltaEntrar : noMes(o.rendaGarantida, mes), dividas = aPagarNoMes(o.ps, o.movs, mes, o.mesAtual);
    const fixos = soma(abertos.filter(x => x.fixo || x.poupanca)), orcamento = soma(vars);
    const disponivel = inicio + entra - dividas - fixos, pode = Math.min(orcamento, Math.max(0, disponivel)), cortar = orcamento - pode;
    const falta = Math.max(0, orcamento - disponivel), sobra = Math.max(0, disponivel - orcamento);
    const seguroLimite = seguroDisponivel(o.seguro, mes, o.seguro ? noMes(o.seguro.locacao, mes) : 0, seguroUsado(mes, o.movs, o.comps));
    const seguro = Math.min(falta, seguroLimite), devolve = Math.min(sobra, deve);
    deve += seguro - devolve;
    caixa = sobra - devolve; // o que faltou já aparece neste mês; não passa pro seguinte
    return { mes, atual, inicio, entra, dividas, fixos, disponivel, orcamento, pode, cortar, falta: Math.max(0, -disponivel), fim: caixa, cortes: sugerirCortes(vars, cortar), seguro, seguroLimite, aindaFalta: falta - seguro, devolve, seguroDeve: deve, itens: {
      dividas: o.ps.filter(x => (atual ? x.mes <= mes : x.mes === mes)).map(x => ({ id: x.id, valor: restanteParcela(x, o.movs) })).filter(x => x.valor > 0),
      fixos: abertos.filter(x => (x.fixo || x.poupanca) && x.resta > 0).map(x => ({ id: x.id, valor: x.resta })), orcamento: vars.map(x => ({ id: x.id, valor: x.resta })) } };
  });
}
/** Lazer, depois os outros de escolha (do maior pro menor), depois divide o que falta entre os essenciais. Valores novos em reais inteiros, pra baixo. */
export function sugerirCortes(vars: { id: string; nome: string; tipo: string; resta: number }[], cortar: number): PlanoMes["cortes"] {
  const out: PlanoMes["cortes"] = [], lazer = (x: { nome: string }) => Number(/lazer/i.test(x.nome));
  const reais = (v: number) => Math.max(0, Math.floor(v / 100) * 100);
  let falta = cortar;
  for (const x of vars.filter(v => v.tipo === "escolha").sort((a, b) => lazer(b) - lazer(a) || b.resta - a.resta)) {
    if (falta <= 0) return out;
    const para = reais(x.resta - falta);
    out.push({ id: x.id, de: x.resta, para }); falta -= x.resta - para;
  }
  const ess = vars.filter(v => v.tipo !== "escolha").sort((a, b) => b.resta - a.resta), total = ess.reduce((a, x) => a + x.resta, 0);
  if (falta > 0) for (const x of ess) out.push({ id: x.id, de: x.resta, para: reais(x.resta * (1 - falta / total)) });
  return out;
}

// ---------- resumo do mês atual: dinheiro de verdade x orçamento ----------
export interface RendaEsperada { id: string; valor: number; somaCom?: string[] } // somaCom: outras fontes que contam para esta (ex.: complemento da garantia)
export interface ResumoMes {
  temAgora: number; faltaEntrar: number; fixosAPagar: number; dividasAPagar: number;
  livre: number; podeOrcamento: number; podeDeVerdade: number;
}
/**
 * temAgora: saldo das contas. faltaEntrar: renda garantida que ainda não entrou no mês (por fonte).
 * fixosAPagar: contas fixas e poupança ainda não pagas. dividasAPagar: parcelas em aberto até o mês (inclui atrasadas).
 * livre: o que sobra de dinheiro até o fim do mês. podeDeVerdade: o menor entre o livre e o que o orçamento permite.
 */
export function resumoMes(o: {
  mes: Mes; contas: Conta[]; movs: Mov[]; comps: Compromisso[]; ps: Parcela[];
  grupos: GrupoTeto[]; rendas: RendaEsperada[];
}): ResumoMes {
  const { mes, movs } = o;
  const temAgora = saldoTotal(o.contas, movs);
  const recebido = (id: string) => movs.filter(m => m.tipo === "renda" && m.renda_id === id && m.mes === mes).reduce((a, m) => a + m.valor, 0);
  const faltaEntrar = o.rendas.reduce((a, r) => a + Math.max(0, r.valor - [r.id, ...(r.somaCom ?? [])].reduce((b, id) => b + recebido(id), 0)), 0);
  const g = gastoGrupos(mes, movs, o.comps, o.ps);
  const fixosAPagar = o.grupos.filter(x => x.fixo || x.poupanca).reduce((a, x) => a + Math.max(0, x.teto - (g[x.id] ?? 0)), 0);
  const dividasAPagar = aPagarNoMes(o.ps, movs, mes, mes);
  const livre = temAgora + faltaEntrar - fixosAPagar - dividasAPagar;
  const podeOrcamento = o.grupos.filter(x => !x.fixo && !x.poupanca).reduce((a, x) => a + x.teto - (g[x.id] ?? 0), 0);
  return { temAgora, faltaEntrar, fixosAPagar, dividasAPagar, livre, podeOrcamento, podeDeVerdade: Math.min(livre, podeOrcamento) };
}

// ---------- detalhe do mês atual: os 4 números e de onde vêm ----------
export interface DetalheMes {
  emMaos: { id: string; nome: string; saldo: number }[];
  aReceber: { id: string; esperado: number; recebido: number; falta: number }[];
  fixos: { id: string; teto: number; pago: number; falta: number }[];          // contas fixas/poupança ainda não pagas
  dividas: { compromissoId: string; credor: string; descricao?: string | null; tipo: Compromisso["tipo"]; valor: number; atrasada: boolean; meses: Mes[]; vencs: (string | null)[] }[];
  orcamento: { id: string; teto: number; gasto: number; resta: number }[];      // grupos variáveis (resta pode ser negativo = estourou)
  totais: { emMaos: number; aReceber: number; aPagar: number; fixos: number; dividas: number; orcamento: number; sobra: number };
}
/**
 * Em mãos: saldo das contas. A receber: renda garantida que falta entrar no mês.
 * A pagar: contas fixas/poupança não pagas + parcelas em aberto até o mês (inclui atrasadas).
 * Orçamento: o que ainda resta nos tetos variáveis (só o positivo; grupo estourado conta zero) — ainda não é dívida.
 * Sobra: em mãos + a receber − a pagar − orçamento (se gastar todo o orçamento).
 */
export function detalheMes(o: {
  mes: Mes; contas: (Conta & { nome: string })[]; movs: Mov[]; comps: Compromisso[]; ps: Parcela[];
  grupos: GrupoTeto[]; rendas: RendaEsperada[]; hoje?: string;
}): DetalheMes {
  const { mes, movs } = o;
  const emMaos = o.contas.map(c => ({ id: c.id, nome: c.nome, saldo: saldoConta(c, movs) }));
  const recebido = (id: string) => movs.filter(m => m.tipo === "renda" && m.renda_id === id && m.mes === mes).reduce((a, m) => a + m.valor, 0);
  const aReceber = o.rendas.map(r => { const rec = [r.id, ...(r.somaCom ?? [])].reduce((b, id) => b + recebido(id), 0); return { id: r.id, esperado: r.valor, recebido: rec, falta: Math.max(0, r.valor - rec) }; });
  const g = gastoGrupos(mes, movs, o.comps, o.ps);
  const fixos = o.grupos.filter(x => x.fixo || x.poupanca).map(x => ({ id: x.id, teto: x.teto, pago: g[x.id] ?? 0, falta: Math.max(0, x.teto - (g[x.id] ?? 0)) })).filter(x => x.falta > 0);
  const porComp = new Map<string, DetalheMes["dividas"][number]>();
  for (const p of o.ps) {
    if (p.mes > mes) continue;
    const r = restanteParcela(p, movs); if (r <= 0) continue;
    const c = o.comps.find(x => x.id === p.compromisso_id);
    const e = porComp.get(p.compromisso_id) ?? { compromissoId: p.compromisso_id, credor: c?.credor ?? "?", descricao: c?.descricao, tipo: c?.tipo ?? "pessoa", valor: 0, atrasada: false, meses: [], vencs: [] };
    e.valor += r; e.atrasada ||= o.hoje ? atrasada(p, o.hoje) : p.mes < mes; e.meses.push(p.mes); e.vencs.push(p.vence ?? null);
    porComp.set(p.compromisso_id, e);
  }
  const dividas = [...porComp.values()].sort((a, b) => Number(b.atrasada) - Number(a.atrasada) || b.valor - a.valor);
  const orcamento = o.grupos.filter(x => !x.fixo && !x.poupanca && (x.teto > 0 || (g[x.id] ?? 0) > 0)).map(x => ({ id: x.id, teto: x.teto, gasto: g[x.id] ?? 0, resta: x.teto - (g[x.id] ?? 0) }));
  const soma = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((a, x) => a + f(x), 0);
  const t = {
    emMaos: soma(emMaos, x => x.saldo), aReceber: soma(aReceber, x => x.falta),
    fixos: soma(fixos, x => x.falta), dividas: soma(dividas, x => x.valor), orcamento: soma(orcamento, x => Math.max(0, x.resta)),
  };
  const aPagar = t.fixos + t.dividas;
  return { emMaos, aReceber, fixos, dividas, orcamento, totais: { ...t, aPagar, sobra: t.emMaos + t.aReceber - aPagar - t.orcamento } };
}

// ---------- previsão de quitação ----------
export interface Quitacao {
  pelasParcelas: Mes | null;   // último mês com parcela em aberto, pagando só o combinado
  comSobra: Mes | null;        // se toda sobra do mês for usada para antecipar
  porCredor: { credor: string; resta: number; ultimo: Mes }[];
}
export function previsaoQuitacao(o: {
  mesAtual: Mes; contas: Conta[]; movs: Mov[]; comps: Compromisso[]; ps: Parcela[];
  grupos: GrupoTeto[]; rendaGarantida: PorMes; faltaEntrar?: number; ate?: Mes;
}): Quitacao {
  const abertas = o.ps.filter(p => restanteParcela(p, o.movs) > 0);
  if (!abertas.length) return { pelasParcelas: null, comSobra: null, porCredor: [] };
  const pelasParcelas = abertas.reduce((a, p) => (p.mes > a ? p.mes : a), abertas[0].mes);
  const porC = new Map<string, { credor: string; resta: number; ultimo: Mes }>();
  for (const p of abertas) {
    const c = o.comps.find(x => x.id === p.compromisso_id); if (!c) continue;
    const e = porC.get(c.credor) ?? { credor: c.credor, resta: 0, ultimo: p.mes };
    e.resta += restanteParcela(p, o.movs); if (p.mes > e.ultimo) e.ultimo = p.mes;
    porC.set(c.credor, e);
  }
  // com sobra: a cada mês as parcelas do mês saem normalmente (já estão no fluxo) e a sobra positiva antecipa o resto
  const linhas = fluxoCaixa({ inicio: o.mesAtual, fim: o.ate ?? somaMes(o.mesAtual, 60), mesAtual: o.mesAtual, contas: o.contas, movs: o.movs, comps: o.comps, ps: o.ps, grupos: o.grupos, rendaGarantida: o.rendaGarantida, faltaEntrar: o.faltaEntrar });
  let resta = abertas.reduce((a, p) => a + restanteParcela(p, o.movs), 0), comSobra: Mes | null = null;
  for (const l of linhas) {
    const doMes = abertas.filter(p => (l.mes === o.mesAtual ? p.mes <= l.mes : p.mes === l.mes)).reduce((a, p) => a + restanteParcela(p, o.movs), 0);
    resta -= doMes + Math.max(0, l.saldo);
    if (resta <= 0) { comSobra = l.mes; break; }
  }
  return { pelasParcelas, comSobra: comSobra && comSobra < pelasParcelas ? comSobra : pelasParcelas, porCredor: [...porC.values()].sort((a, b) => b.ultimo.localeCompare(a.ultimo)) };
}
