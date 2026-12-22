"use client";
import { useRef, useState, type ReactNode } from "react";
import { sb } from "@/lib/sb";
import * as C from "@/lib/caixa";
import { type Data, brl, cents, dm, mLabel, nomeGrupo, toInput, valorRenda } from "@/lib/ui";

type Item = { id: string; nome: string; sub?: string; valor: number; alerta?: boolean; campo?: ReactNode };

/** Próximos meses numa lista; tocando num mês, a projeção dele aberta item por item. */
export default function CabeNoDinheiro({ d, plano, mes, faltas, onMes, reload }: { d: Data; plano: C.PlanoMes[]; mes: string; faltas: Record<string, number>; onMes: (m: string) => void; reload: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  if (!plano.length) return null;
  const i = plano.findIndex(x => x.mes === mes), p = plano[i];
  const abrir = (m: string) => { onMes(m); setTimeout(() => ref.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60); };
  const rs = (c: number) => { const v = Math.round(c / 100); return (v < 0 ? "−" : "") + Math.abs(v).toLocaleString("pt-BR"); };
  const soma = (f: (x: C.PlanoMes) => number) => plano.reduce((a, x) => a + f(x), 0);
  const ultimo = plano[plano.length - 1];
  const vermelhos = plano.filter(x => x.disponivel < x.orcamento);
  const totalExtra = plano.reduce((a, x) => a + Math.max(0, x.orcamento - x.disponivel), 0);
  return <>
    <h2>Projeção: {mLabel(plano[0].mes)} a {mLabel(plano[plano.length - 1].mes)}</h2>
    <p className="mut" style={{ margin: "0 0 8px" }}>Toque num mês pra ver como ele foi montado.</p>
    <div className="scroll card" style={{ padding: 0 }}><table className="plano">
      <thead><tr><th>Mês</th><th>Tinha</th><th>Receitas</th><th>Dívidas</th><th>Contas fixas</th><th>Sobra antes</th><th><span className="lg">Orçamento</span><span className="sm">Orçam.</span></th><th>Sobra ou falta</th></tr></thead>
      <tbody>{plano.map(x => { const u = x.disponivel - x.orcamento; return <tr key={x.mes} className={x.mes === mes ? "on" : ""} onClick={() => abrir(x.mes)}>
        <td><button type="button" className="lnk" aria-label={"Abrir " + mLabel(x.mes)}>{mLabel(x.mes)}</button></td>
        <td>{rs(x.inicio)}</td><td style={{ color: "var(--ok)" }}>{rs(x.entra)}</td><td>{x.dividas ? rs(-x.dividas) : "—"}</td><td>{rs(-x.fixos)}</td>
        <td className={"meio" + (x.disponivel < 0 ? " over" : "")}>{rs(x.disponivel)}</td><td>{rs(-x.orcamento)}</td>
        <td className="fim" style={{ color: u < 0 ? "var(--bad)" : "var(--ok)" }}>{rs(u)}</td></tr>; })}
        <tr className="tot"><td>Total</td><td /><td>{rs(soma(x => x.entra))}</td><td>{rs(-soma(x => x.dividas))}</td><td>{rs(-soma(x => x.fixos))}</td><td /><td>{rs(-soma(x => x.orcamento))}</td><td /></tr></tbody>
    </table></div>
    <p style={{ margin: "10px 2px 0", fontWeight: 600 }}>{totalExtra
      ? <>Falta dinheiro em {vermelhos.length} de {plano.length} meses: <span className="over num">{brl(totalExtra)}</span> no total.</>
      : <>O dinheiro cobre tudo nos {plano.length} meses.</>}</p>
    <p className="mut" style={{ marginTop: 4 }}>Valores em reais, sem os centavos. “Sobra antes” é depois de dívidas, contas fixas e poupança, sem gastar o orçamento do dia a dia. Cada mês supõe que o anterior fechou: ou economizou, ou entrou o extra.</p>
    {plano.some(x => x.seguroLimite > 0) && <>
      <h2>Se usar o seguro da locação</h2>
      <div className="scroll card" style={{ padding: 0 }}><table className="plano">
        <thead><tr><th>Mês</th><th>Falta</th><th>Seguro cobre</th><th>Ainda falta</th><th>Dívida do seguro</th></tr></thead>
        <tbody>{plano.map(x => { const f = Math.max(0, x.orcamento - x.disponivel); return <tr key={x.mes} className={x.mes === mes ? "on" : ""} onClick={() => abrir(x.mes)}>
          <td>{mLabel(x.mes)}</td><td>{f ? rs(f) : "—"}</td><td style={{ color: "var(--esc)" }}>{x.seguro ? rs(x.seguro) : "—"}</td>
          <td className={x.aindaFalta ? "over" : ""}>{x.aindaFalta ? rs(x.aindaFalta) : "—"}</td><td className="fim">{rs(x.seguroDeve)}</td></tr>; })}</tbody>
      </table></div>
      <p style={{ margin: "10px 2px 0", fontWeight: 600 }}>{ultimo.seguroDeve > 0
        ? <>Usando o seguro sempre que falta, em {mLabel(ultimo.mes)} ele deve <span className="over num">{brl(ultimo.seguroDeve)}</span> a mais pro Rodrigo.</>
        : <>O seguro fica todo devolvido até {mLabel(ultimo.mes)}.</>}</p>
      <p className="mut" style={{ marginTop: 4 }}>O seguro é opcional: economizou ou entrou extra, não usa. Quando um mês sobra, a sobra devolve o seguro primeiro. O limite cai conforme a locação rende.</p></>}
    <div ref={ref} style={{ scrollMarginTop: 8 }}>{p && <Mes d={d} p={p} faltas={faltas} ant={plano[i - 1]?.mes} prox={plano[i + 1]?.mes} onMes={onMes} reload={reload} />}</div>
  </>;
}

/** Quanto se espera de uma renda variável neste mês. Salva ao sair do campo; vazio = 0. */
function Previsto({ nome, valor, onSave }: { nome: string; valor: number; onSave: (v: number) => void }) {
  return <label style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>R$
    <input key={valor} type="text" inputMode="decimal" defaultValue={toInput(valor)} aria-label={"Previsto de " + nome} style={{ width: 100, textAlign: "right" }}
      onFocus={e => e.target.select()} onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }} onBlur={e => { const v = Math.max(0, cents(e.target.value)); if (v !== valor) onSave(v); }} /></label>;
}

function Mes({ d, p, faltas, ant, prox, onMes, reload }: { d: Data; p: C.PlanoMes; faltas: Record<string, number>; ant?: string; prox?: string; onMes: (m: string) => void; reload: () => void }) {
  const [erro, setErro] = useState("");
  const usando = p.disponivel - p.orcamento, extra = Math.max(0, -usando);
  const h = C.diaNoMes, grupo = (id: string) => d.grupos.find(g => g.id === id);
  const rendas: Item[] = d.rendas.filter(r => r.ativo && r.garantida).map(r => ({ id: r.id, nome: r.nome.split(" (")[0], sub: (r.dia ? "cai em " + dm(h(p.mes, r.dia)) : "sem data") + (r.variavel ? " · varia todo mês" : "") + (p.atual && valorRenda(d, r, p.mes) > (faltas[r.id] ?? 0) ? ` · já entrou ${brl(valorRenda(d, r, p.mes) - (faltas[r.id] ?? 0))}` : ""), valor: p.atual ? faltas[r.id] ?? 0 : valorRenda(d, r, p.mes),
    campo: r.variavel ? <Previsto key={p.mes} nome={r.nome} valor={valorRenda(d, r, p.mes)} onSave={async v => {
      const { error } = await sb.from("rendas_mes").upsert({ renda_id: r.id, mes: p.mes, valor: v });
      setErro(error ? "Não salvou: " + error.message : ""); if (!error) reload();
    }} /> : undefined })).filter(x => x.valor > 0 || x.campo);
  const dividas: Item[] = p.itens.dividas.map(x => {
    const pc = d.ps.find(y => y.id === x.id)!, c = d.comps.find(y => y.id === pc.compromisso_id), n = d.ps.filter(y => y.compromisso_id === pc.compromisso_id).length, atrasada = pc.mes < p.mes;
    return { id: x.id, valor: x.valor, nome: (c?.credor ?? "?") + (c?.descricao ? ` · ${c.descricao}` : ""), alerta: atrasada, sub: [pc.vence ? `vence em ${dm(pc.vence)}` : "sem data", n > 1 ? `parcela ${pc.numero} de ${n}` : "", atrasada ? "atrasada" : ""].filter(Boolean).join(" · ") };
  });
  const fixos: Item[] = p.itens.fixos.map(x => { const g = grupo(x.id); return { id: x.id, valor: x.valor, nome: nomeGrupo(d, x.id), sub: g?.dia ? dm(h(p.mes, g.dia)) : "sem data" }; });
  const orc: Item[] = p.itens.orcamento.map(x => ({ id: x.id, valor: x.valor, nome: nomeGrupo(d, x.id) }));
  const Bloco = ({ t, itens, total, sinal, cor, vazio }: { t: string; itens: Item[]; total: number; sinal: string; cor?: string; vazio: string }) => <div className="card" style={{ marginTop: 8 }}>
    <div className="row"><b>{t}</b><b className="num" style={{ color: cor }}>{total ? sinal : ""}{brl(total)}</b></div>
    {itens.length ? itens.map(x => <div className="row" key={x.id} style={{ paddingLeft: 12 }}><span>{x.nome}{x.sub && <><br /><span className={x.alerta ? "over" : "mut"} style={{ fontSize: 13 }}>{x.sub}</span></>}</span>{x.campo ?? <span className="num">{brl(x.valor)}</span>}</div>)
      : <p className="mut" style={{ margin: "8px 0 0", paddingLeft: 12 }}>{vazio}</p>}
  </div>;
  return <>
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 22 }}>
      <button className="btn sm" disabled={!ant} onClick={() => ant && onMes(ant)} aria-label="Mês anterior">‹</button>
      <h2 style={{ margin: 0, minWidth: 82, textAlign: "center" }}>{mLabel(p.mes)}</h2>
      <button className="btn sm" disabled={!prox} onClick={() => prox && onMes(prox)} aria-label="Próximo mês">›</button>
      <span className="mut">{p.atual ? "o que ainda falta acontecer" : "projeção"}</span>
    </div>
    <div className="card" style={{ marginTop: 10, borderLeft: `5px solid ${p.cortar || p.falta ? "var(--bad)" : "var(--ok)"}` }}>
      <span className="mut">Dá pra gastar</span>
      <b className="num" style={{ display: "block", fontSize: 32, fontWeight: 800, lineHeight: 1.2, color: p.cortar || p.falta ? "var(--bad)" : "var(--ok)" }}>{brl(p.pode)}</b>
      <span className="mut">{p.atual ? "do que resta do orçamento" : "do orçamento"}: {brl(p.orcamento)}</span>
      {p.orcamento > 0 && <div className="bar"><i style={{ width: p.pode / p.orcamento * 100 + "%", background: p.cortar ? "var(--bad)" : "var(--ok)" }} /></div>}
      {p.cortar > 0 ? <p style={{ margin: "10px 0 0", fontWeight: 600 }}>Não pode usar {brl(p.cortar)} do orçamento, a não ser que entre dinheiro extra. Não é dívida: é só não gastar.</p>
        : p.falta === 0 && <p style={{ margin: "10px 0 0", fontWeight: 600 }}>O dinheiro cobre o orçamento todo.</p>}
      {p.falta > 0 && <p className="over" style={{ margin: "6px 0 0" }}>Mesmo sem gastar nada, faltam {brl(p.falta)} pra pagar as dívidas e as contas fixas.</p>}
    </div>
    <div className="tiles duo" style={{ marginTop: 8 }}>
      <div className="tile"><span className="mut">Sobra sem usar o orçamento</span><b className="num" style={{ color: p.disponivel < 0 ? "var(--bad)" : "var(--ok)" }}>{brl(p.disponivel)}</b></div>
      <div className="tile"><span className="mut">Fica se usar o orçamento</span><b className="num" style={{ color: usando < 0 ? "var(--bad)" : "var(--ok)" }}>{brl(usando)}</b></div>
    </div>
    {extra > 0 && <div className="card" style={{ marginTop: 8 }}><div className="row"><span><b>Extra pra conseguir</b><br /><span className="mut" style={{ fontSize: 13 }}>com betoneira ou freela, além do que já está previsto</span></span><b className="num" style={{ fontSize: 22, color: "var(--esc)" }}>{brl(extra)}</b></div>
      {p.seguroLimite > 0 && <><div className="row"><span>Se não conseguir, o seguro cobre<br /><span className="mut" style={{ fontSize: 13 }}>até {brl(p.seguroLimite)} neste mês; vira dívida com o Rodrigo</span></span><b className="num">{brl(p.seguro)}</b></div>
        <div className="row"><span>Ainda falta com o seguro</span><b className="num" style={{ color: p.aindaFalta ? "var(--bad)" : "var(--ok)" }}>{brl(p.aindaFalta)}</b></div></>}</div>}

    <h2>Como {mLabel(p.mes)} foi montado</h2>
    <div className="card"><div className="row"><b>{p.atual ? "Tem em mãos hoje" : "Começa o mês com"}</b><b className="num" style={{ color: p.inicio < 0 ? "var(--bad)" : undefined }}>{brl(p.inicio)}</b></div></div>
    <Bloco t={p.atual ? "Ainda entra" : "Entra"} itens={rendas} total={p.entra} sinal="+" cor="var(--ok)" vazio="Nenhuma renda prevista." />
    {erro && <p className="msg over">{erro}</p>}
    <Bloco t="Dívidas que vencem" itens={dividas} total={p.dividas} sinal="−" vazio="Nenhuma dívida vence." />
    <Bloco t={p.atual ? "Contas fixas e poupança em aberto" : "Contas fixas e poupança"} itens={fixos} total={p.fixos} sinal="−" vazio="Tudo pago." />
    <Bloco t={p.atual ? "Resta do orçamento" : "Orçamento"} itens={orc} total={p.orcamento} sinal="−" vazio="Sem orçamento." />

    {p.cortes.length > 0 && <><h2>Se não entrar extra, onde economizar</h2><div className="card">
      {p.cortes.map(c => <div className="row" key={c.id}><span>{nomeGrupo(d, c.id)}<br /><span className="mut num" style={{ fontSize: 13 }}>de {brl(c.de)} pra {brl(c.para)}</span></span>
        <b className="num" style={{ color: "var(--bad)" }}>−{brl(c.de - c.para)}</b></div>)}
      <p className="mut" style={{ margin: "8px 0 0" }}>Sugestão: corta primeiro lazer e o que é escolha, depois divide o resto entre os essenciais. Nada muda sozinho; os tetos se ajustam em Orçamento.</p>
    </div></>}
  </>;
}
