"use client";
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { sb } from "@/lib/sb";
import CampoData from "@/components/CampoData";
import * as C from "@/lib/caixa";
import { somaMes, diasNoMes } from "@/lib/engine";
import { type Data, brl, cents, curM, hoje, mLabel, dm, toInput, tetoEm, nomeGrupo, nomeConta, credores, gruposTeto, valorRenda, locacaoDe, seguroDe } from "@/lib/ui";

type Modo = "gasto" | "entrada" | "transf";
const ESTILO = (c: string) => ({ ["--c" as any]: c });

export default function Hoje({ d, reload }: { d: Data; reload: () => void }) {
  const cm = curM();
  const [mes, setMes] = useState(cm);
  const now = new Date(), dim = diasNoMes(mes);
  const frac = mes === cm ? now.getDate() / dim : mes < cm ? 1 : 0;
  const gasto = useMemo(() => C.gastoGrupos(mes, d.movs, d.comps, d.ps), [d, mes]);
  const sit = d.grupos.map(g => { const teto = tetoEm(d.tetos, g.id, mes), gs = gasto[g.id] ?? 0; return { g, teto, gasto: gs, resta: teto - gs, estourou: !g.poupanca && gs > teto, ritmo: !g.fixo && teto > 0 && gs / teto > frac + 0.1 }; });
  const vars = sit.filter(s => !s.g.fixo && !s.g.poupanca), fixos = sit.filter(s => s.g.fixo || s.g.poupanca);
  const tetoV = vars.reduce((a, s) => a + s.teto, 0), gastoV = vars.reduce((a, s) => a + s.gasto, 0), pode = tetoV - gastoV;
  const over = sit.filter(s => s.estourou);

  return (
    <>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <button className="btn sm" onClick={() => setMes(somaMes(mes, -1))} aria-label="Mês anterior">‹</button>
        <b style={{ minWidth: 70, textAlign: "center" }}>{mLabel(mes)}</b>
        <button className="btn sm" disabled={mes >= cm} onClick={() => setMes(somaMes(mes, 1))} aria-label="Próximo mês">›</button>
      </div>
      {mes === cm ? <Resumo d={d} reload={reload} grupos={<GruposLista vars={vars} frac={frac} atual />} tetoV={tetoV} gastoV={gastoV} frac={frac} dia={now.getDate()} dim={dim} /> : <>
        <p className="mut" style={{ margin: "10px 0 0" }}>Resultado de {mLabel(mes)}</p>
        <h1 className="num" style={{ color: pode < 0 ? "var(--bad)" : "var(--ok)" }}>{brl(pode)}</h1>
        <p style={{ margin: 0, fontWeight: 600 }}>{pode < 0 ? `Passou ${brl(-pode)} do orçamento.` : `Gastou ${brl(gastoV)} de ${brl(tetoV)}.`}</p>
      </>}
      {over.length > 0 && <div className="alert">Estourou: {over.map(s => `${s.g.nome} (${brl(s.resta)})`).join(", ")}</div>}

      <Garantia d={d} reload={reload} mes={mes} />
      <Lancar d={d} reload={reload} />

      {mes !== cm && <><h2>Quanto sobrou em cada grupo</h2><GruposLista vars={vars} frac={frac} /></>}

      <h2>Contas fixas e poupança</h2>
      <div className="card">
        {fixos.filter(s => s.teto > 0 || s.gasto > 0).map(s => <FixoRow key={s.g.id + mes} d={d} reload={reload} s={s} mes={mes} />)}
      </div>
      {mes === cm && <NovaContaFixa d={d} reload={reload} />}

      <p className="mut" style={{ marginTop: 16 }}>O extrato do mês fica na aba Fluxo.</p>
      <p style={{ marginTop: 30 }}><button className="btn sm" onClick={() => sb.auth.signOut()}>Sair</button></p>
    </>
  );
}

// ---------- resumo: dinheiro de verdade x orçamento ----------
const COMPLEMENTO = /complemento da garantia/i;
export const complementoDe = (d: Data) => d.rendas.find(r => COMPLEMENTO.test(r.nome));
type Painel = "maos" | "receber" | "pagar" | "orcamento";
const PAINEL_KEY = "financas-bcl-painel";
function Resumo({ d, reload, grupos, tetoV, gastoV, frac, dia, dim }: { d: Data; reload: () => void; grupos: ReactNode; tetoV: number; gastoV: number; frac: number; dia: number; dim: number }) {
  const cm = curM(), loc = locacaoDe(d), comp = complementoDe(d);
  const rendas = d.rendas.filter(x => x.ativo && x.garantida);
  const r = C.detalheMes({
    mes: cm, contas: d.contas, movs: d.movs, comps: d.comps, ps: d.ps, grupos: gruposTeto(d, cm), hoje: hoje(),
    rendas: rendas.map(x => ({ id: x.id, valor: valorRenda(d, x, cm), somaCom: x.id === loc?.id && comp ? [comp.id] : [] })),
  });
  const t = r.totais;
  const [aberto, setAberto0] = useState<Painel | null>(() => { try { return (localStorage.getItem(PAINEL_KEY) as Painel) || null; } catch { return null; } });
  const setAberto = (p: Painel | null) => { setAberto0(p); try { p ? localStorage.setItem(PAINEL_KEY, p) : localStorage.removeItem(PAINEL_KEY); } catch {} };
  // gasto variável sem dinheiro não é dívida: só reduz o que dá pra gastar
  const agora = t.emMaos - t.aPagar, disponivel = agora + t.aReceber, pode = Math.min(t.orcamento, Math.max(0, disponivel)), semCobertura = t.orcamento - pode;
  const corPode = disponivel < 0 ? "var(--bad)" : semCobertura > 0 ? "var(--esc)" : "var(--ok)";
  const Tile = ({ k, label, sub, v, cor }: { k: Painel; label: string; sub: string; v: number; cor?: string }) =>
    <button type="button" className={"tile" + (aberto === k ? " on" : "")} aria-expanded={aberto === k} onClick={() => setAberto(aberto === k ? null : k)}>
      <span className="mut">{label}</span>
      <b className="num" style={{ color: cor }}>{brl(v)}</b>
      <span className="mut" style={{ fontSize: 12 }}>{sub}</span>
    </button>;
  return <>
    <div className="tiles" style={{ marginTop: 12 }}>
      <Tile k="maos" label="Dinheiro em mãos" sub="todas as contas" v={t.emMaos} cor={t.emMaos < 0 ? "var(--bad)" : undefined} />
      <Tile k="receber" label="A receber" sub={`ainda em ${mLabel(cm)}`} v={t.aReceber} cor="var(--ok)" />
      <Tile k="pagar" label="Dívidas a pagar" sub="dívidas + contas fixas" v={t.aPagar} cor={t.aPagar ? "var(--bad)" : undefined} />
      <Tile k="orcamento" label="Orçamento restante" sub="ainda não é dívida" v={t.orcamento} cor="var(--esc)" />
    </div>
    <div className="card" style={{ marginTop: 10, borderLeft: `5px solid ${corPode}` }}>
      <span className="mut">Pode gastar até o fim de {mLabel(cm)}</span>
      <b className="num" style={{ display: "block", fontSize: 32, fontWeight: 800, lineHeight: 1.2, color: corPode }}>{brl(pode)}</b>
      <div className="row"><span>Ainda cabe no orçamento<br /><span className="mut" style={{ fontSize: 13 }}>gastou {brl(gastoV)} de {brl(tetoV)}</span></span><b className="num">{brl(t.orcamento)}</b></div>
      {tetoV > 0 && <div className="bar" style={{ marginTop: 0, marginBottom: 6 }}><i style={{ width: Math.min(100, gastoV / tetoV * 100) + "%", background: gastoV / tetoV > frac + 0.1 ? "var(--esc)" : "var(--ok)" }} /><u style={{ left: frac * 100 + "%" }} /></div>}
      <div className="row"><span>Dinheiro disponível<br /><span className="mut" style={{ fontSize: 13 }}>em mãos + a receber − dívidas e contas fixas</span></span><b className="num" style={{ color: disponivel < 0 ? "var(--bad)" : undefined }}>{brl(disponivel)}</b></div>
      <p style={{ margin: "8px 0 0", fontWeight: 600 }}>{disponivel < 0
        ? `Falta ${brl(-disponivel)} pra pagar dívidas e contas fixas. Não dá pra gastar do orçamento agora.`
        : semCobertura > 0 ? `${brl(semCobertura)} do orçamento não têm dinheiro. Não é dívida: é só não gastar.`
        : t.orcamento > 0 ? `O dinheiro cobre o orçamento e ainda sobram ${brl(disponivel - t.orcamento)}.` : "O orçamento do mês acabou."}</p>
      {t.aReceber > 0 && <p className="mut" style={{ margin: "4px 0 0" }}>{agora > 0 ? `Até entrarem os ${brl(t.aReceber)} que faltam receber, só pode gastar ${brl(Math.min(agora, t.orcamento))}.` : `Até entrarem os ${brl(t.aReceber)} que faltam receber, não dá pra gastar nada.`}</p>}
      {gastoV > tetoV * (frac + 0.1) && tetoV > 0 && <p className="mut" style={{ margin: "4px 0 0" }}>Gastou {Math.round(gastoV / tetoV * 100)}% do orçamento no dia {dia} de {dim}.</p>}
    </div>
    <Agenda d={d} emMaos={t.emMaos} faltas={Object.fromEntries(r.aReceber.map(x => [x.id, x.falta]))} />
    {!aberto && <p className="mut" style={{ margin: "8px 2px 0" }}>Toque num número pra ver de onde vem.</p>}

    {aberto === "maos" && <><h2>Dinheiro em mãos · {brl(t.emMaos)}</h2><Saldos d={d} reload={reload} /></>}

    {aberto === "receber" && <><h2>A receber · {brl(t.aReceber)}</h2><div className="card">
      {r.aReceber.length ? r.aReceber.map(x => { const rd = d.rendas.find(y => y.id === x.id), nome = rd?.nome ?? "Renda"; return <div className="row" key={x.id}>
        <span>{nome}<br /><span className="mut" style={{ fontSize: 13 }}>{x.id === loc?.id ? `rendeu + complemento: ${brl(x.recebido)} de ${brl(x.esperado)}` : `entrou ${brl(x.recebido)} de ${brl(x.esperado)}`}{rd?.dia ? ` · cai dia ${rd.dia}` : " · sem data"}</span></span>
        <b className="num" style={{ color: x.falta ? "var(--ok)" : "var(--mut)" }}>{x.falta ? brl(x.falta) : "Recebido"}</b></div>; })
        : <p className="mut">Nenhuma renda garantida cadastrada.</p>}
      <p className="mut" style={{ margin: "8px 0 0" }}>Só entra aqui renda garantida. Extra e empréstimo só contam quando caem.</p>
    </div></>}

    {aberto === "pagar" && <><h2>Dívidas a pagar · {brl(t.aPagar)}</h2><div className="card">
      <div className="row"><b>Dívidas e parcelas</b><b className="num">{brl(t.dividas)}</b></div>
      {r.dividas.length ? r.dividas.map(x => <div className="row" key={x.compromissoId} style={{ paddingLeft: 12 }}>
        <span>{x.credor}{x.descricao ? ` · ${x.descricao}` : ""}<br /><span className="mut" style={{ fontSize: 13 }}>{x.tipo === "parcelado" ? "Parcelado" : x.tipo === "fiado" ? "Fiado" : x.tipo === "emprestimo" ? "Empréstimo" : x.tipo === "acordo" ? "Acordo" : "Pessoa"} · {x.meses.map((m, i) => x.vencs[i] ? "vence " + dm(x.vencs[i]!) : mLabel(m) + " (sem data)").join(", ")}</span></span>
        <span style={{ textAlign: "right" }}><b className="num">{brl(x.valor)}</b>{x.atrasada && <><br /><span className="over" style={{ fontSize: 12 }}>atrasada</span></>}</span>
      </div>) : <p className="mut" style={{ paddingLeft: 12 }}>Nada vencendo.</p>}
      <div className="row"><b>Contas fixas e poupança</b><b className="num">{brl(t.fixos)}</b></div>
      {r.fixos.length ? r.fixos.map(x => <div className="row" key={x.id} style={{ paddingLeft: 12 }}>
        <span>{nomeGrupo(d, x.id)}{x.pago > 0 && <><br /><span className="mut" style={{ fontSize: 13 }}>pagou {brl(x.pago)} de {brl(x.teto)}</span></>}</span>
        <b className="num">{brl(x.falta)}</b></div>) : <p className="mut" style={{ paddingLeft: 12 }}>Tudo pago.</p>}
      <p className="mut" style={{ margin: "8px 0 0" }}>Pagar dívida: aba Dívidas. Marcar conta fixa: lá embaixo.</p>
    </div></>}

    {aberto === "orcamento" && <><h2>Orçamento restante · {brl(t.orcamento)}</h2>{grupos}
      <p className="mut" style={{ margin: "6px 2px 0" }}>É o que ainda dá pra gastar dentro dos tetos. Grupo estourado conta zero, não desconta dos outros.</p></>}
  </>;
}

// ---------- próximas datas: o que entra e o que vence ----------
function Agenda({ d, emMaos, faltas }: { d: Data; emMaos: number; faltas: Record<string, number> }) {
  const h = hoje(), f = new Date(+h.slice(0, 4), +h.slice(5, 7) - 1, +h.slice(8, 10) + 45);
  const ate = `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}-${String(f.getDate()).padStart(2, "0")}`;
  const rendas = d.rendas.filter(x => x.ativo && x.garantida);
  const fixas = d.grupos.filter(g => g.fixo || g.poupanca);
  const { itens, aperto } = C.agenda({
    hoje: h, ate, emMaos, movs: d.movs, comps: d.comps, ps: d.ps,
    rendas: rendas.map(x => ({ id: x.id, nome: x.nome.split(" (")[0], dia: x.dia ?? null, valor: (m: string) => valorRenda(d, x, m), faltaAtual: faltas[x.id] ?? 0 })),
    fixas: fixas.map(g => ({ id: g.id, nome: g.nome, dia: g.dia ?? null, teto: (m: string) => tetoEm(d.tetos, g.id, m) })),
  });
  const semDia = rendas.filter(x => valorRenda(d, x, curM()) > 0 && !x.dia);
  const fixasSemDia = fixas.filter(g => !g.dia && tetoEm(d.tetos, g.id, curM()) > 0);
  if (!itens.length && !semDia.length && !fixasSemDia.length) return null;
  return <>
    <h2>Próximas datas</h2>
    {aperto && <div className="alert">{aperto.atrasada || aperto.data <= h ? "Hoje já não dá" : `Em ${dm(aperto.data)} não vai dar`} pra pagar {aperto.nome}: faltam {brl(-aperto.saldo!)}.</div>}
    <div className="card">
      {itens.map(i => <div className="row" key={i.id}>
        <span><b className="num">{i.semData ? "sem data" : dm(i.data)}</b> · {i.nome}
          {i.atrasada && <span className="over" style={{ fontSize: 12, marginLeft: 6 }}>{i.tipo === "entra" ? "não entrou ainda" : "atrasada"}</span>}<br />
          <span className="mut" style={{ fontSize: 13 }}>{i.saldo === null ? "não conta até entrar" : "fica com " + brl(i.saldo)}</span></span>
        <b className="num" style={{ color: i.tipo === "entra" ? "var(--ok)" : "var(--bad)" }}>{i.tipo === "entra" ? "+" : "−"}{brl(i.valor)}</b>
      </div>)}
      {semDia.length > 0 && <p className="mut" style={{ margin: "8px 0 0" }}>Sem dia de recebimento, fora desta conta: {semDia.map(x => x.nome.split(" (")[0]).join(", ")}. Coloca o dia em Orçamento.</p>}
      {fixasSemDia.length > 0 && <p className="mut" style={{ margin: "8px 0 0" }}>Contas fixas sem dia de vencimento, fora desta conta: {fixasSemDia.map(g => g.nome).join(", ")}. Coloca o dia em Orçamento.</p>}
      <p className="mut" style={{ margin: "8px 0 0" }}>Próximos 45 dias: renda garantida, dívidas e contas fixas. Mercado, gasolina e outros gastos do dia a dia não estão descontados aqui.</p>
    </div>
  </>;
}

function GruposLista({ vars, frac, atual }: { vars: { g: any; teto: number; gasto: number; resta: number; estourou: boolean; ritmo: boolean }[]; frac: number; atual?: boolean }) {
  return <div className="card">
    {vars.filter(s => s.teto > 0 || s.gasto > 0).map(s => {
      const c = s.estourou ? "var(--bad)" : s.ritmo && atual ? "var(--esc)" : "var(--ok)";
      const pct = s.teto ? Math.min(100, s.gasto / s.teto * 100) : 100;
      return <div key={s.g.id} style={{ padding: "10px 0", borderBottom: "1px solid var(--line)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 600 }}><span>{s.g.nome}</span>
          <span className="num" style={{ color: s.estourou ? "var(--bad)" : undefined }}>{s.estourou ? "Estourou " + brl(-s.resta) : "Resta " + brl(s.resta)}</span></div>
        <div className="bar"><i style={{ width: pct + "%", background: c }} />{atual && <u style={{ left: frac * 100 + "%" }} />}</div>
        <div className="mut" style={{ fontSize: 13 }}>{brl(s.gasto)} de {brl(s.teto)}</div>
      </div>;
    })}
  </div>;
}

// ---------- garantia da locação ----------
const ITENS_LOC = ["Betoneira", "Martelete", "Andaime", "Outro"];
function Garantia({ d, reload, mes }: { d: Data; reload: () => void; mes: string }) {
  const loc = locacaoDe(d), seg = seguroDe(d), cm = curM();
  const [hist, setHist] = useState(false), [aberto, setAberto] = useState(false), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  const [valor, setValor] = useState(""), [data, setData] = useState(hoje()), [devolver, setDevolver] = useState(""), [conta, setConta] = useState("");
  if (!loc) return null;
  const entradas = d.movs.filter(x => x.tipo === "renda" && x.renda_id === loc.id && x.mes === mes);
  const rendeuEm = (m: string) => d.movs.filter(x => x.tipo === "renda" && x.renda_id === loc.id && x.mes === m).reduce((a, x) => a + x.valor, 0);
  const rendeu = rendeuEm(mes), usado = C.seguroUsado(mes, d.movs, d.comps), disp = C.seguroDisponivel(seg, mes, rendeu, usado);
  const deve = d.comps.filter(c => c.seguro).reduce((a, c) => a + C.restanteCompromisso(c, d.ps, d.movs), 0);
  const porItem: Record<string, number> = {};
  entradas.forEach(x => { const k = ITENS_LOC.find(i => (x.descricao ?? "").toLowerCase().startsWith(i.toLowerCase())) ?? "Outro"; porItem[k] = (porItem[k] ?? 0) + x.valor; });
  const meses = Array.from({ length: 6 }, (_, i) => somaMes(mes, -i));
  async function usar() {
    const v = cents(valor);
    if (!(v > 0)) { setMsg("Coloca quanto vai usar."); return; }
    if (v > disp) { setMsg(`O seguro cobre até ${brl(disp)} em ${mLabel(mes)}.`); return; }
    if (!data || data.slice(0, 7) !== mes || data > hoje()) { setMsg(`A data tem que ser de ${mLabel(mes)}, até hoje.`); return; }
    if (!devolver || devolver <= data) { setMsg("Coloca a data combinada pra devolver, depois do dia do uso."); return; }
    if (!conta) { setMsg("Escolhe em qual conta entrou."); return; }
    setBusy(true);
    const { data: c, error } = await sb.from("compromissos").insert({ household_id: d.hh, tipo: "emprestimo", seguro: true, credor: "Rodrigo", descricao: `Seguro da locação ${mLabel(mes)}`, total: v, criado_por: d.uid }).select("id").single();
    if (error || !c) { setBusy(false); setMsg("Não salvou: " + (error?.message ?? "")); return; }
    let e = (await sb.from("parcelas").insert(C.gerarParcelas(v, 1, devolver).map(p => ({ household_id: d.hh, compromisso_id: c.id, ...p })))).error;
    if (!e) e = (await sb.from("movimentos").insert({ household_id: d.hh, tipo: "emprestimo", conta_id: conta, valor: v, data, compromisso_id: c.id, descricao: "Seguro da locação", criado_por: d.uid })).error;
    if (e) await sb.from("compromissos").delete().eq("id", c.id);
    setBusy(false);
    if (e) { setMsg("Não salvou: " + e.message); return; }
    setAberto(false); setMsg(`${brl(v)} do seguro lançado. Virou dívida com o Rodrigo pra ${dm(devolver)}.`); reload();
  }
  return <>
    <h2>Locação e seguro · {mLabel(mes)}</h2>
    <div className="card">
      <div className="row"><span>Rendeu de locação</span><b className="num">{brl(rendeu)}</b></div>
      {Object.entries(porItem).map(([k, v]) => <div className="row" key={k} style={{ paddingLeft: 12 }}><span className="mut">{k}</span><span className="num mut">{brl(v)}</span></div>)}
      {seg && mes < seg.desde ? <p className="mut" style={{ margin: "8px 0 0" }}>O seguro de {brl(seg.limite)} começa em {mLabel(seg.desde)}.</p> : seg && <>
        <div className="row"><span>Seguro usado</span><b className="num">{brl(usado)}</b></div>
        <div className="row"><span><b>Seguro disponível</b><br /><span className="mut" style={{ fontSize: 13 }}>{brl(seg.limite)} menos o que a locação rendeu e o que já usou</span></span><b className="num" style={{ color: "var(--esc)" }}>{brl(disp)}</b></div>
        {mes === cm && disp > 0 && !aberto && <button className="btn sm" style={{ marginTop: 8 }} onClick={() => { setAberto(true); setMsg(""); setConta(d.contas.length === 1 ? d.contas[0].id : ""); setData(hoje()); }}>Usar o seguro</button>}
        {aberto && mes === cm && <div style={{ display: "grid", gap: 10, paddingTop: 10 }}>
          <label className="mut">Quanto precisa (até {brl(disp)})<input inputMode="decimal" placeholder="0,00" value={valor} onChange={e => setValor(e.target.value)} /></label>
          <div className="grid2"><label className="mut">Entrou em<CampoData value={data} onChange={setData} /></label><label className="mut">Devolver até<CampoData value={devolver} onChange={setDevolver} /></label></div>
          <p className="mut" style={{ margin: 0 }}>Em qual conta</p>
          <div className="chips">{d.contas.map(c => <button type="button" key={c.id} className={"chip" + (conta === c.id ? " on" : "")} style={ESTILO("var(--pou)")} onClick={() => setConta(c.id)}>{c.nome}</button>)}</div>
          <div style={{ display: "flex", gap: 8 }}><button className="btn sm pri" disabled={busy} onClick={usar}>Usar e virar dívida</button><button className="btn sm" onClick={() => setAberto(false)}>Cancelar</button></div>
        </div>}
        <p className="mut" style={{ margin: "8px 0 0" }}>Só pra gasto dentro do orçamento, e só se precisar. O que usar vira dívida com o Rodrigo.</p></>}
      {deve > 0 && <div className="row"><b>Seguro a devolver</b><b className="num" style={{ color: "var(--bad)" }}>{brl(deve)}</b></div>}
      {msg && <p className="msg">{msg}</p>}
      {entradas.length > 0 && <details style={{ marginTop: 8 }}><summary className="mut">Ver cada entrada de locação ({entradas.length})</summary>
        {entradas.map(x => <div className="row" key={x.id}><span><span className="mut">{dm(x.data)}</span> {x.descricao || "Locação"}</span><span className="num">{brl(x.valor)}</span></div>)}</details>}
      <button className="btn sm" style={{ marginTop: 8 }} onClick={() => setHist(!hist)}>{hist ? "Esconder histórico" : "Histórico"}</button>
      {hist && <div className="scroll" style={{ marginTop: 8 }}><table>
        <thead><tr><th>Mês</th><th>Locação rendeu</th><th>Seguro usado</th></tr></thead>
        <tbody>{meses.map(m => <tr key={m}><td>{mLabel(m)}</td><td>{brl(rendeuEm(m))}</td><td>{brl(C.seguroUsado(m, d.movs, d.comps))}</td></tr>)}</tbody>
      </table></div>}
    </div>
  </>;
}

// ---------- saldos e ajuste ----------
function Saldos({ d, reload }: { d: Data; reload: () => void }) {
  const [aj, setAj] = useState<string | null>(null), [val, setVal] = useState("");
  const [nova, setNova] = useState(false), [nome, setNome] = useState(""), [saldo, setSaldo] = useState(""), [msg, setMsg] = useState("");
  const [rem, setRem] = useState<string | null>(null), [msgRem, setMsgRem] = useState("");
  // Conta sem nenhum movimento some de vez; com movimento só é arquivada (o histórico e os pagamentos já feitos ficam intactos).
  const usos = (id: string) => d.movs.filter(m => m.conta_id === id || m.conta_destino_id === id).length;
  async function remover(c: C.Conta) {
    const n = usos(c.id);
    const { error } = n === 0 ? await sb.from("contas").delete().eq("id", c.id) : await sb.from("contas").update({ arquivada: true }).eq("id", c.id);
    if (error) { setMsgRem("Não deu: " + error.message); return; }
    setRem(null); setMsgRem(""); reload();
  }
  return (
    <div className="card" style={{ marginTop: 14 }}>
      <span className="mut">Onde está o dinheiro</span>
      {d.contas.map(c => { const s = C.saldoConta(c, d.movs); return <Fragment key={c.id}><div className="row">
        <span>{c.nome}</span>
        {aj === c.id
          ? <span style={{ display: "flex", gap: 6, alignItems: "center" }}><input inputMode="decimal" style={{ width: 110 }} value={val} onChange={e => setVal(e.target.value)} placeholder="saldo real" aria-label={"Saldo real em " + c.nome} autoFocus />
            <button className="btn sm ok" onClick={async () => {
              const dif = cents(val) - s; setAj(null);
              if (dif !== 0) await sb.from("movimentos").insert({ household_id: d.hh, tipo: "ajuste", conta_id: c.id, valor: dif, data: hoje(), descricao: "Ajuste de saldo", criado_por: d.uid });
              reload();
            }}>Salvar</button><button className="btn sm" onClick={() => setAj(null)} aria-label="Cancelar">×</button></span>
          : <span style={{ display: "flex", gap: 8, alignItems: "center" }}><b className="num" style={{ color: s < 0 ? "var(--bad)" : undefined }}>{brl(s)}</b>
            <button className="btn sm" onClick={() => { setAj(c.id); setVal(toInput(s)); }} aria-label={"Ajustar " + c.nome}>Ajustar</button>
            <button className="btn sm" onClick={() => { setRem(rem === c.id ? null : c.id); setMsgRem(""); }} aria-label={"Remover " + c.nome}>×</button></span>}
      </div>
      {rem === c.id && <div style={{ padding: "6px 0 10px", borderBottom: "1px solid var(--line)" }}>
        {d.contas.length <= 1 ? <p className="mut" style={{ margin: 0 }}>Não dá pra remover a única conta. Cria a nova antes.</p> : <>
          <p style={{ margin: "0 0 8px" }}>{usos(c.id) === 0 ? `Apagar ${c.nome} de vez?` : `Tirar ${c.nome} da lista? Os lançamentos antigos continuam no histórico.`}
            {s !== 0 && <b style={{ color: "var(--bad)" }}> Hoje ela tem {brl(s)}, e esse valor sai do “Dinheiro em mãos”. Se o dinheiro foi pra outra conta, faz a transferência antes.</b>}</p>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn sm pri" onClick={() => remover(c)}>{usos(c.id) === 0 ? "Apagar" : "Remover"}</button>
            <button className="btn sm" onClick={() => setRem(null)}>Cancelar</button></div></>}
      </div>}</Fragment>; })}
      {msgRem && <p className="msg">{msgRem}</p>}
      {nova ? <form style={{ display: "grid", gap: 8, paddingTop: 10 }} onSubmit={async e => {
        e.preventDefault(); if (!nome.trim()) { setMsg("Dá um nome (ex.: Nubank, C6, cofrinho)."); return; }
        const { error } = await sb.from("contas").insert({ household_id: d.hh, nome: nome.trim(), tipo: /carteira|dinheiro|cofr/i.test(nome) ? "carteira" : "banco", saldo_inicial: cents(saldo), saldo_desde: hoje(), ordem: d.contas.length + 1 });
        if (error) { setMsg("Não salvou: " + error.message); return; }
        setNova(false); setNome(""); setSaldo(""); setMsg(""); reload();
      }}>
        <div className="grid2"><input placeholder="Nome (ex.: Nubank, C6)" value={nome} onChange={e => setNome(e.target.value)} maxLength={30} autoFocus />
          <input inputMode="decimal" placeholder="Quanto tem hoje" value={saldo} onChange={e => setSaldo(e.target.value)} /></div>
        <div style={{ display: "flex", gap: 8 }}><button className="btn sm pri">Adicionar</button><button type="button" className="btn sm" onClick={() => setNova(false)}>Cancelar</button></div>
        <p className="msg">{msg}</p>
      </form> : <button className="btn sm" style={{ marginTop: 8 }} onClick={() => setNova(true)}>+ Outro lugar (Nubank, C6, cofrinho…)</button>}
    </div>
  );
}

// ---------- lançar ----------
function Lancar({ d, reload }: { d: Data; reload: () => void }) {
  const [modo, setModo] = useState<Modo>("gasto");
  const [valor, setValor] = useState(""), [desc, setDesc] = useState(""), [data, setData] = useState(hoje());
  const [grupo, setGrupo] = useState<string | null>(null);
  const [como, setComo] = useState<string>(d.contas.find(c => c.nome === "Banco")?.id ?? d.contas[0]?.id ?? ""); // id da conta | "parcelado" | "fiado"
  const [nParc, setNParc] = useState(2), [primeiro, setPrimeiro] = useState(hoje()), [credor, setCredor] = useState(""), [outro, setOutro] = useState("");
  const [tipoEnt, setTipoEnt] = useState<string>(d.rendas.find(r => r.garantida)?.id ?? "extra"); // renda id | "extra" | "emprestimo"
  const [conta, setConta] = useState<string>(d.contas.find(c => c.nome === "Banco")?.id ?? d.contas[0]?.id ?? "");
  const [destino, setDestino] = useState<string>(d.contas.find(c => c.nome === "Carteira")?.id ?? "");
  const [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  const grupos = d.grupos.filter(g => !g.poupanca);
  const cred = credor === "__o" ? outro.trim() : credor;

  async function criarCompromisso(tipo: string, total: number, n: number, venc1: string, extra: Record<string, unknown>) {
    const { data: c, error } = await sb.from("compromissos").insert({ household_id: d.hh, tipo, total, criado_por: d.uid, ...extra }).select("id").single();
    if (error || !c) return error ?? new Error("sem id");
    const rows = C.gerarParcelas(total, n, venc1).map(p => ({ household_id: d.hh, compromisso_id: c.id, ...p }));
    const r = await sb.from("parcelas").insert(rows);
    return r.error;
  }

  async function enviar() {
    const v = cents(valor);
    if (!(v > 0)) return "Coloca o valor.";
    if (!data) return "Coloca a data (dd/mm/aaaa).";
    if (!primeiro && (modo === "gasto" ? como === "parcelado" || como === "fiado" : modo === "entrada" && tipoEnt === "emprestimo")) return "Coloca a data de vencimento (dd/mm/aaaa).";
    const base = { household_id: d.hh, data, descricao: desc.trim() || null, criado_por: d.uid };
    if (modo === "gasto") {
      if (!grupo) return "Escolhe o grupo.";
      if (como === "parcelado") {
        if (nParc < 2) return "Parcelado precisa de 2 parcelas ou mais.";
        const e = await criarCompromisso("parcelado", v, nParc, primeiro, { credor: cred || "Compra parcelada", descricao: desc.trim() || null, grupo_id: grupo });
        return e ? "Não salvou: " + e.message : `Parcelado em ${nParc}x de ${brl(Math.floor(v / nParc))}, a partir de ${dm(primeiro)}.`;
      }
      if (como === "fiado") {
        if (!cred) return "Pra quem ele ficou devendo?";
        const e = await criarCompromisso("fiado", v, 1, primeiro, { credor: cred, descricao: desc.trim() || nomeGrupo(d, grupo), grupo_id: grupo });
        return e ? "Não salvou: " + e.message : `Gasto lançado e dívida de ${brl(v)} com ${cred} para ${dm(primeiro)}.`;
      }
      const { error } = await sb.from("movimentos").insert({ ...base, tipo: "gasto", conta_id: como, valor: v, grupo_id: grupo });
      return error ? "Não salvou: " + error.message : `Lançado: ${brl(v)} em ${nomeGrupo(d, grupo)}.`;
    }
    if (modo === "entrada") {
      if (tipoEnt === "emprestimo") {
        if (!cred) return "Quem emprestou?";
        const { data: c, error } = await sb.from("compromissos").insert({ household_id: d.hh, tipo: "emprestimo", credor: cred, descricao: desc.trim() || "Empréstimo", total: v, criado_por: d.uid }).select("id").single();
        if (error || !c) return "Não salvou: " + (error?.message ?? "");
        await sb.from("parcelas").insert(C.gerarParcelas(v, nParc, primeiro).map(p => ({ household_id: d.hh, compromisso_id: c.id, ...p })));
        const r = await sb.from("movimentos").insert({ ...base, tipo: "emprestimo", conta_id: conta, valor: v, compromisso_id: c.id });
        return r.error ? "Não salvou: " + r.error.message : `Entrada de ${brl(v)} e dívida com ${cred} em ${nParc}x.`;
      }
      const isRenda = tipoEnt !== "extra";
      const { error } = await sb.from("movimentos").insert({ ...base, tipo: isRenda ? "renda" : "extra", conta_id: conta, valor: v, renda_id: isRenda ? tipoEnt : null });
      return error ? "Não salvou: " + error.message : `Entrada de ${brl(v)} lançada.` + (isRenda ? "" : " Pela regra do acordo, extra vai pra dívida ou poupança.");
    }
    if (conta === destino) return "Escolhe contas diferentes.";
    const { error } = await sb.from("movimentos").insert({ ...base, tipo: "transferencia", conta_id: conta, conta_destino_id: destino, valor: v });
    return error ? "Não salvou: " + error.message : `Transferido ${brl(v)}: ${nomeConta(d, conta)} → ${nomeConta(d, destino)}.`;
  }

  const Chips = ({ items, val, set, c }: { items: [string, string][]; val: string | null; set: (v: string) => void; c?: string }) =>
    <div className="chips">{items.map(([k, l]) => <button type="button" key={k} className={"chip" + (val === k ? " on" : "")} style={c ? ESTILO(c) : undefined} onClick={() => set(k)}>{l}</button>)}</div>;
  const CredorPicker = () => <>
    {Chips({ items: [...credores(d).map(c => [c, c] as [string, string]), ["__o", "+ Outro"]], val: credor, set: setCredor, c: "var(--oth)" })}
    {credor === "__o" && <input placeholder="Nome" value={outro} onChange={e => setOutro(e.target.value)} maxLength={40} />}
  </>;

  return (
    <form className="card entry" onSubmit={async e => {
      e.preventDefault(); setBusy(true); setMsg("");
      const r = await enviar(); setBusy(false); setMsg(r);
      if (!/^(Coloca|Escolhe|Pra quem|Quem|Parcelado precisa|Não salvou)/.test(r)) { setValor(""); setDesc(""); setGrupo(null); setCredor(""); setOutro(""); reload(); }
    }}>
      {Chips({ items: [["gasto", "Gasto"], ["entrada", "Entrada"], ["transf", "Transferência"]], val: modo, set: v => { setModo(v as Modo); setMsg(""); }, c: "var(--ink)" })}
      <div className="big" style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 26, fontWeight: 800 }}>R$
        <input inputMode="decimal" placeholder="0,00" value={valor} onChange={e => setValor(e.target.value)} aria-label="Valor" /></div>

      {modo === "gasto" && <>
        <div className="chips">{grupos.map(g => <button type="button" key={g.id} className={"chip" + (grupo === g.id ? " on" : "")}
          style={ESTILO(g.tipo === "essencial" ? "var(--ok)" : "var(--esc)")} onClick={() => setGrupo(grupo === g.id ? null : g.id)}>{g.nome.split(" (")[0].split(":")[0]}</button>)}</div>
        <p className="mut" style={{ margin: 0 }}>Como pagou</p>
        {Chips({ items: [...d.contas.map(c => [c.id, c.nome] as [string, string]), ["parcelado", "Parcelado"], ["fiado", "Fiado / adiantado"]], val: como, set: setComo, c: "var(--pou)" })}
        {como === "parcelado" && <>
          <div className="grid2"><label className="mut">Parcelas<input type="number" min={2} max={48} value={nParc} onChange={e => setNParc(Math.max(2, +e.target.value || 2))} /></label>
            <label className="mut">1ª vence em<CampoData value={primeiro} onChange={setPrimeiro} /></label></div>
          <input placeholder="Loja ou cartão (opcional)" value={credor === "__o" ? "" : credor} onChange={e => setCredor(e.target.value)} maxLength={40} />
          <p className="mut" style={{ margin: 0 }}>Cada parcela conta no teto do grupo no mês dela.</p>
        </>}
        {como === "fiado" && <>
          <p className="mut" style={{ margin: 0 }}>Quem pagou por ele (vira dívida)</p>{CredorPicker()}
          <label className="mut">Vence em<CampoData value={primeiro} onChange={setPrimeiro} /></label>
        </>}
      </>}

      {modo === "entrada" && <>
        {Chips({ items: [...d.rendas.filter(r => r.ativo).map(r => [r.id, r.nome.split(" (")[0]] as [string, string]), ["extra", "Extra / presente"], ["emprestimo", "Empréstimo recebido"]], val: tipoEnt, set: setTipoEnt, c: "var(--ok)" })}
        {tipoEnt === locacaoDe(d)?.id && <div className="chips">{ITENS_LOC.map(i => <button type="button" key={i} className={"chip" + (desc.startsWith(i) ? " on" : "")} style={ESTILO("var(--esc)")} onClick={() => setDesc(i === "Outro" ? "" : i)}>{i}</button>)}</div>}
        {tipoEnt === "emprestimo" && <>
          <p className="mut" style={{ margin: 0 }}>Quem emprestou (vira dívida)</p>{CredorPicker()}
          <div className="grid2"><label className="mut">Parcelas<input type="number" min={1} max={48} value={nParc} onChange={e => setNParc(Math.max(1, +e.target.value || 1))} /></label>
            <label className="mut">1ª vence em<CampoData value={primeiro} onChange={setPrimeiro} /></label></div>
        </>}
        <p className="mut" style={{ margin: 0 }}>Entrou em</p>
        {Chips({ items: d.contas.map(c => [c.id, c.nome] as [string, string]), val: conta, set: setConta, c: "var(--pou)" })}
      </>}

      {modo === "transf" && <>
        <p className="mut" style={{ margin: 0 }}>De</p>{Chips({ items: d.contas.map(c => [c.id, c.nome] as [string, string]), val: conta, set: setConta, c: "var(--pou)" })}
        <p className="mut" style={{ margin: 0 }}>Para</p>{Chips({ items: d.contas.map(c => [c.id, c.nome] as [string, string]), val: destino, set: setDestino, c: "var(--pou)" })}
      </>}

      <div className="grid2" style={{ gridTemplateColumns: "1fr 150px" }}>
        <input placeholder="O que foi (opcional)" value={desc} onChange={e => setDesc(e.target.value)} maxLength={80} />
        <CampoData value={data} onChange={setData} label="Data" />
      </div>
      <button className="btn pri" disabled={busy}>{modo === "gasto" ? "Lançar gasto" : modo === "entrada" ? "Lançar entrada" : "Transferir"}</button>
      <p className="msg">{msg}</p>
    </form>
  );
}

// ---------- conta fixa ----------
function FixoRow({ d, reload, s, mes }: { d: Data; reload: () => void; s: { g: any; teto: number; gasto: number }; mes: string }) {
  const falta = Math.max(0, s.teto - s.gasto), venc = s.g.dia ? C.diaNoMes(mes, s.g.dia) : null, poup = !!s.g.poupanca;
  const [aberto, setAberto] = useState(false), [valor, setValor] = useState(""), [data, setData] = useState(""), [conta, setConta] = useState("");
  const [msg, setMsg] = useState(""), [busy, setBusy] = useState(false), [apagar, setApagar] = useState<string | null>(null);
  const pagos = d.movs.filter(m => m.tipo === "gasto" && m.grupo_id === s.g.id && m.mes === mes).sort((a, b) => a.data.localeCompare(b.data));
  const abrir = () => { setValor(toInput(falta)); setData(mes === curM() ? hoje() : venc ?? C.diaNoMes(mes, 31)); setConta(d.contas.length === 1 ? d.contas[0].id : ""); setMsg(""); setAberto(true); };
  async function salvar() {
    const v = cents(valor);
    if (!(v > 0)) { setMsg("Coloca o valor."); return; }
    if (!data) { setMsg("Coloca a data (dd/mm/aaaa)."); return; }
    if (data > hoje()) { setMsg("Essa data ainda não chegou. Lança quando pagar."); return; }
    if (!conta) { setMsg("Escolhe de qual conta saiu."); return; }
    setBusy(true);
    const { error } = await sb.from("movimentos").insert({ household_id: d.hh, tipo: "gasto", conta_id: conta, valor: v, grupo_id: s.g.id, data, descricao: s.g.nome, criado_por: d.uid });
    setBusy(false);
    if (error) { setMsg("Não salvou: " + error.message); return; }
    setAberto(false); reload();
  }
  return <div style={{ borderBottom: "1px solid var(--line)" }}>
    <div className="row" style={{ borderBottom: 0 }}>
      <span><b>{s.g.nome}</b><br /><span className="mut">{brl(s.teto)} por mês · {venc ? `${poup ? "guardar em" : "vence em"} ${dm(venc)}` : "sem data"}</span>
        {venc && venc < hoje() && falta > 0 && <><br /><span className="over" style={{ fontSize: 12 }}>atrasada</span></>}</span>
      <span style={{ textAlign: "right", flexShrink: 0 }}>
        {s.gasto > 0 && <b className="num" style={{ color: "var(--ok)", display: "block" }}>{poup ? "Guardado" : "Pago"} {brl(s.gasto)}</b>}
        {falta > 0 && !aberto && <button className="btn sm" onClick={abrir}>{s.gasto > 0 ? `Falta ${brl(falta)}` : poup ? "Marcar guardado" : "Marcar pago"}</button>}
      </span>
    </div>
    {pagos.map(m => <div key={m.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, paddingBottom: 8 }}>
      <span className="mut" style={{ fontSize: 13 }}>{poup ? "Guardado" : "Pago"} em {dm(m.data)} · {brl(m.valor)}{nomeConta(d, m.conta_id) ? ` · ${nomeConta(d, m.conta_id)}` : ""}</span>
      <button className={"btn sm" + (apagar === m.id ? " pri" : "")} style={{ flexShrink: 0 }} onClick={async () => {
        if (apagar !== m.id) { setApagar(m.id); setTimeout(() => setApagar(null), 4000); return; }
        const { error } = await sb.from("movimentos").delete().eq("id", m.id);
        setApagar(null); if (error) setMsg("Não deu: " + error.message); else reload();
      }}>{apagar === m.id ? "Apagar pagamento?" : "Desfazer"}</button>
    </div>)}
    {aberto && <div style={{ display: "grid", gap: 10, paddingBottom: 14 }}>
      <div className="grid2">
        <label className="mut">Valor<input inputMode="decimal" value={valor} onChange={e => setValor(e.target.value)} /></label>
        <label className="mut">{poup ? "Guardou em" : "Pagou em"}<CampoData value={data} onChange={setData} /></label>
      </div>
      <p className="mut" style={{ margin: 0 }}>Saiu de</p>
      <div className="chips">{d.contas.map(c => <button type="button" key={c.id} className={"chip" + (conta === c.id ? " on" : "")} style={ESTILO("var(--pou)")} onClick={() => setConta(c.id)}>{c.nome}</button>)}</div>
      {data && data.slice(0, 7) !== mes && <p className="mut" style={{ margin: 0 }}>Atenção: por essa data, o pagamento conta em {mLabel(data.slice(0, 7))}, não em {mLabel(mes)}.</p>}
      <div style={{ display: "flex", gap: 8 }}><button className="btn sm pri" disabled={busy} onClick={salvar}>Salvar</button><button className="btn sm" onClick={() => setAberto(false)}>Cancelar</button></div>
    </div>}
    {msg && <p className="msg">{msg}</p>}
  </div>;
}

function NovaContaFixa({ d, reload }: { d: Data; reload: () => void }) {
  const [aberto, setAberto] = useState(false), [nome, setNome] = useState(""), [valor, setValor] = useState(""), [dia, setDia] = useState(""), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  if (!aberto) return <button className="btn" style={{ marginTop: 10, width: "100%" }} onClick={() => setAberto(true)}>+ Nova conta fixa</button>;
  return <form className="card entry" style={{ marginTop: 10 }} onSubmit={async e => {
    e.preventDefault();
    const n = nome.trim(), v = cents(valor), dd = dia.trim() ? Math.round(+dia) : null;
    if (!n) { setMsg("Dá um nome pra conta."); return; }
    if (d.grupos.some(g => g.nome.toLowerCase() === n.toLowerCase())) { setMsg("Já existe um grupo com esse nome."); return; }
    if (!(v > 0)) { setMsg("Coloca o valor por mês."); return; }
    if (dd !== null && !(dd >= 1 && dd <= 31)) { setMsg("O dia vai de 1 a 31."); return; }
    setBusy(true); setMsg("");
    const ordem = Math.max(0, ...d.gruposTodos.map(g => Number(g.ordem) || 0)) + 1;
    const { data: g, error } = await sb.from("grupos").insert({ household_id: d.hh, nome: n, tipo: "essencial", fixo: true, poupanca: false, dia: dd, ordem }).select("id").single();
    if (error || !g) { setBusy(false); setMsg("Não salvou: " + (error?.message ?? "")); return; }
    const t = await sb.from("tetos").insert({ grupo_id: g.id, desde: curM(), valor: v });
    if (t.error) { await sb.from("grupos").delete().eq("id", g.id); setBusy(false); setMsg("Não salvou: " + t.error.message); return; }
    setBusy(false); setNome(""); setValor(""); setDia(""); setAberto(false); reload();
  }}>
    <input placeholder="Nome (ex.: Internet)" value={nome} onChange={e => setNome(e.target.value)} maxLength={40} autoFocus aria-label="Nome da conta fixa" />
    <div className="grid2">
      <label className="mut">Valor por mês<input inputMode="decimal" placeholder="0,00" value={valor} onChange={e => setValor(e.target.value)} /></label>
      <label className="mut">Vence no dia<input type="number" inputMode="numeric" min={1} max={31} placeholder="1 a 31" value={dia} onChange={e => setDia(e.target.value)} /></label>
    </div>
    <p className="mut" style={{ margin: 0, fontSize: 13 }}>Repete todo mês. Pra mudar ou remover depois, vai em Orçamento.</p>
    <div style={{ display: "flex", gap: 8 }}><button className="btn pri" disabled={busy}>Adicionar</button><button type="button" className="btn" onClick={() => setAberto(false)}>Cancelar</button></div>
    <p className="msg">{msg}</p>
  </form>;
}
