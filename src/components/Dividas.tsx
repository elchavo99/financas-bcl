"use client";
import { useState } from "react";
import { sb } from "@/lib/sb";
import CampoData from "@/components/CampoData";
import * as C from "@/lib/caixa";
import { type Data, brl, cents, curM, hoje, mLabel, dm, toInput, credores, nomeGrupo, gruposTeto, rendaGarantida } from "@/lib/ui";

const TIPO: Record<string, string> = { acordo: "Acordo", pessoa: "Dívida", parcelado: "Compra parcelada", fiado: "Fiado / adiantado", emprestimo: "Empréstimo recebido" };

export default function Dividas({ d, reload }: { d: Data; reload: () => void }) {
  const cm = curM();
  const abertos = d.comps.filter(c => C.restanteCompromisso(c, d.ps, d.movs) > 0);
  const quitados = d.comps.filter(c => C.restanteCompromisso(c, d.ps, d.movs) === 0);
  const total = abertos.reduce((a, c) => a + C.restanteCompromisso(c, d.ps, d.movs), 0);
  const porCredor: Record<string, number> = {};
  abertos.forEach(c => porCredor[c.credor] = (porCredor[c.credor] ?? 0) + C.restanteCompromisso(c, d.ps, d.movs));
  const venceMes = C.aPagarNoMes(d.ps, d.movs, cm, cm);
  return (
    <>
      <p className="mut" style={{ margin: 0 }}>Deve no total</p>
      <h1 className="num">{brl(total)}</h1>
      <p style={{ margin: 0, fontWeight: 600 }}>{venceMes ? `${brl(venceMes)} vencem em ${mLabel(cm)} (com atrasadas).` : `Nada vencendo em ${mLabel(cm)}.`}</p>
      <Quitacao d={d} />
      <div className="chips" style={{ marginTop: 10 }}>{Object.entries(porCredor).sort((a, b) => b[1] - a[1]).map(([c, v]) =>
        <span key={c} className="card" style={{ padding: "6px 12px", borderLeft: "4px solid var(--oth)" }}>{c} <b className="num">{brl(v)}</b></span>)}</div>
      <NovaDivida d={d} reload={reload} />
      {abertos.map(c => <Compromisso key={c.id} d={d} c={c} reload={reload} />)}
      {!abertos.length && <p className="mut">Nenhuma dívida em aberto.</p>}
      {quitados.length > 0 && <details style={{ marginTop: 20 }}><summary className="mut">Quitadas ({quitados.length})</summary>
        {quitados.map(c => <Compromisso key={c.id} d={d} c={c} reload={reload} />)}</details>}
      <p className="mut" style={{ marginTop: 16 }}>Pra antecipar, é só pagar uma parcela de um mês futuro. Pagamento parcial: troque o valor antes de confirmar.</p>
    </>
  );
}

function NovaDivida({ d, reload }: { d: Data; reload: () => void }) {
  const [aberto, setAberto] = useState(false);
  const [cred, setCred] = useState(""), [outro, setOutro] = useState(""), [valor, setValor] = useState(""), [n, setN] = useState(1), [venc, setVenc] = useState(hoje()), [ehAcordo, setEhAcordo] = useState(false), [desc, setDesc] = useState(""), [msg, setMsg] = useState("");
  if (!aberto) return <button className="btn" style={{ marginTop: 14, width: "100%" }} onClick={() => setAberto(true)}>+ Nova dívida</button>;
  const nomes = credores(d), temAcordo = d.comps.some(c => c.tipo === "acordo" && C.restanteCompromisso(c, d.ps, d.movs) > 0);
  const acordo = ehAcordo && cred === "Rodrigo" && !temAcordo;
  return <form className="card entry" onSubmit={async e => {
    e.preventDefault();
    const c = cred === "__o" ? outro.trim() : cred, v = cents(valor);
    if (!c) { setMsg("Pra quem ele deve?"); return; }
    if (!(v > 0)) { setMsg("Coloca o valor."); return; }
    if (!venc) { setMsg("Coloca a data de vencimento (dd/mm/aaaa)."); return; }
    const { data: comp, error } = await sb.from("compromissos").insert({ household_id: d.hh, tipo: acordo ? "acordo" : "pessoa", credor: c, descricao: desc.trim() || null, total: v, criado_por: d.uid }).select("id").single();
    if (error || !comp) { setMsg("Não salvou: " + (error?.message ?? "")); return; }
    const r = await sb.from("parcelas").insert(C.gerarParcelas(v, n, venc).map(p => ({ household_id: d.hh, compromisso_id: comp.id, ...p })));
    if (r.error) { await sb.from("compromissos").delete().eq("id", comp.id); setMsg("Não salvou: " + r.error.message); return; }
    setValor(""); setDesc(""); setCred(""); setOutro(""); setN(1); setEhAcordo(false); setMsg(""); setAberto(false); reload();
  }}>
    <div className="chips">
      {nomes.map(x => <button type="button" key={x} className={"chip" + (cred === x ? " on" : "")} style={{ ["--c" as any]: "var(--oth)" }} onClick={() => setCred(x)}>{x}</button>)}
      <button type="button" className={"chip" + (cred === "__o" ? " on" : "")} style={{ ["--c" as any]: "var(--oth)" }} onClick={() => setCred("__o")}>+ Outro</button>
    </div>
    {cred === "__o" && <input placeholder="Nome" value={outro} onChange={e => setOutro(e.target.value)} maxLength={40} />}
    {cred === "Rodrigo" && !temAcordo && <label style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={ehAcordo} onChange={e => setEhAcordo(e.target.checked)} style={{ width: 20, height: 20, minHeight: 0 }} />É o acordo (a parcela desconta da sobra planejada)</label>}
    <div className="big" style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 26, fontWeight: 800 }}>R$
      <input inputMode="decimal" placeholder="0,00" value={valor} onChange={e => setValor(e.target.value)} aria-label="Valor total" /></div>
    <div className="grid2">
      <label className="mut">Parcelas<input type="number" min={1} max={48} value={n} onChange={e => setN(Math.max(1, +e.target.value || 1))} /></label>
      <label className="mut">{n > 1 ? "1ª vence em" : "Vence em"}<CampoData value={venc} onChange={setVenc} /></label>
    </div>
    <input placeholder="O que é (opcional)" value={desc} onChange={e => setDesc(e.target.value)} maxLength={80} />
    <div style={{ display: "flex", gap: 8 }}><button className="btn pri">Lançar dívida</button><button type="button" className="btn" onClick={() => setAberto(false)}>Cancelar</button></div>
    <p className="msg">{msg}</p>
  </form>;
}

function Compromisso({ d, c, reload }: { d: Data; c: C.Compromisso; reload: () => void }) {
  const cm = curM();
  const ps = d.ps.filter(p => p.compromisso_id === c.id).sort((a, b) => a.numero - b.numero);
  const resta = C.restanteCompromisso(c, d.ps, d.movs);
  const [abrir, setAbrir] = useState(c.tipo !== "acordo" || resta > 0);
  const [pagando, setPagando] = useState<string | null>(null), [val, setVal] = useState(""), [conta, setConta] = useState(d.contas.find(x => x.nome === "Banco")?.id ?? d.contas[0]?.id ?? "");
  const [sure, setSure] = useState(false);
  const [mudando, setMudando] = useState<string | null>(null), [novaData, setNovaData] = useState(""), [erro, setErro] = useState("");
  const temPagamento = ps.some(p => C.pagoParcela(p, d.movs) > 0);
  const pagos = (p: C.Parcela) => d.movs.filter(m => m.tipo === "pagamento" && m.parcela_id === p.id);
  return <div className="card" style={{ marginTop: 14 }}>
    <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "flex-start" }}>
      <span><b style={{ fontSize: 17 }}>{c.credor}</b><br /><span className="mut">{TIPO[c.tipo]}{c.descricao ? " · " + c.descricao : ""}{c.grupo_id ? " · " + nomeGrupo(d, c.grupo_id) : ""}</span></span>
      <span style={{ textAlign: "right" }}><b className="num">{brl(resta)}</b><br /><span className="mut num">de {brl(c.total)}</span></span>
    </div>
    <div className="bar"><i style={{ width: (1 - resta / c.total) * 100 + "%", background: "var(--ok)" }} /></div>
    {ps.length > 3 && <button className="btn sm" style={{ marginTop: 8 }} onClick={() => setAbrir(!abrir)}>{abrir ? "Esconder parcelas" : `Ver ${ps.length} parcelas`}</button>}
    {(abrir || ps.length <= 3) && ps.map(p => {
      const r = C.restanteParcela(p, d.movs), pago = p.valor - r, pg = pagos(p);
      const antec = r === 0 && pg.length > 0 && pg.every(m => m.mes < p.mes), atras = C.atrasada(p, hoje());
      const st = r === 0 ? (antec ? "antecipada" : "paga") : pago > 0 ? `parcial · falta ${brl(r)}` : atras ? "atrasada" : "";
      return <div key={p.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--line)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <span><b>{ps.length > 1 ? `${p.numero}/${ps.length} · ` : ""}{p.vence ? dm(p.vence) : `${mLabel(p.mes)} (sem data)`}</b> <span className="num">{brl(p.valor)}</span>
            {st && <span style={{ fontSize: 13, fontWeight: 700, marginLeft: 6, color: r === 0 ? "var(--ok)" : atras ? "var(--bad)" : "var(--esc)" }}>{st}</span>}
            {pg.length > 0 && <><br /><span className="mut" style={{ fontSize: 13 }}>{pg.map(m => `${brl(m.valor)} em ${dm(m.data)}`).join(" · ")}</span></>}</span>
          {r > 0 && pagando !== p.id && <span style={{ display: "flex", gap: 6, flexShrink: 0 }}>
            <button className="btn sm" onClick={() => { setMudando(mudando === p.id ? null : p.id); setNovaData(p.vence ?? p.mes + "-01"); setErro(""); }}>Data</button><button className="btn sm" onClick={() => { setPagando(p.id); setVal(toInput(r)); setSure(false); }}>{p.mes > cm ? "Antecipar" : "Pagar"}</button></span>}
        </div>
        {mudando === p.id && <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
          <CampoData value={novaData} onChange={setNovaData} label="Novo vencimento" />
          <button className="btn sm ok" onClick={async () => {
            if (!novaData) { setErro("Data inválida. Use dd/mm/aaaa."); return; }
            const { error } = await sb.from("parcelas").update({ vence: novaData, mes: novaData.slice(0, 7) }).eq("id", p.id);
            if (error) { setErro("Não salvou: " + error.message); return; }
            setMudando(null); reload();
          }}>Salvar</button></div>}
        {mudando === p.id && erro && <p className="msg">{erro}</p>}
        {pagando === p.id && <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>R$<input inputMode="decimal" value={val} onChange={e => { setVal(e.target.value); setSure(false); }} aria-label="Valor pago" /></div>
          <div className="chips">{d.contas.map(x => <button type="button" key={x.id} className={"chip" + (conta === x.id ? " on" : "")} style={{ ["--c" as any]: "var(--pou)" }} onClick={() => setConta(x.id)}>{x.nome}</button>)}</div>
          <div style={{ display: "flex", gap: 8 }}>
            <button className={"btn sm" + (sure ? " ok" : "")} onClick={async () => {
              const v = cents(val); if (!(v > 0)) return;
              if (!sure) { setSure(true); return; }
              await sb.from("movimentos").insert({ household_id: d.hh, tipo: "pagamento", conta_id: conta, valor: Math.min(v, r), data: hoje(), parcela_id: p.id, descricao: `Pagamento ${c.credor}`, criado_por: d.uid });
              setPagando(null); reload();
            }}>{sure ? `Confirmar ${brl(Math.min(cents(val), r))}` : "Pagar"}</button>
            <button className="btn sm" onClick={() => setPagando(null)}>Cancelar</button></div>
          {cents(val) < r && cents(val) > 0 && <p className="mut" style={{ margin: 0 }}>Pagamento parcial: fica {brl(r - cents(val))} em aberto.</p>}
        </div>}
      </div>;
    })}
    {(c.tipo !== "acordo" || !temPagamento) && <button className={"btn sm" + (sure && !pagando ? " pri" : "")} style={{ marginTop: 10 }} onClick={async () => {
      if (!(sure && !pagando)) { setSure(true); setPagando(null); setTimeout(() => setSure(false), 4000); return; }
      await sb.from("compromissos").delete().eq("id", c.id); reload();
    }}>{sure && !pagando ? "Apagar dívida e parcelas?" : "Apagar dívida"}</button>}
  </div>;
}

export function Quitacao({ d }: { d: Data }) {
  const cm = curM();
  const q = C.previsaoQuitacao({ mesAtual: cm, contas: d.contas, movs: d.movs, comps: d.comps, ps: d.ps, grupos: gruposTeto(d, cm), rendaGarantida: m => rendaGarantida(d, m) });
  if (!q.pelasParcelas) return <div className="card" style={{ marginTop: 12 }}><b style={{ color: "var(--ok)" }}>Sem dívidas em aberto.</b></div>;
  return <div className="card" style={{ marginTop: 12 }}>
    <div className="row"><span>Livre das dívidas pagando só as parcelas</span><b>{mLabel(q.pelasParcelas)}</b></div>
    {q.comSobra && q.comSobra < q.pelasParcelas && <div className="row"><span>Se usar a sobra de cada mês para antecipar</span><b style={{ color: "var(--ok)" }}>{mLabel(q.comSobra)}</b></div>}
    {q.porCredor.map(x => <div className="row" key={x.credor} style={{ paddingLeft: 12 }}><span className="mut">{x.credor} · {brl(x.resta)}</span><span className="mut">última parcela {mLabel(x.ultimo)}</span></div>)}
    <p className="mut" style={{ margin: "6px 0 0" }}>Estimativa: supõe que ele gasta exatamente o orçamento e recebe a renda garantida todo mês.</p>
  </div>;
}
