import type * as C from "./caixa";

export type Row = Record<string, any>;
export const NM = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const mLabel = (m: string) => NM[+m.slice(5) - 1] + "/" + m.slice(2, 4);
export const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export const curM = () => hoje().slice(0, 7);
export const brl = (c: number) => (c < 0 ? "−" : "") + "R$ " + (Math.abs(c) / 100).toLocaleString("pt-BR", { minimumFractionDigits: Math.abs(c) % 100 ? 2 : 0, maximumFractionDigits: 2 });
export const brlK = (c: number) => { const v = Math.abs(c) / 100; return (c < 0 ? "−" : "") + (v >= 1000 ? (v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " mil" : Math.round(v).toString()); };
export const cents = (t: string) => { t = String(t).trim().replace(/\s|R\$/g, ""); if (t.includes(",")) t = t.replace(/\./g, "").replace(",", "."); const v = parseFloat(t); return isFinite(v) ? Math.round(v * 100) : 0; };
export const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
/** Só os números, com as barras no lugar: "0501" → "05/01". */
export const mascaraData = (t: string) => { const n = t.replace(/\D/g, "").slice(0, 8); return [n.slice(0, 2), n.slice(2, 4), n.slice(4)].filter(Boolean).join("/"); };
/** "dd/mm/aaaa" → "aaaa-mm-dd"; "" se incompleta ou se a data não existe. */
export const isoDe = (t: string) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t); if (!m) return "";
  const [, d, mes, a] = m, dt = new Date(Date.UTC(+a, +mes - 1, +d));
  return +a >= 2000 && dt.getUTCMonth() === +mes - 1 && dt.getUTCDate() === +d ? `${a}-${mes}-${d}` : "";
};
export const toInput = (c: number) => (c / 100).toString().replace(".", ",");

export interface Data {
  hh: string; uid: string; papel: string;
  rendas: Row[]; rendasMes: Row[]; grupos: Row[]; gruposTodos: Row[]; tetos: Row[]; config: Row | null; nomes: Record<string, string>;
  contas: C.Conta[]; movs: C.Mov[]; comps: C.Compromisso[]; ps: C.Parcela[];
}

export function tetoEm(tetos: Row[], grupoId: string, mes: string) {
  const t = tetos.filter(x => x.grupo_id === grupoId && x.desde <= mes).sort((a, b) => b.desde.localeCompare(a.desde))[0];
  return t ? Number(t.valor) : 0;
}
/** Previsto de uma renda no mês. Fixa: o mesmo valor sempre. Variável: só o que foi colocado naquele mês (sem nada = 0). */
export const valorRenda = (d: Data, r: Row, mes: string) => r.variavel ? Number(d.rendasMes.find(x => x.renda_id === r.id && x.mes === mes)?.valor ?? 0) : Number(r.valor);
export const locacaoDe = (d: Data) => d.rendas.find(r => r.garantida && /loca/i.test(r.nome));
/** Seguro da locação combinado, com quanto a locação rende em cada mês (o maior entre previsto e recebido). undefined = sem seguro. */
export const seguroDe = (d: Data) => {
  const limite = Number(d.config?.seguro_limite ?? 0), desde = d.config?.seguro_desde as string | null, loc = locacaoDe(d);
  if (!limite || !desde) return undefined;
  const recebido = (m: string) => d.movs.filter(x => x.tipo === "renda" && x.renda_id === loc?.id && x.mes === m).reduce((a, x) => a + x.valor, 0);
  return { limite, desde, locacao: (m: string) => loc ? Math.max(valorRenda(d, loc, m), recebido(m)) : 0 };
};
export const rendaGarantida = (d: Data, mes: string) => d.rendas.filter(r => r.ativo && r.garantida).reduce((a, r) => a + valorRenda(d, r, mes), 0);
export const gruposTeto = (d: Data, mes: string): C.GrupoTeto[] =>
  d.grupos.map(g => ({ id: g.id, teto: tetoEm(d.tetos, g.id, mes), fixo: g.fixo, poupanca: g.poupanca }));
export const nomeGrupo = (d: Data, id?: string | null) => (d.gruposTodos ?? d.grupos).find(g => g.id === id)?.nome ?? "";
export const nomeConta = (d: Data, id?: string | null) => d.contas.find(c => c.id === id)?.nome ?? "";
export const CREDORES = ["Rodrigo", "Mãe", "Pai", "Scorpius"];
export const credores = (d: Data) => [...new Set([...CREDORES, ...d.comps.filter(c => c.tipo !== "parcelado").map(c => c.credor)])];
export const mesesAte = (de: string, n: number, somar: (m: string, k: number) => string) => Array.from({ length: n }, (_, i) => somar(de, i));
