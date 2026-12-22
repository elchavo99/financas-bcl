"use client";
import { useState, type ReactNode } from "react";
import { sb } from "@/lib/sb";
import { somaMes } from "@/lib/engine";
import CampoDia from "@/components/CampoDia";
import * as C from "@/lib/caixa";
import { type Data, type Row, brl, cents, curM, hoje, mLabel, toInput, tetoEm, rendaGarantida, valorRenda } from "@/lib/ui";

export default function Orcamento({ d, reload }: { d: Data; reload: () => void }) {
  const cm = curM();
  const [msg, setMsg] = useState("");
  const done = (e: any) => { setMsg(e?.message ? "Não salvou: " + e.message : "Salvo."); reload(); };
  const money = (v: number, onSave: (c: number) => void) =>
    <input key={v} type="text" inputMode="decimal" defaultValue={toInput(v)} style={{ width: 110, textAlign: "right" }}
      onBlur={e => { const c = cents(e.target.value); if (c !== v) onSave(c); }} />;
  const tetoTotal = d.grupos.reduce((a, g) => a + tetoEm(d.tetos, g.id, cm), 0);
  const acordos = d.comps.filter(c => c.tipo === "acordo"), acordo = acordos.find(c => C.restanteCompromisso(c, d.ps, d.movs) > 0) ?? acordos[0];
  const parcAcordo = acordo ? d.ps.filter(p => p.compromisso_id === acordo.id && p.mes === cm).reduce((a, p) => a + p.valor, 0) : 0;
  const saldo = rendaGarantida(d, cm) - tetoTotal - parcAcordo;
  const [nova, setNova] = useState(""), [novaTipo, setNovaTipo] = useState("banco"), [novaSaldo, setNovaSaldo] = useState("");
  return (
    <>
      <p className="mut" style={{ margin: 0 }}>Sobra planejada em {mLabel(cm)} (renda garantida − tetos − parcela do acordo)</p>
      <h1 className="num" style={{ color: saldo < 0 ? "var(--bad)" : "var(--ok)" }}>{brl(saldo)}</h1>
      <p className="msg">{msg}</p>

      <h2>Renda esperada por mês</h2>
      <div className="card">{d.rendas.filter(r => r.ativo).map(r => <div className="row" key={r.id}>
        <span><b>{r.nome}</b><br /><button className="chip" style={{ minHeight: 28, fontSize: 12, ["--c" as any]: r.garantida ? "var(--ok)" : "var(--mut)" }}
          onClick={async () => done((await sb.from("rendas").update({ garantida: !r.garantida }).eq("id", r.id)).error)}>{r.garantida ? "Paga as contas" : "Fora do orçamento"}</button>{" "}
          <button className={"chip" + (r.variavel ? " on" : "")} aria-pressed={!!r.variavel} style={{ minHeight: 28, fontSize: 12, ["--c" as any]: "var(--pou)" }} onClick={async () => {
            if (!r.variavel && !d.rendasMes.some(x => x.renda_id === r.id && x.mes === cm)) {
              const { error } = await sb.from("rendas_mes").upsert({ renda_id: r.id, mes: cm, valor: Number(r.valor) });
              if (error) { done(error); return; }
            }
            done((await sb.from("rendas").update({ variavel: !r.variavel }).eq("id", r.id)).error);
          }}>Varia todo mês</button>
          {r.variavel && <><br /><span className="mut" style={{ fontSize: 13 }}>valor só de {mLabel(cm)}; os outros meses se colocam em Fluxo</span></>}
          <CampoDia texto="Cai no dia" nome={r.nome} dia={r.dia ?? null} onErro={setMsg}
            onSave={async dia => done((await sb.from("rendas").update({ dia }).eq("id", r.id)).error)} /></span>
        {money(valorRenda(d, r, cm), async c => done((r.variavel ? await sb.from("rendas_mes").upsert({ renda_id: r.id, mes: cm, valor: c }) : await sb.from("rendas").update({ valor: c }).eq("id", r.id)).error))}
      </div>)}</div>
      <p className="mut">O que entrou de verdade se lança em Hoje → Entrada.</p>

      <h2>Seguro da locação</h2>
      <div className="card">
        <div className="row"><span><b>Limite por mês</b><br /><span className="mut" style={{ fontSize: 13 }}>cobre o que faltar no orçamento; o que usar vira dívida com o Rodrigo</span></span>
          {money(Number(d.config?.seguro_limite ?? 0), async c => done((await sb.from("config").upsert({ household_id: d.hh, seguro_limite: c, seguro_desde: d.config?.seguro_desde ?? cm })).error))}</div>
        <div className="row"><span>Vale a partir de</span><select value={d.config?.seguro_desde ?? cm} style={{ width: "auto" }} aria-label="Seguro vale a partir de"
          onChange={async e => done((await sb.from("config").upsert({ household_id: d.hh, seguro_desde: e.target.value })).error)}>
          {[...new Set([d.config?.seguro_desde ?? cm, ...Array.from({ length: 13 }, (_, i) => somaMes(cm, i))])].sort().map(k => <option key={k} value={k}>{mLabel(k)}</option>)}</select></div>
      </div>

      <h2>Tetos por grupo (valem a partir de {mLabel(cm)})</h2>
      <div className="card">{d.grupos.map(g => <GrupoRow key={g.id} d={d} g={g} reload={reload} done={done} onErro={setMsg}
        teto={money(tetoEm(d.tetos, g.id, cm), async c => done((await sb.from("tetos").upsert({ grupo_id: g.id, desde: cm, valor: c })).error))} />)}
        <div className="row"><b>Total</b><b className="num">{brl(tetoTotal)}</b></div>
      </div>
      <NovoGrupo d={d} reload={reload} done={done} />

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
        <li>Seguro da locação: só pra gasto dentro do orçamento, só se precisar. O que usar vira dívida com o Rodrigo.</li>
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

// ---------- grupos: renomear, mudar tipo, remover, criar ----------
const TIPOS: [string, string][] = [["essencial", "Essencial"], ["escolha", "Escolha"]];

function GrupoRow({ d, g, reload, done, onErro, teto }: { d: Data; g: Row; reload: () => void; done: (e: any) => void; onErro: (m: string) => void; teto: ReactNode }) {
  const [aberto, setAberto] = useState(false), [nome, setNome] = useState<string>(g.nome), [sure, setSure] = useState(false);
  // Grupo que já tem gasto ou dívida de compra só é arquivado (os meses antigos continuam inteiros); sem uso, apaga de vez.
  const usado = d.movs.some(m => m.grupo_id === g.id) || d.comps.some(c => c.grupo_id === g.id);
  const tetoAtual = tetoEm(d.tetos, g.id, curM());
  const salvar = async (campos: Record<string, unknown>) => { const { error } = await sb.from("grupos").update(campos).eq("id", g.id); done(error); return !error; };
  return <>
    <div className="row">
      <span><b>{g.nome}</b><br /><span className="mut" style={{ fontSize: 13 }}>{g.poupanca ? "poupança" : g.tipo}{g.fixo && !g.poupanca ? " · fixo" : ""}</span>
        {(g.fixo || g.poupanca) && <CampoDia texto={g.poupanca ? "Guardar no dia" : "Vence no dia"} nome={g.nome} dia={g.dia ?? null} onErro={onErro} onSave={dia => { salvar({ dia }); }} />}</span>
      <span style={{ display: "flex", gap: 8, alignItems: "center" }}>{teto}
        <button className="btn sm" aria-label={"Editar grupo " + g.nome} aria-expanded={aberto} onClick={() => { setAberto(!aberto); setSure(false); setNome(g.nome); }}>✎</button></span>
    </div>
    {aberto && <div style={{ display: "grid", gap: 10, padding: "8px 0 14px", borderBottom: "1px solid var(--line)" }}>
      <div style={{ display: "flex", gap: 8 }}>
        <input value={nome} onChange={e => setNome(e.target.value)} maxLength={40} aria-label="Nome do grupo" />
        <button className="btn sm ok" onClick={async () => { const n = nome.trim(); if (!n || n === g.nome) { setAberto(false); return; } if (await salvar({ nome: n })) setAberto(false); }}>Salvar nome</button>
      </div>
      {!g.poupanca && <>
        <div className="chips">{TIPOS.map(([k, l]) => <button type="button" key={k} className={"chip" + (g.tipo === k ? " on" : "")} style={{ ["--c" as any]: k === "essencial" ? "var(--ok)" : "var(--esc)" }} onClick={() => g.tipo !== k && salvar({ tipo: k })}>{l}</button>)}
          <button type="button" className={"chip" + (g.fixo ? " on" : "")} style={{ ["--c" as any]: "var(--pou)" }} onClick={() => salvar({ fixo: !g.fixo })}>Conta fixa</button></div>
        <p className="mut" style={{ margin: 0, fontSize: 13 }}>Conta fixa aparece em “Contas fixas e poupança” na Hoje, com botão de marcar pago. O dia do vencimento fica embaixo do nome do grupo.</p>
        <p className="mut" style={{ margin: 0, fontSize: 13 }}>{usado ? "Remover tira o grupo da lista e do orçamento. Os gastos antigos continuam no Histórico." : "Nunca teve gasto: remover apaga o grupo de vez."}{tetoAtual > 0 ? ` O teto de ${brl(tetoAtual)} sai do orçamento.` : ""}</p>
        <div><button className={"btn sm" + (sure ? " pri" : "")} onClick={async () => {
          if (!sure) { setSure(true); setTimeout(() => setSure(false), 4000); return; }
          const { error } = usado ? await sb.from("grupos").update({ arquivado: true }).eq("id", g.id) : await sb.from("grupos").delete().eq("id", g.id);
          done(error); if (!error) reload();
        }}>{sure ? (usado ? "Tirar da lista?" : "Apagar de vez?") : "Remover grupo"}</button></div>
      </>}
    </div>}
  </>;
}

function NovoGrupo({ d, reload, done }: { d: Data; reload: () => void; done: (e: any) => void }) {
  const [aberto, setAberto] = useState(false), [nome, setNome] = useState(""), [valor, setValor] = useState(""), [tipo, setTipo] = useState("escolha"), [fixo, setFixo] = useState(false), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  if (!aberto) return <button className="btn" style={{ marginTop: 10, width: "100%" }} onClick={() => setAberto(true)}>+ Novo grupo</button>;
  return <form className="card entry" style={{ marginTop: 10 }} onSubmit={async e => {
    e.preventDefault();
    const n = nome.trim(); if (!n) { setMsg("Dá um nome pro grupo."); return; }
    setBusy(true); setMsg("");
    const ordem = Math.max(0, ...d.gruposTodos.map(g => Number(g.ordem) || 0)) + 1;
    const { data: g, error } = await sb.from("grupos").insert({ household_id: d.hh, nome: n, tipo, fixo, poupanca: false, ordem }).select("id").single();
    if (error || !g) { setBusy(false); setMsg("Não salvou: " + (error?.message ?? "")); return; }
    const t = await sb.from("tetos").insert({ grupo_id: g.id, desde: curM(), valor: cents(valor) });
    setBusy(false);
    if (t.error) { setMsg("Grupo criado, mas o teto não salvou: " + t.error.message); reload(); return; }
    setNome(""); setValor(""); setTipo("escolha"); setFixo(false); setAberto(false); done(null); reload();
  }}>
    <input placeholder="Nome do grupo (ex.: Gasolina - Freela)" value={nome} onChange={e => setNome(e.target.value)} maxLength={40} autoFocus />
    <div className="big" style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 22, fontWeight: 800 }}>R$
      <input inputMode="decimal" placeholder="Teto por mês" value={valor} onChange={e => setValor(e.target.value)} aria-label="Teto por mês" /></div>
    <div className="chips">{TIPOS.map(([k, l]) => <button type="button" key={k} className={"chip" + (tipo === k ? " on" : "")} style={{ ["--c" as any]: k === "essencial" ? "var(--ok)" : "var(--esc)" }} onClick={() => setTipo(k)}>{l}</button>)}
      <button type="button" className={"chip" + (fixo ? " on" : "")} style={{ ["--c" as any]: "var(--pou)" }} onClick={() => setFixo(!fixo)}>Conta fixa</button></div>
    <p className="mut" style={{ margin: 0, fontSize: 13 }}>O teto vale de {mLabel(curM())} em diante. Dá pra mudar depois no campo do grupo.</p>
    <div style={{ display: "flex", gap: 8 }}><button className="btn pri" disabled={busy}>Criar grupo</button><button type="button" className="btn" onClick={() => setAberto(false)}>Cancelar</button></div>
    <p className="msg">{msg}</p>
  </form>;
}
