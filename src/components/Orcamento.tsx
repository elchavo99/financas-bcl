"use client";
import { useState } from "react";
import { sb } from "@/lib/sb";
import * as C from "@/lib/caixa";
import { type Data, brl, cents, curM, hoje, mLabel, toInput, tetoEm, rendaGarantida } from "@/lib/ui";

export default function Orcamento({ d, reload }: { d: Data; reload: () => void }) {
  const cm = curM();
  const [msg, setMsg] = useState("");
  const done = (e: any) => { setMsg(e?.message ? "Não salvou: " + e.message : "Salvo."); reload(); };
  const money = (v: number, onSave: (c: number) => void) =>
    <input key={v} type="text" inputMode="decimal" defaultValue={toInput(v)} style={{ width: 110, textAlign: "right" }}
      onBlur={e => { const c = cents(e.target.value); if (c !== v) onSave(c); }} />;
  const tetoTotal = d.grupos.reduce((a, g) => a + tetoEm(d.tetos, g.id, cm), 0);
  const acordo = d.comps.find(c => c.tipo === "acordo");
  const parcAcordo = acordo ? d.ps.filter(p => p.compromisso_id === acordo.id && p.mes === cm).reduce((a, p) => a + p.valor, 0) : 0;
  const saldo = rendaGarantida(d) - tetoTotal - parcAcordo;
  const [nova, setNova] = useState(""), [novaTipo, setNovaTipo] = useState("banco"), [novaSaldo, setNovaSaldo] = useState("");
  return (
    <>
      <p className="mut" style={{ margin: 0 }}>Sobra planejada em {mLabel(cm)} (renda garantida − tetos − parcela do acordo)</p>
      <h1 className="num" style={{ color: saldo < 0 ? "var(--bad)" : "var(--ok)" }}>{brl(saldo)}</h1>
      <p className="msg">{msg}</p>

      <h2>Renda esperada por mês</h2>
      <div className="card">{d.rendas.map(r => <div className="row" key={r.id}>
        <span><b>{r.nome}</b><br /><button className="chip" style={{ minHeight: 28, fontSize: 12, ["--c" as any]: r.garantida ? "var(--ok)" : "var(--mut)" }}
          onClick={async () => done((await sb.from("rendas").update({ garantida: !r.garantida }).eq("id", r.id)).error)}>{r.garantida ? "Paga as contas" : "Fora do orçamento"}</button></span>
        {money(Number(r.valor), async c => done((await sb.from("rendas").update({ valor: c }).eq("id", r.id)).error))}
      </div>)}</div>
      <p className="mut">O que entrou de verdade se lança em Hoje → Entrada.</p>

      <h2>Tetos por grupo (valem a partir de {mLabel(cm)})</h2>
      <div className="card">{d.grupos.map(g => <div className="row" key={g.id}>
        <span><b>{g.nome}</b><br /><span className="mut" style={{ fontSize: 13 }}>{g.poupanca ? "poupança" : g.tipo}{g.fixo && !g.poupanca ? " · fixo" : ""}</span></span>
        {money(tetoEm(d.tetos, g.id, cm), async c => done((await sb.from("tetos").upsert({ grupo_id: g.id, desde: cm, valor: c })).error))}
      </div>)}
        <div className="row"><b>Total</b><b className="num">{brl(tetoTotal)}</b></div>
      </div>

      <h2>Contas</h2>
      <div className="card">
        {d.contas.map(c => <div className="row" key={c.id}><span>{c.nome}</span><b className="num">{brl(C.saldoConta(c, d.movs))}</b></div>)}
        <form style={{ display: "grid", gap: 8, paddingTop: 10 }} onSubmit={async e => {
          e.preventDefault(); if (!nova.trim()) return;
          done((await sb.from("contas").insert({ household_id: d.hh, nome: nova.trim(), tipo: novaTipo, saldo_inicial: cents(novaSaldo), saldo_desde: hoje(), ordem: d.contas.length + 1 })).error);
          setNova(""); setNovaSaldo("");
        }}>
          <div className="grid2"><input placeholder="Nova conta (ex.: Nubank)" value={nova} onChange={e => setNova(e.target.value)} maxLength={30} />
            <input inputMode="decimal" placeholder="Saldo hoje" value={novaSaldo} onChange={e => setNovaSaldo(e.target.value)} /></div>
          <div className="chips">{[["banco", "Banco"], ["carteira", "Dinheiro vivo"]].map(([k, l]) =>
            <button type="button" key={k} className={"chip" + (novaTipo === k ? " on" : "")} style={{ ["--c" as any]: "var(--pou)" }} onClick={() => setNovaTipo(k)}>{l}</button>)}</div>
          <button className="btn">Adicionar conta</button>
        </form>
      </div>

      {acordo && <><h2>Acordo com o Rodrigo</h2>
        <div className="card"><div className="row"><span>Falta devolver</span><b className="num">{brl(C.restanteCompromisso(acordo, d.ps, d.movs))}</b></div>
          <div className="row"><span>Parcela de {mLabel(cm)}</span><b className="num">{brl(parcAcordo)}</b></div>
          <p className="mut" style={{ margin: 0 }}>Pagar ou antecipar na aba Dívidas.</p></div></>}

      <h2>Regras do acordo</h2>
      <ol className="card" style={{ paddingLeft: 32 }}>
        <li>Só a renda garantida paga as contas. Freela e extras vão pra dívida.</li>
        <li>Nenhum grupo passa do teto. Estourou, tira de outro (lazer primeiro).</li>
        <li>No dia do salário: primeiro a parcela e a poupança.</li>
        <li>Locação acima de R$ 2.000 antecipa a dívida.</li>
        <li>Sobra do mês vai pra dívida ou poupança.</li>
        <li>Cartão de crédito guardado nos 3 primeiros meses.</li>
        <li>Fechamento mensal de 15 min: previsto x realizado.</li>
      </ol>

      <h2>Trocar minha senha</h2>
      <form className="card entry" style={{ border: 0 }} onSubmit={async e => {
        e.preventDefault();
        const f = e.currentTarget;
        const s = (f.elements.namedItem("nova") as HTMLInputElement).value;
        if (s.length < 8) { setMsg("A senha precisa de pelo menos 8 caracteres."); return; }
        const { error } = await sb.auth.updateUser({ password: s });
        setMsg(error ? "Não trocou: " + error.message : "Senha trocada."); f.reset();
      }}>
        <input name="nova" type="password" placeholder="nova senha (mín. 8)" autoComplete="new-password" />
        <button className="btn">Trocar senha</button>
      </form>
    </>
  );
}
