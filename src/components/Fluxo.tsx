"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import * as C from "@/lib/caixa";
import { somaMes } from "@/lib/engine";
import { type Data, brl, brlK, curM, mLabel, dm, gruposTeto, rendaGarantida, nomeGrupo, nomeConta } from "@/lib/ui";
import { Quitacao } from "./Dividas";

type Preset = "atras12" | "atras6" | "frente6" | "frente12" | "ate28" | "livre";
const PRESETS: [Preset, string][] = [["atras12", "12m atrás"], ["atras6", "6m atrás"], ["frente6", "6m à frente"], ["frente12", "12m à frente"], ["ate28", "Até dez/28"], ["livre", "Escolher"]];

export default function Fluxo({ d }: { d: Data }) {
  const cm = curM();
  const [preset, setPreset] = useState<Preset>("frente6");
  const [de, setDe] = useState(somaMes(cm, -3)), [ate, setAte] = useState(somaMes(cm, 6));
  const [inicio, fim] = preset === "atras12" ? [somaMes(cm, -11), cm] : preset === "atras6" ? [somaMes(cm, -5), cm]
    : preset === "frente6" ? [cm, somaMes(cm, 5)] : preset === "frente12" ? [cm, somaMes(cm, 11)] : preset === "ate28" ? [cm, "2028-12"] : [de <= ate ? de : ate, de <= ate ? ate : de];
  const [sel, setSel] = useState(cm);
  const linhas = useMemo(() => C.fluxoCaixa({
    inicio, fim, mesAtual: cm, contas: d.contas, movs: d.movs, comps: d.comps, ps: d.ps,
    grupos: gruposTeto(d, cm), rendaGarantida: rendaGarantida(d),
  }), [d, inicio, fim, cm]);
  const L = linhas.find(l => l.mes === sel) ?? linhas[0];
  const opcoesMes = Array.from({ length: 49 }, (_, i) => somaMes(cm, i - 24));
  const negativo = linhas.find(l => !l.real && l.acumulado < 0);

  return (
    <>
      <p className="mut" style={{ margin: 0 }}>Dinheiro em mãos no fim de {mLabel(L.mes)}{L.real ? "" : L.atual ? " (previsto)" : " (projeção)"}</p>
      <h1 className="num" style={{ color: L.acumulado < 0 ? "var(--bad)" : "var(--ok)" }}>{brl(L.acumulado)}</h1>
      <Quitacao d={d} />
      {negativo && <div className="alert">Em {mLabel(negativo.mes)} o dinheiro acaba ({brl(negativo.acumulado)}), mesmo seguindo o orçamento.</div>}

      <div className="chips" style={{ marginTop: 12 }}>{PRESETS.map(([k, l]) =>
        <button key={k} className={"chip" + (preset === k ? " on" : "")} style={{ ["--c" as any]: "var(--ink)" }} onClick={() => { setPreset(k); setSel(cm); }}>{l}</button>)}</div>
      {preset === "livre" && <div className="grid2" style={{ marginTop: 8 }}>
        <label className="mut">De<select value={de} onChange={e => setDe(e.target.value)}>{opcoesMes.map(k => <option key={k} value={k}>{mLabel(k)}</option>)}</select></label>
        <label className="mut">Até<select value={ate} onChange={e => setAte(e.target.value)}>{opcoesMes.map(k => <option key={k} value={k}>{mLabel(k)}</option>)}</select></label>
      </div>}

      <Grafico linhas={linhas} sel={L.mes} onSel={setSel} />
      <div className="leg">
        <span style={{ ["--c" as any]: "var(--ok)" }}>Sobra do mês</span><span style={{ ["--c" as any]: "var(--bad)" }}>Faltou no mês</span>
        <span style={{ ["--c" as any]: "var(--pou)" }}>Em mãos no fim do mês</span><span className="mut">claro = projeção · toque num mês</span>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 18 }}>
        <button className="btn sm" disabled={L.mes <= linhas[0].mes} onClick={() => setSel(somaMes(L.mes, -1))} aria-label="Mês anterior">‹</button>
        <select value={L.mes} onChange={e => setSel(e.target.value)} style={{ width: "auto", fontWeight: 700 }}>{linhas.map(l => <option key={l.mes} value={l.mes}>{mLabel(l.mes)}</option>)}</select>
        <button className="btn sm" disabled={L.mes >= linhas[linhas.length - 1].mes} onClick={() => setSel(somaMes(L.mes, 1))} aria-label="Próximo mês">›</button>
        <span className="mut">{L.real ? "real" : L.atual ? "real + o que falta" : "projeção"}</span>
      </div>
      <div className="card" style={{ marginTop: 10 }}>
        <div className="row"><span>Entrou</span><b className="num" style={{ color: "var(--ok)" }}>{brl(L.entradas)}</b></div>
        <div className="row"><span>Saiu</span><b className="num" style={{ color: "var(--bad)" }}>{brl(L.saidas)}</b></div>
        <div className="row"><span>Sobra do mês</span><b className="num" style={{ color: L.saldo < 0 ? "var(--bad)" : undefined }}>{brl(L.saldo)}</b></div>
        <div className="row"><span>Em mãos no fim</span><b className="num">{brl(L.acumulado)}</b></div>
        <div className="row"><span>Dívidas a pagar no mês</span><b className="num">{brl(L.aPagar)}</b></div>
      </div>
      <Detalhe d={d} L={L} />

      <h2>Mês a mês</h2>
      <div className="scroll card" style={{ padding: 0 }}><table>
        <thead><tr><th>Mês</th><th>Entrou</th><th>Saiu</th><th>Sobra</th><th>Em mãos</th><th>A pagar</th></tr></thead>
        <tbody>{linhas.map(l => <tr key={l.mes} onClick={() => setSel(l.mes)} style={{ cursor: "pointer", opacity: l.real || l.atual ? 1 : .75, fontWeight: l.mes === L.mes ? 800 : undefined }}>
          <td>{mLabel(l.mes)}{l.real ? "" : l.atual ? " •" : " ↗"}</td><td>{brl(l.entradas)}</td><td>{brl(l.saidas)}</td>
          <td className={l.saldo < 0 ? "over" : ""}>{brl(l.saldo)}</td><td className={l.acumulado < 0 ? "over" : ""}>{brl(l.acumulado)}</td><td>{brl(l.aPagar)}</td></tr>)}</tbody>
      </table></div>
      <p className="mut">↗ = projeção se ele mantiver o orçamento: entra a renda garantida, saem os tetos cheios e as dívidas que vencem. Freela e extras não entram na projeção.</p>
    </>
  );
}

function Detalhe({ d, L }: { d: Data; L: C.LinhaCaixa }) {
  const movs = d.movs.filter(m => m.mes === L.mes);
  const parcelas = d.ps.filter(p => p.mes === L.mes && C.restanteParcela(p, d.movs) > 0);
  if (!L.real && !L.atual) return parcelas.length ? <>
    <h2>Dívidas que vencem em {mLabel(L.mes)}</h2>
    <div className="card">{parcelas.map(p => { const c = d.comps.find(x => x.id === p.compromisso_id); return <div className="row" key={p.id}>
      <span>{c?.credor}<br /><span className="mut" style={{ fontSize: 13 }}>{c?.descricao ?? ""} {p.numero > 1 || (d.ps.filter(x => x.compromisso_id === p.compromisso_id).length > 1) ? `· parcela ${p.numero}` : ""}</span></span>
      <b className="num">{brl(C.restanteParcela(p, d.movs))}</b></div>; })}</div></> : null;
  return <>
    <h2>Extrato de {mLabel(L.mes)}</h2>
    <div className="card">{movs.length ? movs.map(m => {
      const entra = ["renda", "extra", "emprestimo"].includes(m.tipo) || (m.tipo === "ajuste" && m.valor > 0);
      const transf = m.tipo === "transferencia";
      return <div className="row" key={m.id}><span><span className="mut">{dm(m.data)}</span> {m.descricao || (m.tipo === "gasto" ? nomeGrupo(d, m.grupo_id) : transf ? "Transferência" : m.tipo)}
        <br /><span className="mut" style={{ fontSize: 13 }}>{transf ? `${nomeConta(d, m.conta_id)} → ${nomeConta(d, m.conta_destino_id)}` : nomeConta(d, m.conta_id)}</span></span>
        <b className="num" style={{ color: entra ? "var(--ok)" : undefined }}>{transf ? "" : entra ? "+" : "−"}{brl(Math.abs(m.valor))}</b></div>;
    }) : <p className="mut">Sem movimentos.</p>}</div>
  </>;
}

function Grafico({ linhas, sel, onSel }: { linhas: C.LinhaCaixa[]; sel: string; onSel: (m: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(340);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth || 340)); ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const S = linhas.find(l => l.mes === sel) ?? linhas[0];
  const W = w - 12, H = 260, pad = { l: 8, r: 8, t: 22, b: 26 };
  const vals = linhas.flatMap(l => [l.saldo, l.acumulado, 0]);
  const mx = Math.max(...vals), mn = Math.min(...vals), rng = mx - mn || 1;
  const y = (v: number) => pad.t + (mx - v) / rng * (H - pad.t - pad.b);
  const cw = (W - pad.l - pad.r) / linhas.length, bw = Math.max(4, Math.min(34, cw * 0.6));
  const step = cw >= 34 ? 1 : cw >= 17 ? 2 : cw >= 9 ? 3 : 6;
  const cx = (i: number) => pad.l + cw * i + cw / 2;
  const pts = linhas.map((l, i) => `${cx(i)},${y(l.acumulado)}`).join(" ");
  return <div ref={ref} className="card" style={{ marginTop: 12, padding: 6 }}>
    <div style={{ display: "flex", flexWrap: "wrap", gap: "2px 14px", padding: "4px 6px 0", fontSize: 14 }}>
      <b>{mLabel(S.mes)}{S.real ? "" : S.atual ? " (previsto)" : " (projeção)"}</b>
      <span>Sobra <b className="num" style={{ color: S.saldo < 0 ? "var(--bad)" : "var(--ok)" }}>{brl(S.saldo)}</b></span>
      <span>Em mãos <b className="num">{brl(S.acumulado)}</b></span>
    </div>
    <svg width={W} height={H} role="img" aria-label="Sobra de cada mês e dinheiro em mãos">
      <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} stroke="var(--ink)" strokeOpacity=".4" />
      {linhas.map((l, i) => {
        const op = l.real ? 1 : l.atual ? .85 : .5, top = Math.min(y(l.saldo), y(0)), h = Math.max(2, Math.abs(y(l.saldo) - y(0)));
        const show = cw >= 30 || l.mes === sel;
        return <g key={l.mes} onClick={() => onSel(l.mes)} style={{ cursor: "pointer" }}>
          <rect x={cx(i) - cw / 2} y={0} width={cw} height={H} fill={l.mes === sel ? "var(--line)" : "transparent"} opacity=".55" />
          <rect x={cx(i) - bw / 2} y={top} width={bw} height={h} rx="3" fill={l.saldo < 0 ? "var(--bad)" : "var(--ok)"} opacity={op} />
          {show && <text x={cx(i)} y={l.saldo < 0 ? top + h + 12 : top - 4} textAnchor="middle" fontSize="10" fill="var(--mut)">{brlK(l.saldo)}</text>}
          {(i % step === 0 || l.mes === sel) && <text x={cx(i)} y={H - 8} textAnchor="middle" fontSize="11" fill={l.mes === sel ? "var(--ink)" : "var(--mut)"} fontWeight={l.mes === sel ? 700 : 400}>{mLabel(l.mes).slice(0, 3)}</text>}
        </g>;
      })}
      <polyline points={pts} fill="none" stroke="var(--pou)" strokeWidth="2.5" strokeLinejoin="round" />
      {linhas.map((l, i) => <circle key={l.mes} cx={cx(i)} cy={y(l.acumulado)} r={l.mes === sel ? 5 : 3} fill={l.acumulado < 0 ? "var(--bad)" : "var(--pou)"} onClick={() => onSel(l.mes)} />)}
      {[0, linhas.length - 1].concat(linhas.findIndex(l => l.mes === sel)).filter((v, k, a) => v >= 0 && a.indexOf(v) === k).map(i =>
        <text key={"v" + i} x={Math.min(Math.max(cx(i), 28), W - 28)} y={y(linhas[i].acumulado) - 8} textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--pou)">{brlK(linhas[i].acumulado)}</text>)}
    </svg>
  </div>;
}
