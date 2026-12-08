"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { sb } from "@/lib/sb";
import * as E from "@/lib/engine";

type Row = Record<string, any>;
const NM = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const mLabel = (m: string) => NM[+m.slice(5) - 1] + "/" + m.slice(2, 4);
const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const curM = () => hoje().slice(0, 7);
const brl = (c: number) => (c < 0 ? "−" : "") + "R$ " + (Math.abs(c) / 100).toLocaleString("pt-BR", { minimumFractionDigits: Math.abs(c) % 100 ? 2 : 0, maximumFractionDigits: 2 });
const cents = (t: string) => { t = String(t).trim().replace(/\s|R\$/g, ""); if (t.includes(",")) t = t.replace(/\./g, "").replace(",", "."); const v = parseFloat(t); return isFinite(v) ? Math.round(v * 100) : 0; };

interface Data {
  hh: string; papel: string; rendas: Row[]; grupos: Row[]; tetos: Row[]; lanc: Row[]; contas: Row[];
  receber: Row[]; extras: Row[]; divida: Row | null; saldos: Row | null; config: Row | null; nomes: Record<string, string>;
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    sb.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  if (!ready) return <main><p className="mut">Carregando…</p></main>;
  return session ? <Home session={session} /> : <Login />;
}

function Login() {
  const [email, setEmail] = useState(""), [senha, setSenha] = useState(""), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  return (
    <main>
      <h1 style={{ fontSize: 40, marginTop: 40 }}>Finanças BCL</h1>
      <p className="mut">Entre com seu e-mail e senha.</p>
      <form className="card entry" onSubmit={async e => {
        e.preventDefault(); setBusy(true); setMsg("");
        const { error } = await sb.auth.signInWithPassword({ email: email.trim().toLowerCase(), password: senha });
        setBusy(false); if (error) setMsg(error.message.includes("Invalid") ? "E-mail ou senha errados." : "Não deu: " + error.message);
      }}>
        <input type="email" required placeholder="seu@email.com" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" />
        <input type="password" required placeholder="senha" value={senha} onChange={e => setSenha(e.target.value)} autoComplete="current-password" />
        <button className="btn pri" disabled={busy}>Entrar</button>
        <p className="msg">{msg}</p>
      </form>
    </main>
  );
}

function Home({ session }: { session: Session }) {
  const [d, setD] = useState<Data | null>(null), [err, setErr] = useState("");
  const [tab, setTab] = useState<"hoje" | "dividas" | "futuro" | "historico" | "orcamento">("hoje");

  const load = useCallback(async () => {
    await sb.rpc("aceitar_convites");
    const { data: m } = await sb.from("membros").select("household_id,papel,user_id").eq("user_id", session.user.id).limit(1);
    if (!m?.length) { setErr("Seu e-mail não tem acesso a nenhum orçamento. Peça um convite."); return; }
    const hh = m[0].household_id;
    const q = (t: string) => sb.from(t).select("*").eq("household_id", hh);
    const [r, g, l, c, ar, ex, dv, s, cf] = await Promise.all([
      q("rendas").order("ordem"), q("grupos").eq("arquivado", false).order("ordem"),
      q("lancamentos").order("data", { ascending: false }).limit(2000), q("contas_pagar"),
      q("a_receber"), q("extras_mes"), q("divida_banco").maybeSingle(), q("saldos").maybeSingle(), q("config").maybeSingle(),
    ]);
    const ids = (g.data ?? []).map(x => x.id);
    const t = ids.length ? await sb.from("tetos").select("*").in("grupo_id", ids) : { data: [] };
    const mem = await sb.from("membros").select("user_id,papel").eq("household_id", hh);
    const nomes: Record<string, string> = {};
    (mem.data ?? []).forEach(x => nomes[x.user_id] = x.user_id === session.user.id ? "você" : (x.papel === "dono" ? "Bruno" : "Rodrigo"));
    setD({ hh, papel: m[0].papel, rendas: r.data ?? [], grupos: g.data ?? [], tetos: t.data ?? [], lanc: l.data ?? [], contas: c.data ?? [],
      receber: ar.data ?? [], extras: ex.data ?? [], divida: dv.data, saldos: s.data, config: cf.data, nomes });
  }, [session.user.id]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!d?.hh) return;
    const ch = sb.channel("hh-" + d.hh);
    ["lancamentos", "contas_pagar", "saldos", "grupos", "tetos", "rendas"].forEach(t =>
      ch.on("postgres_changes", { event: "*", schema: "public", table: t }, () => load()));
    ch.subscribe();
    return () => { sb.removeChannel(ch); };
  }, [d?.hh, load]);

  if (err) return <main><p>{err}</p><button className="btn" onClick={() => sb.auth.signOut()}>Sair</button></main>;
  if (!d) return <main><p className="mut">Carregando seus números…</p></main>;
  return (
    <>
      <main>
        {tab === "hoje" && <Hoje d={d} reload={load} uid={session.user.id} />}
        {tab === "dividas" && <Dividas d={d} reload={load} uid={session.user.id} />}
        {tab === "futuro" && <Futuro d={d} />}
        {tab === "historico" && <Historico d={d} />}
        {tab === "orcamento" && <Orcamento d={d} reload={load} />}
      </main>
      <nav className="tabs">
        {([["hoje", "Hoje"], ["dividas", "Dívidas"], ["futuro", "Futuro"], ["historico", "Histórico"], ["orcamento", "Orçamento"]] as const).map(([k, l]) =>
          <button key={k} className={tab === k ? "on" : ""} onClick={() => { setTab(k); scrollTo(0, 0); }}>{l}</button>)}
      </nav>
    </>
  );
}

// ---------- plano a partir do banco ----------
function tetoEm(tetos: Row[], grupoId: string, mes: string) {
  const t = tetos.filter(x => x.grupo_id === grupoId && x.desde <= mes).sort((a, b) => b.desde.localeCompare(a.desde))[0];
  return t ? Number(t.valor) : 0;
}
function plano(d: Data, mes: string): E.Plano {
  return {
    rendas: d.rendas.filter(r => r.ativo).map(r => ({ id: r.id, nome: r.nome, valor: Number(r.valor), garantida: r.garantida })),
    grupos: d.grupos.map(g => ({ id: g.id, nome: g.nome, teto: tetoEm(d.tetos, g.id, mes), tipo: g.tipo, fixo: g.fixo, poupanca: g.poupanca })),
    dividaBanco: { total: Number(d.divida?.total ?? 0), meses: Number(d.divida?.meses ?? 12) },
  };
}
const contasE = (d: Data): E.ContaPagar[] => d.contas.map(c => ({ credor: c.credor, valor: Number(c.valor), mes: c.mes, pago: c.pago }));
const lancE = (d: Data): E.Lancamento[] => d.lanc.map(l => ({ valor: Number(l.valor), grupoId: l.grupo_id, mes: l.mes }));

// ---------- HOJE ----------
function Hoje({ d, reload, uid }: { d: Data; reload: () => void; uid: string }) {
  const cm = curM();
  const [mes, setMes] = useState(cm);
  const [valor, setValor] = useState(""), [grupo, setGrupo] = useState<string | null>(null), [desc, setDesc] = useState(""), [data, setData] = useState(hoje());
  const [msg, setMsg] = useState(""), [busy, setBusy] = useState(false), [sure, setSure] = useState<string | null>(null);
  const p = useMemo(() => plano(d, mes), [d, mes]);
  const L = useMemo(() => lancE(d), [d]);
  const now = new Date(), dim = E.diasNoMes(mes);
  const frac = mes === cm ? now.getDate() / dim : mes < cm ? 1 : 0;
  const sit = E.situacaoGrupos(p, L, mes, frac);
  const vars = sit.filter(s => !s.grupo.fixo && !s.grupo.poupanca);
  const fixos = sit.filter(s => s.grupo.fixo || s.grupo.poupanca);
  const pode = E.podeGastar(p, L, mes);
  const tetoV = vars.reduce((a, s) => a + s.grupo.teto, 0), gastoV = vars.reduce((a, s) => a + s.gasto, 0);
  const over = sit.filter(s => s.estourou);
  const carteira = Number(d.saldos?.carteira ?? 0), banco = Number(d.saldos?.banco ?? 0);
  const due = E.venceNoMes(contasE(d), cm, cm);

  async function lancar(v: number, g: string, ds: string, dt: string) {
    const { error } = await sb.from("lancamentos").insert({ household_id: d.hh, grupo_id: g, valor: v, descricao: ds || null, data: dt, criado_por: uid });
    return error;
  }
  async function saveSaldo(k: "carteira" | "banco", v: number) {
    await sb.from("saldos").upsert({ household_id: d.hh, carteira, banco, [k]: v, atualizado_em: new Date().toISOString(), atualizado_por: uid });
    reload();
  }
  const ls = d.lanc.filter(l => l.mes === mes);
  const gn = (id: string) => d.grupos.find(g => g.id === id)?.nome ?? "(grupo removido)";
  return (
    <>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <button className="btn sm" onClick={() => setMes(E.somaMes(mes, -1))} aria-label="Mês anterior">‹</button>
        <b style={{ minWidth: 70, textAlign: "center" }}>{mLabel(mes)}</b>
        <button className="btn sm" disabled={mes >= cm} onClick={() => setMes(E.somaMes(mes, 1))} aria-label="Próximo mês">›</button>
      </div>
      <p className="mut" style={{ margin: "10px 0 0" }}>{mes === cm ? `Pode gastar ainda · dia ${now.getDate()} de ${dim}` : `Resultado de ${mLabel(mes)}`}</p>
      <h1 className="num" style={{ color: pode < 0 ? "var(--bad)" : "var(--ok)" }}>{brl(pode)}</h1>
      <p style={{ margin: 0, fontWeight: 600 }}>
        {pode < 0 ? `Passou ${brl(-pode)} do orçamento.` : mes === cm && tetoV && gastoV / tetoV > frac + 0.1 ? `Gastou ${Math.round(gastoV / tetoV * 100)}% com ${Math.round(frac * 100)}% do mês. Segura.` : `Gastou ${brl(gastoV)} de ${brl(tetoV)}.`}
      </p>
      {over.length > 0 && <div className="alert">Estourou: {over.map(s => `${s.grupo.nome} (${brl(s.resta)})`).join(", ")}</div>}

      {mes === cm && <div className="grid2" style={{ marginTop: 14 }}>
        <label className="card">Carteira<input key={"c" + carteira} type="text" inputMode="decimal" defaultValue={(carteira / 100).toString().replace(".", ",")} onBlur={e => cents(e.target.value) !== carteira && saveSaldo("carteira", cents(e.target.value))} /></label>
        <label className="card">Banco<input key={"b" + banco} type="text" inputMode="decimal" defaultValue={(banco / 100).toString().replace(".", ",")} onBlur={e => cents(e.target.value) !== banco && saveSaldo("banco", cents(e.target.value))} /></label>
        <div className="card" style={{ gridColumn: "1/-1" }}><span className="mut">Tem agora</span> <b className="num" style={{ fontSize: 20 }}>{brl(carteira + banco)}</b>
          <div className="mut">{due ? `Depois das dívidas deste mês: ${brl(carteira + banco - due)}` : "Nenhuma dívida vencendo este mês"}</div></div>
      </div>}

      <form className="card entry" onSubmit={async e => {
        e.preventDefault();
        const v = cents(valor);
        if (!(v > 0)) { setMsg("Coloca o valor."); return; }
        if (!grupo) { setMsg("Escolhe o grupo."); return; }
        setBusy(true);
        const error = await lancar(v, grupo, desc.trim(), data);
        setBusy(false);
        if (error) { setMsg("Não salvou: " + error.message); return; }
        setMsg(`Lançado: ${brl(v)} em ${gn(grupo)}.`); setValor(""); setDesc(""); setGrupo(null); reload();
      }}>
        <div className="big" style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 26, fontWeight: 800 }}>R$
          <input inputMode="decimal" placeholder="0,00" value={valor} onChange={e => setValor(e.target.value)} aria-label="Valor" /></div>
        <div className="chips">
          {vars.map(s => <button type="button" key={s.grupo.id} className={"chip" + (grupo === s.grupo.id ? " on" : "")}
            style={{ ["--c" as any]: s.grupo.tipo === "essencial" ? "var(--ok)" : "var(--esc)" }}
            onClick={() => setGrupo(grupo === s.grupo.id ? null : s.grupo.id)}>{s.grupo.nome.split(" (")[0].split(":")[0]}</button>)}
        </div>
        <div className="grid2" style={{ gridTemplateColumns: "1fr 150px" }}>
          <input placeholder="O que foi (opcional)" value={desc} onChange={e => setDesc(e.target.value)} maxLength={80} />
          <input type="date" value={data} onChange={e => setData(e.target.value)} />
        </div>
        <button className="btn pri" disabled={busy}>Lançar gasto</button>
        <p className="msg">{msg}</p>
      </form>

      <h2>Quanto resta em cada grupo</h2>
      <div className="card">
        {vars.filter(s => s.grupo.teto > 0 || s.gasto > 0).map(s => {
          const c = s.estourou ? "var(--bad)" : s.ritmoAlto && mes === cm ? "var(--esc)" : "var(--ok)";
          const pct = s.grupo.teto ? Math.min(100, s.gasto / s.grupo.teto * 100) : 100;
          return <div key={s.grupo.id} style={{ padding: "10px 0", borderBottom: "1px solid var(--line)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 600 }}><span>{s.grupo.nome}</span>
              <span className="num" style={{ color: s.estourou ? "var(--bad)" : undefined }}>{s.estourou ? "Estourou " + brl(-s.resta) : "Resta " + brl(s.resta)}</span></div>
            <div className="bar"><i style={{ width: pct + "%", background: c }} />{mes === cm && <u style={{ left: frac * 100 + "%" }} />}</div>
            <div className="mut" style={{ fontSize: 13 }}>{brl(s.gasto)} de {brl(s.grupo.teto)}</div>
          </div>;
        })}
      </div>

      <h2>Contas fixas e poupança</h2>
      <div className="card">
        {fixos.filter(s => s.grupo.teto > 0 || s.gasto > 0).map(s => <div className="row" key={s.grupo.id}>
          <span><b>{s.grupo.nome}</b><br /><span className="mut">{brl(s.grupo.teto)} por mês</span></span>
          {s.gasto > 0 ? <b style={{ color: "var(--ok)" }}>{s.grupo.poupanca ? "Guardado" : "Pago"} {brl(s.gasto)}</b>
            : <button className="btn sm" onClick={async () => { await lancar(s.grupo.teto, s.grupo.id, "", mes === cm ? hoje() : mes + "-01"); reload(); }}>
              {s.grupo.poupanca ? "Marcar guardado" : "Marcar pago"}</button>}
        </div>)}
      </div>

      <h2>Lançamentos de {mLabel(mes)}</h2>
      <div className="card">
        {ls.length ? ls.map(l => <div className="row" key={l.id}>
          <span><span className="mut">{l.data.slice(8, 10)}/{l.data.slice(5, 7)}</span> {l.descricao || gn(l.grupo_id)}
            <br /><span className="mut" style={{ fontSize: 13 }}>{l.descricao ? gn(l.grupo_id) + " · " : ""}por {d.nomes[l.criado_por] ?? "?"}</span></span>
          <span style={{ display: "flex", gap: 8, alignItems: "center" }}><b className="num">{brl(Number(l.valor))}</b>
            <button className={"btn sm" + (sure === l.id ? " pri" : "")} onClick={async () => {
              if (sure !== l.id) { setSure(l.id); setTimeout(() => setSure(x => x === l.id ? null : x), 4000); return; }
              await sb.from("lancamentos").delete().eq("id", l.id); setSure(null); reload();
            }}>{sure === l.id ? "Apagar?" : "×"}</button></span>
        </div>) : <p className="mut">Nada lançado em {mLabel(mes)}.</p>}
      </div>
      {E.sobraDoMes(p, L, mes) > 0 && <p className="mut">{mes < cm ? "Sobrou" : "Se fechar assim, sobram"} {brl(E.sobraDoMes(p, L, mes))}: vai pra dívida ou poupança.</p>}
      <p style={{ marginTop: 30 }}><button className="btn sm" onClick={() => sb.auth.signOut()}>Sair</button></p>
    </>
  );
}

// ---------- DÍVIDAS ----------
function Dividas({ d, reload, uid }: { d: Data; reload: () => void; uid: string }) {
  const cm = curM();
  const [cred, setCred] = useState<string | null>(null), [outro, setOutro] = useState(""), [valor, setValor] = useState(""), [desc, setDesc] = useState(""), [mes, setMes] = useState(cm);
  const [msg, setMsg] = useState(""), [sure, setSure] = useState<string | null>(null);
  const abertas = d.contas.filter(c => !c.pago), pagas = d.contas.filter(c => c.pago).sort((a, b) => String(b.pago_em).localeCompare(String(a.pago_em)));
  const nomes = [...new Set(["Mãe", "Scorpius", "Rodrigo", ...d.contas.map(c => c.credor)])];
  const tot: Record<string, number> = {}; abertas.forEach(c => tot[c.credor] = (tot[c.credor] ?? 0) + Number(c.valor));
  const grupos: Record<string, Row[]> = {}; abertas.forEach(c => { const k = c.mes < cm ? cm : c.mes; (grupos[k] ||= []).push(c); });
  const Item = ({ c }: { c: Row }) => <div className="row">
    <span><b>{c.credor}</b>{c.descricao && <><br /><span className="mut">{c.descricao}</span></>}
      {!c.pago && c.mes < cm && <><br /><span style={{ color: "var(--bad)", fontSize: 13, fontWeight: 700 }}>atrasada ({mLabel(c.mes)})</span></>}
      {c.pago && <><br /><span className="mut">pago {String(c.pago_em).slice(8, 10)}/{String(c.pago_em).slice(5, 7)}</span></>}</span>
    <span style={{ display: "flex", gap: 8, alignItems: "center" }}><b className="num">{brl(Number(c.valor))}</b>
      {!c.pago && <button className={"btn sm" + (sure === "p" + c.id ? " ok" : "")} onClick={async () => {
        if (sure !== "p" + c.id) { setSure("p" + c.id); return; }
        await sb.from("contas_pagar").update({ pago: true, pago_em: hoje() }).eq("id", c.id); setSure(null); reload();
      }}>{sure === "p" + c.id ? "Confirmar" : "Pagar"}</button>}
      <button className={"btn sm" + (sure === "d" + c.id ? " pri" : "")} onClick={async () => {
        if (sure !== "d" + c.id) { setSure("d" + c.id); return; }
        await sb.from("contas_pagar").delete().eq("id", c.id); setSure(null); reload();
      }}>{sure === "d" + c.id ? "Apagar?" : "×"}</button></span>
  </div>;
  return (
    <>
      <p className="mut" style={{ margin: 0 }}>Deve pra pessoas</p>
      <h1 className="num">{brl(E.totalDevido(contasE(d)))}</h1>
      <p className="mut">Dívida com bancos (com o Rodrigo): {brl(Number(d.divida?.total ?? 0))} em {d.divida?.meses ?? 0}x</p>
      <div className="chips">{Object.entries(tot).map(([c, v]) => <span key={c} className="card" style={{ padding: "6px 12px", borderLeft: "4px solid var(--oth)" }}>{c} <b className="num">{brl(v)}</b></span>)}</div>

      <form className="card entry" onSubmit={async e => {
        e.preventDefault();
        const c = cred === "__o" ? outro.trim() : cred, v = cents(valor);
        if (!c) { setMsg("Escolhe pra quem ele deve."); return; }
        if (!(v > 0)) { setMsg("Coloca o valor."); return; }
        const { error } = await sb.from("contas_pagar").insert({ household_id: d.hh, credor: c, valor: v, descricao: desc.trim() || null, mes, criado_por: uid });
        if (error) { setMsg("Não salvou: " + error.message); return; }
        setMsg(`Lançado: ${brl(v)} pra ${c}.`); setValor(""); setDesc(""); setCred(null); setOutro(""); reload();
      }}>
        <div className="chips">
          {nomes.map(n => <button type="button" key={n} className={"chip" + (cred === n ? " on" : "")} style={{ ["--c" as any]: "var(--oth)" }} onClick={() => setCred(cred === n ? null : n)}>{n}</button>)}
          <button type="button" className={"chip" + (cred === "__o" ? " on" : "")} style={{ ["--c" as any]: "var(--oth)" }} onClick={() => setCred("__o")}>+ Outro</button>
        </div>
        {cred === "__o" && <input placeholder="Nome de quem ele deve" value={outro} onChange={e => setOutro(e.target.value)} maxLength={40} />}
        <div className="big" style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 26, fontWeight: 800 }}>R$
          <input inputMode="decimal" placeholder="0,00" value={valor} onChange={e => setValor(e.target.value)} aria-label="Valor" /></div>
        <div className="grid2">
          <input placeholder="O que é (opcional)" value={desc} onChange={e => setDesc(e.target.value)} maxLength={80} />
          <select value={mes} onChange={e => setMes(e.target.value)}>
            {Array.from({ length: 13 }, (_, i) => E.somaMes(cm, i)).map((k, i) => <option key={k} value={k}>{i ? "Vence " + mLabel(k) : "Este mês / atrasada"}</option>)}
          </select>
        </div>
        <button className="btn pri">Lançar dívida</button>
        <p className="msg">{msg}</p>
      </form>

      {Object.keys(grupos).sort().map(k => <div key={k}>
        <h2>{k === cm ? "Este mês" : mLabel(k)} · {brl(grupos[k].reduce((a, c) => a + Number(c.valor), 0))}</h2>
        <div className="card">{grupos[k].map(c => <Item key={c.id} c={c} />)}</div>
      </div>)}
      {!abertas.length && <p className="mut">Nenhuma dívida em aberto.</p>}
      {pagas.length > 0 && <details style={{ marginTop: 20 }}><summary className="mut">Pagas ({pagas.length})</summary><div className="card">{pagas.slice(0, 40).map(c => <Item key={c.id} c={c} />)}</div></details>}
    </>
  );
}

// ---------- FUTURO ----------
function Futuro({ d }: { d: Data }) {
  const cm = curM();
  const p = plano(d, cm);
  const extras: Record<string, E.ExtraMes> = {}; d.extras.forEach(x => extras[x.mes] = { entra: Number(x.entra), sai: Number(x.sai) });
  const linhas = E.fluxo({
    plano: p, contas: contasE(d), aReceber: d.receber.map(r => ({ valor: Number(r.valor), mes: r.mes })), extras,
    caixaInicial: Number(d.saldos?.carteira ?? 0) + Number(d.saldos?.banco ?? 0), inicio: cm, fim: "2028-12",
    anteciparComExtra: d.config?.antecipar_com_extra ?? true,
  });
  const zb = E.mesQueZera(linhas, "dividaBanco"), zp = E.mesQueZera(linhas, "dividaPessoas");
  const saldo = E.saldoDoMes(p, contasE(d), cm);
  return (
    <>
      <p className="mut" style={{ margin: 0 }}>Sobra deste mês no orçamento</p>
      <h1 className="num" style={{ color: saldo < 0 ? "var(--bad)" : "var(--ok)" }}>{brl(saldo)}</h1>
      <div className="grid2" style={{ marginTop: 12 }}>
        <div className="card"><span className="mut">Dívida bancos zera em</span><b style={{ display: "block", fontSize: 20 }}>{zb ? mLabel(zb) : "depois de dez/28"}</b></div>
        <div className="card"><span className="mut">Dívidas com pessoas zeram em</span><b style={{ display: "block", fontSize: 20 }}>{zp ? mLabel(zp) : "sem data"}</b></div>
      </div>
      <h2>Próximos meses</h2>
      <div className="fut">{linhas.slice(0, 12).map(l => <div className="card" key={l.mes}>
        <span className="mut">{mLabel(l.mes)}</span><b className="num" style={{ color: l.saldo < 0 ? "var(--bad)" : "var(--ok)" }}>{brl(l.saldo)}</b>
        <span className="mut" style={{ fontSize: 12 }}>caixa {brl(l.caixa)}</span></div>)}</div>
      <h2>Até dez/28</h2>
      <div className="scroll card" style={{ padding: 0 }}><table>
        <thead><tr><th>Mês</th><th>Saldo</th><th>Caixa</th><th>Dív. bancos</th><th>Dív. pessoas</th><th>Reserva</th></tr></thead>
        <tbody>{linhas.map(l => <tr key={l.mes}><td>{mLabel(l.mes)}</td><td className={l.saldo < 0 ? "over" : ""}>{brl(l.saldo)}</td>
          <td className={l.caixa < 0 ? "over" : ""}>{brl(l.caixa)}</td><td>{brl(l.dividaBanco)}</td><td>{brl(l.dividaPessoas)}</td><td>{brl(l.reserva)}</td></tr>)}</tbody>
      </table></div>
      <p className="mut">Projeção com o orçamento planejado: começa no dinheiro de hoje (carteira + banco) e supõe que ele gasta exatamente o teto.</p>
    </>
  );
}

// ---------- HISTÓRICO ----------
function Historico({ d }: { d: Data }) {
  const meses = [...new Set(d.lanc.map(l => l.mes))].sort().slice(-12);
  if (!meses.length) return <><h2>Histórico</h2><p className="mut">Começa com o primeiro lançamento.</p></>;
  const by: Record<string, number> = {}; d.lanc.forEach(l => { const k = l.mes + "|" + l.grupo_id; by[k] = (by[k] ?? 0) + Number(l.valor); });
  const rows = d.grupos.filter(g => meses.some(m => by[m + "|" + g.id]));
  return (
    <>
      <h2 style={{ marginTop: 4 }}>Real gasto por mês</h2>
      <p className="mut">Vermelho é o que passou do teto daquele mês.</p>
      <div className="scroll card" style={{ padding: 0 }}><table>
        <thead><tr><th>Grupo</th>{meses.map(m => <th key={m}>{mLabel(m)}</th>)}</tr></thead>
        <tbody>
          {rows.map(g => <tr key={g.id}><td>{g.nome}</td>{meses.map(m => {
            const v = by[m + "|" + g.id] ?? 0, t = tetoEm(d.tetos, g.id, m);
            return <td key={m} className={!g.poupanca && v > t ? "over" : ""}>{v ? brl(v) : "–"}</td>;
          })}</tr>)}
          <tr><td><b>Total</b></td>{meses.map(m => <td key={m}><b>{brl(d.lanc.filter(l => l.mes === m).reduce((a, l) => a + Number(l.valor), 0))}</b></td>)}</tr>
        </tbody>
      </table></div>
    </>
  );
}

// ---------- ORÇAMENTO ----------
function Orcamento({ d, reload }: { d: Data; reload: () => void }) {
  const cm = curM();
  const p = plano(d, cm);
  const [msg, setMsg] = useState("");
  const done = (e: any) => { setMsg(e?.message ? "Não salvou: " + e.message : "Salvo."); reload(); };
  const money = (v: number, onSave: (c: number) => void) =>
    <input key={v} type="text" inputMode="decimal" defaultValue={(v / 100).toString().replace(".", ",")} style={{ width: 110, textAlign: "right" }}
      onBlur={e => { const c = cents(e.target.value); if (c !== v) onSave(c); }} />;
  const saldo = E.saldoDoMes(p, contasE(d), cm);
  return (
    <>
      <p className="mut" style={{ margin: 0 }}>Saldo do mês (renda garantida − orçamento − poupança − parcelas)</p>
      <h1 className="num" style={{ color: saldo < 0 ? "var(--bad)" : "var(--ok)" }}>{brl(saldo)}</h1>
      <p className="msg">{msg}</p>
      <h2>Renda</h2>
      <div className="card">{d.rendas.map(r => <div className="row" key={r.id}>
        <span><b>{r.nome}</b><br /><button className="chip" style={{ minHeight: 28, fontSize: 12, ["--c" as any]: r.garantida ? "var(--ok)" : "var(--mut)" }}
          onClick={async () => done((await sb.from("rendas").update({ garantida: !r.garantida }).eq("id", r.id)).error)}>{r.garantida ? "Paga as contas" : "Fora do orçamento"}</button></span>
        {money(Number(r.valor), async c => done((await sb.from("rendas").update({ valor: c }).eq("id", r.id)).error))}
      </div>)}</div>
      <h2>Tetos por grupo (valem a partir de {mLabel(cm)})</h2>
      <div className="card">{d.grupos.map(g => <div className="row" key={g.id}>
        <span><b>{g.nome}</b><br /><span className="mut" style={{ fontSize: 13 }}>{g.poupanca ? "poupança" : g.tipo}{g.fixo && !g.poupanca ? " · fixo" : ""}</span></span>
        {money(tetoEm(d.tetos, g.id, cm), async c => done((await sb.from("tetos").upsert({ grupo_id: g.id, desde: cm, valor: c })).error))}
      </div>)}
        <div className="row"><b>Total do orçamento</b><b className="num">{brl(E.gastosOrcados(p) + E.poupancaMensal(p))}</b></div>
      </div>
      <h2>Dívida com bancos (quitada pelo Rodrigo)</h2>
      <div className="card">
        <div className="row"><span>Valor total</span>{money(Number(d.divida?.total ?? 0), async c => done((await sb.from("divida_banco").update({ total: c }).eq("household_id", d.hh)).error))}</div>
        <div className="row"><span>Meses pra devolver</span><input key={d.divida?.meses} type="number" min={1} max={60} defaultValue={d.divida?.meses ?? 12} style={{ width: 80, textAlign: "right" }}
          onBlur={async e => { const n = Math.max(1, Math.min(60, +e.target.value || 12)); if (n !== d.divida?.meses) done((await sb.from("divida_banco").update({ meses: n }).eq("household_id", d.hh)).error); }} /></div>
        <div className="row"><span>Parcela</span><b className="num">{brl(E.parcelaBanco(p))}</b></div>
      </div>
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
        const nova = (f.elements.namedItem("nova") as HTMLInputElement).value;
        if (nova.length < 8) { setMsg("A senha precisa de pelo menos 8 caracteres."); return; }
        const { error } = await sb.auth.updateUser({ password: nova });
        setMsg(error ? "Não trocou: " + error.message : "Senha trocada."); f.reset();
      }}>
        <input name="nova" type="password" placeholder="nova senha (mín. 8)" autoComplete="new-password" />
        <button className="btn">Trocar senha</button>
      </form>
    </>
  );
}
