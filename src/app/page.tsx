"use client";
import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { sb } from "@/lib/sb";
import type { Data } from "@/lib/ui";
import Hoje from "@/components/Hoje";
import Dividas from "@/components/Dividas";
import Fluxo from "@/components/Fluxo";
import Historico from "@/components/Historico";
import Orcamento from "@/components/Orcamento";
import Tema from "@/components/Tema";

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

const TABS = [["hoje", "Hoje"], ["dividas", "Dívidas"], ["fluxo", "Fluxo"], ["historico", "Histórico"], ["orcamento", "Orçamento"]] as const;
type Tab = typeof TABS[number][0];

function Home({ session }: { session: Session }) {
  const [d, setD] = useState<Data | null>(null), [err, setErr] = useState("");
  const [tab, setTab] = useState<Tab>("hoje");
  const uid = session.user.id;

  const load = useCallback(async () => {
    await sb.rpc("aceitar_convites");
    const { data: m } = await sb.from("membros").select("household_id,papel,user_id").eq("user_id", uid).limit(1);
    if (!m?.length) { setErr("Seu e-mail não tem acesso a nenhum orçamento. Peça um convite."); return; }
    const hh = m[0].household_id;
    const q = (t: string) => sb.from(t).select("*").eq("household_id", hh);
    const [r, g, cf, ct, mv, cp, pc, mem] = await Promise.all([
      q("rendas").order("ordem"), q("grupos").order("ordem"), q("config").maybeSingle(),
      q("contas").eq("arquivada", false).order("ordem"), q("movimentos").order("data", { ascending: false }).limit(5000),
      q("compromissos"), q("parcelas").order("mes"), sb.from("membros").select("user_id,papel").eq("household_id", hh),
    ]);
    const todos = g.data ?? [], ids = todos.map(x => x.id);
    const t = ids.length ? await sb.from("tetos").select("*").in("grupo_id", ids) : { data: [] };
    const idsR = (r.data ?? []).map(x => x.id);
    const rm = idsR.length ? await sb.from("rendas_mes").select("*").in("renda_id", idsR) : { data: [] };
    const nomes: Record<string, string> = {};
    (mem.data ?? []).forEach(x => nomes[x.user_id] = x.user_id === uid ? "você" : (x.papel === "dono" ? "Bruno" : "Rodrigo"));
    const num = (rows: any[] | null, ...k: string[]) => (rows ?? []).map(x => { const y = { ...x }; k.forEach(f => y[f] = Number(y[f])); return y; });
    setD({
      hh, uid, papel: m[0].papel, rendas: r.data ?? [], rendasMes: rm.data ?? [], grupos: todos.filter(x => !x.arquivado), gruposTodos: todos, tetos: t.data ?? [], config: cf.data, nomes,
      contas: num(ct.data, "saldo_inicial"), movs: num(mv.data, "valor"), comps: num(cp.data, "total"), ps: num(pc.data, "valor"),
    });
  }, [uid]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!d?.hh) return;
    let timer: ReturnType<typeof setTimeout>;
    const ch = sb.channel("hh-" + d.hh);
    ["movimentos", "compromissos", "parcelas", "contas", "grupos", "tetos", "rendas", "rendas_mes", "config"].forEach(t =>
      ch.on("postgres_changes", { event: "*", schema: "public", table: t }, () => { clearTimeout(timer); timer = setTimeout(load, 300); }));
    ch.subscribe();
    return () => { clearTimeout(timer); sb.removeChannel(ch); };
  }, [d?.hh, load]);

  if (err) return <main><p>{err}</p><button className="btn" onClick={() => sb.auth.signOut()}>Sair</button></main>;
  if (!d) return <main><p className="mut">Carregando seus números…</p></main>;
  return (
    <>
      <main>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", minHeight: 36, marginBottom: 12 }}><b className="mut">Finanças BCL</b><Tema /></div>
        {tab === "hoje" && <Hoje d={d} reload={load} />}
        {tab === "dividas" && <Dividas d={d} reload={load} />}
        {tab === "fluxo" && <Fluxo d={d} reload={load} />}
        {tab === "historico" && <Historico d={d} />}
        {tab === "orcamento" && <Orcamento d={d} reload={load} />}
      </main>
      <nav className="tabs">
        {TABS.map(([k, l]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => { setTab(k); scrollTo(0, 0); }}>{l}</button>)}
      </nav>
    </>
  );
}
