"use client";
import { useMemo, useState, type ReactNode } from "react";
import { sb } from "@/lib/sb";
import * as C from "@/lib/caixa";
import { somaMes, diasNoMes } from "@/lib/engine";
import { type Data, brl, cents, curM, hoje, mLabel, dm, toInput, tetoEm, nomeGrupo, nomeConta, credores, gruposTeto } from "@/lib/ui";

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
  const lista = d.movs.filter(m => m.mes === mes);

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
        {fixos.filter(s => s.teto > 0 || s.gasto > 0).map(s => <FixoRow key={s.g.id} d={d} reload={reload} s={s} mes={mes} />)}
      </div>

      <h2>Movimentos de {mLabel(mes)}</h2>
      <div className="card">
        {lista.length ? lista.map(m => <MovRow key={m.id} d={d} m={m} reload={reload} />) : <p className="mut">Nada lançado em {mLabel(mes)}.</p>}
      </div>
      <p style={{ marginTop: 30 }}><button className="btn sm" onClick={() => sb.auth.signOut()}>Sair</button></p>
    </>
  );
}

// ---------- resumo: dinheiro de verdade x orçamento ----------
const COMPLEMENTO = /complemento da garantia/i;
export const locacaoDe = (d: Data) => d.rendas.find(r => r.garantida && /loca/i.test(r.nome));
export const complementoDe = (d: Data) => d.rendas.find(r => COMPLEMENTO.test(r.nome));
type Painel = "maos" | "receber" | "pagar" | "orcamento";
const PAINEL_KEY = "financas-bcl-painel";
function Resumo({ d, reload, grupos, tetoV, gastoV, frac, dia, dim }: { d: Data; reload: () => void; grupos: ReactNode; tetoV: number; gastoV: number; frac: number; dia: number; dim: number }) {
  const cm = curM(), loc = locacaoDe(d), comp = complementoDe(d);
  const rendas = d.rendas.filter(x => x.ativo && x.garantida);
  const r = C.detalheMes({
    mes: cm, contas: d.contas, movs: d.movs, comps: d.comps, ps: d.ps, grupos: gruposTeto(d, cm),
    rendas: rendas.map(x => ({ id: x.id, valor: Number(x.valor), somaCom: x.id === loc?.id && comp ? [comp.id] : [] })),
  });
  const t = r.totais;
  const [aberto, setAberto0] = useState<Painel | null>(() => { try { return (localStorage.getItem(PAINEL_KEY) as Painel) || null; } catch { return null; } });
  const setAberto = (p: Painel | null) => { setAberto0(p); try { p ? localStorage.setItem(PAINEL_KEY, p) : localStorage.removeItem(PAINEL_KEY); } catch {} };
  const semEntrar = t.emMaos - t.aPagar - t.orcamento;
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
    <div className="card" style={{ marginTop: 10, borderLeft: `5px solid ${t.sobra < 0 ? "var(--bad)" : "var(--ok)"}` }}>
      <span className="mut">Se gastar todo o orçamento, no fim de {mLabel(cm)}</span>
      <b className="num" style={{ display: "block", fontSize: 26, fontWeight: 800, color: t.sobra < 0 ? "var(--bad)" : "var(--ok)" }}>{t.sobra < 0 ? "Falta " + brl(-t.sobra) : "Sobra " + brl(t.sobra)}</b>
      <span className="mut">{t.sobra < 0
        ? `O dinheiro não cobre o orçamento: dá pra gastar no máximo ${brl(Math.max(0, t.orcamento + t.sobra))} dos ${brl(t.orcamento)}.`
        : tetoV && gastoV / tetoV > frac + 0.1 ? `Gastou ${Math.round(gastoV / tetoV * 100)}% do orçamento no dia ${dia} de ${dim}. Segura.`
        : `Em mãos + a receber − dívidas − orçamento.`}
        {t.aReceber > 0 && semEntrar < 0 && ` Antes dos ${brl(t.aReceber)} entrarem, falta ${brl(-semEntrar)}.`}</span>
    </div>
    {!aberto && <p className="mut" style={{ margin: "8px 2px 0" }}>Toque num número pra ver de onde vem.</p>}

    {aberto === "maos" && <><h2>Dinheiro em mãos · {brl(t.emMaos)}</h2><Saldos d={d} reload={reload} /></>}

    {aberto === "receber" && <><h2>A receber · {brl(t.aReceber)}</h2><div className="card">
      {r.aReceber.length ? r.aReceber.map(x => { const nome = d.rendas.find(y => y.id === x.id)?.nome ?? "Renda"; return <div className="row" key={x.id}>
        <span>{nome}<br /><span className="mut" style={{ fontSize: 13 }}>{x.id === loc?.id ? `rendeu + complemento: ${brl(x.recebido)} de ${brl(x.esperado)}` : `entrou ${brl(x.recebido)} de ${brl(x.esperado)}`}</span></span>
        <b className="num" style={{ color: x.falta ? "var(--ok)" : "var(--mut)" }}>{x.falta ? brl(x.falta) : "Recebido"}</b></div>; })
        : <p className="mut">Nenhuma renda garantida cadastrada.</p>}
      <p className="mut" style={{ margin: "8px 0 0" }}>Só entra aqui renda garantida. Extra e empréstimo só contam quando caem.</p>
    </div></>}

    {aberto === "pagar" && <><h2>Dívidas a pagar · {brl(t.aPagar)}</h2><div className="card">
      <div className="row"><b>Dívidas e parcelas</b><b className="num">{brl(t.dividas)}</b></div>
      {r.dividas.length ? r.dividas.map(x => <div className="row" key={x.compromissoId} style={{ paddingLeft: 12 }}>
        <span>{x.credor}{x.descricao ? ` · ${x.descricao}` : ""}<br /><span className="mut" style={{ fontSize: 13 }}>{x.tipo === "parcelado" ? "Parcelado" : x.tipo === "fiado" ? "Fiado" : x.tipo === "emprestimo" ? "Empréstimo" : x.tipo === "acordo" ? "Acordo" : "Pessoa"} · {x.meses.map(mLabel).join(", ")}</span></span>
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
  const loc = locacaoDe(d), comp = complementoDe(d);
  const [sure, setSure] = useState(false), [hist, setHist] = useState(false);
  if (!loc) return null;
  const meta = Number(loc.valor);
  const doMes = (m: string, id?: string) => d.movs.filter(x => x.tipo === "renda" && x.renda_id === id && x.mes === m);
  const entradas = doMes(mes, loc.id), comps = doMes(mes, comp?.id);
  const rendeu = entradas.reduce((a, x) => a + x.valor, 0), completou = comps.reduce((a, x) => a + x.valor, 0);
  const falta = Math.max(0, meta - rendeu - completou);
  const porItem: Record<string, number> = {};
  entradas.forEach(x => { const k = ITENS_LOC.find(i => (x.descricao ?? "").toLowerCase().startsWith(i.toLowerCase())) ?? "Outro"; porItem[k] = (porItem[k] ?? 0) + x.valor; });
  const meses = Array.from({ length: 6 }, (_, i) => somaMes(mes, -i));
  const banco = d.contas.find(c => c.nome === "Banco")?.id ?? d.contas[0]?.id;
  return <>
    <h2>Locação e garantia · {mLabel(mes)}</h2>
    <div className="card">
      <div className="row"><span>Rendeu de locação</span><b className="num">{brl(rendeu)}</b></div>
      {Object.entries(porItem).map(([k, v]) => <div className="row" key={k} style={{ paddingLeft: 12 }}><span className="mut">{k}</span><span className="num mut">{brl(v)}</span></div>)}
      <div className="row"><span>Complemento do Rodrigo</span><b className="num">{brl(completou)}</b></div>
      <div className="row"><b>Total garantido</b><b className="num" style={{ color: falta ? "var(--esc)" : "var(--ok)" }}>{brl(rendeu + completou)} de {brl(meta)}</b></div>
      {falta > 0 ? <>
        <p style={{ margin: "8px 0", fontWeight: 600 }}>Falta {brl(falta)} para os {brl(meta)}. Se a locação não render, o Rodrigo completa.</p>
        {comp && <button className={"btn sm" + (sure ? " ok" : "")} onClick={async () => {
          if (!sure) { setSure(true); setTimeout(() => setSure(false), 4000); return; }
          await sb.from("movimentos").insert({ household_id: d.hh, tipo: "renda", renda_id: comp.id, conta_id: banco, valor: falta, data: mes === curM() ? hoje() : mes + "-28", descricao: "Complemento da garantia (Rodrigo)", criado_por: d.uid });
          reload();
        }}>{sure ? `Confirmar complemento de ${brl(falta)}` : `Lançar complemento do Rodrigo (${brl(falta)})`}</button>}
      </> : <p style={{ margin: "8px 0 0", color: "var(--ok)", fontWeight: 600 }}>Garantia cumprida.</p>}
      {entradas.length > 0 && <details style={{ marginTop: 8 }}><summary className="mut">Ver cada entrada de locação ({entradas.length})</summary>
        {entradas.map(x => <div className="row" key={x.id}><span><span className="mut">{dm(x.data)}</span> {x.descricao || "Locação"}</span><span className="num">{brl(x.valor)}</span></div>)}</details>}
      <button className="btn sm" style={{ marginTop: 8 }} onClick={() => setHist(!hist)}>{hist ? "Esconder histórico" : "Histórico da garantia"}</button>
      {hist && <div className="scroll" style={{ marginTop: 8 }}><table>
        <thead><tr><th>Mês</th><th>Rendeu</th><th>Rodrigo</th><th>Falta</th></tr></thead>
        <tbody>{meses.map(m => { const a = doMes(m, loc.id).reduce((s, x) => s + x.valor, 0), b = doMes(m, comp?.id).reduce((s, x) => s + x.valor, 0);
          return <tr key={m}><td>{mLabel(m)}</td><td>{brl(a)}</td><td>{brl(b)}</td><td className={meta - a - b > 0 ? "over" : ""}>{brl(Math.max(0, meta - a - b))}</td></tr>; })}</tbody>
      </table></div>}
    </div>
  </>;
}

// ---------- saldos e ajuste ----------
function Saldos({ d, reload }: { d: Data; reload: () => void }) {
  const [aj, setAj] = useState<string | null>(null), [val, setVal] = useState("");
  const [nova, setNova] = useState(false), [nome, setNome] = useState(""), [saldo, setSaldo] = useState(""), [msg, setMsg] = useState("");
  const [rem, setRem] = useState<string | null>(null), [msgRem, setMsgRem] = useState("");
  return (
    <div className="card" style={{ marginTop: 14 }}>
      <span className="mut">Onde está o dinheiro</span>
      {d.contas.map(c => { const s = C.saldoConta(c, d.movs); return <div className="row" key={c.id}>
        <span>{c.nome}</span>
        {aj === c.id
          ? <span style={{ display: "flex", gap: 6, alignItems: "center" }}><input inputMode="decimal" style={{ width: 110 }} value={val} onChange={e => setVal(e.target.value)} placeholder="saldo real" aria-label={"Saldo real em " + c.nome} autoFocus />
            <button className="btn sm ok" onClick={async () => {
              const dif = cents(val) - s; setAj(null);
              if (dif !== 0) await sb.from("movimentos").insert({ household_id: d.hh, tipo: "ajuste", conta_id: c.id, valor: dif, data: hoje(), descricao: "Ajuste de saldo", criado_por: d.uid });
              reload();
            }}>Salvar</button><button className="btn sm" onClick={() => setAj(null)} aria-label="Cancelar">×</button></span>
          : <span style={{ display: "flex", gap: 8, alignItems: "center" }}><b className="num" style={{ color: s < 0 ? "var(--bad)" : undefined }}>{brl(s)}</b>
            <button className="btn sm" onClick={() => { setAj(c.id); setVal(toInput(s)); setRem(null); setMsgRem(""); }} aria-label={"Ajustar " + c.nome}>Ajustar</button>
            <button className={"btn sm" + (rem === c.id ? " pri" : "")} aria-label={"Remover " + c.nome} onClick={async () => {
              if (d.contas.length <= 1) { setMsgRem("Precisa ficar pelo menos uma conta."); return; }
              if (rem !== c.id) { setRem(c.id); setMsgRem(s !== 0 ? `Tirar "${c.nome}" também tira ${brl(s)} do total em mãos.` : ""); setTimeout(() => setRem(r => r === c.id ? null : r), 5000); return; }
              const { error } = await sb.from("contas").update({ arquivada: true }).eq("id", c.id);
              setRem(null); setMsgRem(error ? "Não removeu: " + error.message : "");
              reload();
            }}>{rem === c.id ? "Remover?" : "×"}</button></span>}
      </div>; })}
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
  const cm = curM();
  const [modo, setModo] = useState<Modo>("gasto");
  const [valor, setValor] = useState(""), [desc, setDesc] = useState(""), [data, setData] = useState(hoje());
  const [grupo, setGrupo] = useState<string | null>(null);
  const [como, setComo] = useState<string>(d.contas.find(c => c.nome === "Banco")?.id ?? d.contas[0]?.id ?? ""); // id da conta | "parcelado" | "fiado"
  const [nParc, setNParc] = useState(2), [primeiro, setPrimeiro] = useState(cm), [credor, setCredor] = useState(""), [outro, setOutro] = useState("");
  const [tipoEnt, setTipoEnt] = useState<string>(d.rendas.find(r => r.garantida)?.id ?? "extra"); // renda id | "extra" | "emprestimo"
  const [conta, setConta] = useState<string>(d.contas.find(c => c.nome === "Banco")?.id ?? d.contas[0]?.id ?? "");
  const [destino, setDestino] = useState<string>(d.contas.find(c => c.nome === "Carteira")?.id ?? "");
  const [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  const grupos = d.grupos.filter(g => !g.poupanca);
  const meses = Array.from({ length: 25 }, (_, i) => somaMes(cm, i));
  const cred = credor === "__o" ? outro.trim() : credor;

  async function criarCompromisso(tipo: string, total: number, n: number, mes1: string, extra: Record<string, unknown>) {
    const { data: c, error } = await sb.from("compromissos").insert({ household_id: d.hh, tipo, total, criado_por: d.uid, ...extra }).select("id").single();
    if (error || !c) return error ?? new Error("sem id");
    const rows = C.dividir(total, n).map((v, i) => ({ household_id: d.hh, compromisso_id: c.id, numero: i + 1, mes: somaMes(mes1, i), valor: v }));
    const r = await sb.from("parcelas").insert(rows);
    return r.error;
  }

  async function enviar() {
    const v = cents(valor);
    if (!(v > 0)) return "Coloca o valor.";
    const base = { household_id: d.hh, data, descricao: desc.trim() || null, criado_por: d.uid };
    if (modo === "gasto") {
      if (!grupo) return "Escolhe o grupo.";
      if (como === "parcelado") {
        if (nParc < 2) return "Parcelado precisa de 2 parcelas ou mais.";
        const e = await criarCompromisso("parcelado", v, nParc, primeiro, { credor: cred || "Compra parcelada", descricao: desc.trim() || null, grupo_id: grupo });
        return e ? "Não salvou: " + e.message : `Parcelado em ${nParc}x de ${brl(Math.floor(v / nParc))}, a partir de ${mLabel(primeiro)}.`;
      }
      if (como === "fiado") {
        if (!cred) return "Pra quem ele ficou devendo?";
        const e = await criarCompromisso("fiado", v, 1, primeiro, { credor: cred, descricao: desc.trim() || nomeGrupo(d, grupo), grupo_id: grupo });
        return e ? "Não salvou: " + e.message : `Gasto lançado e dívida de ${brl(v)} com ${cred} para ${mLabel(primeiro)}.`;
      }
      const { error } = await sb.from("movimentos").insert({ ...base, tipo: "gasto", conta_id: como, valor: v, grupo_id: grupo });
      return error ? "Não salvou: " + error.message : `Lançado: ${brl(v)} em ${nomeGrupo(d, grupo)}.`;
    }
    if (modo === "entrada") {
      if (tipoEnt === "emprestimo") {
        if (!cred) return "Quem emprestou?";
        const { data: c, error } = await sb.from("compromissos").insert({ household_id: d.hh, tipo: "emprestimo", credor: cred, descricao: desc.trim() || "Empréstimo", total: v, criado_por: d.uid }).select("id").single();
        if (error || !c) return "Não salvou: " + (error?.message ?? "");
        await sb.from("parcelas").insert(C.dividir(v, nParc).map((x, i) => ({ household_id: d.hh, compromisso_id: c.id, numero: i + 1, mes: somaMes(primeiro, i), valor: x })));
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
            <label className="mut">1ª parcela<select value={primeiro} onChange={e => setPrimeiro(e.target.value)}>{meses.map(k => <option key={k} value={k}>{mLabel(k)}</option>)}</select></label></div>
          <input placeholder="Loja ou cartão (opcional)" value={credor === "__o" ? "" : credor} onChange={e => setCredor(e.target.value)} maxLength={40} />
          <p className="mut" style={{ margin: 0 }}>Cada parcela conta no teto do grupo no mês dela.</p>
        </>}
        {como === "fiado" && <>
          <p className="mut" style={{ margin: 0 }}>Quem pagou por ele (vira dívida)</p>{CredorPicker()}
          <label className="mut">Começa a pagar em<select value={primeiro} onChange={e => setPrimeiro(e.target.value)}>{meses.map(k => <option key={k} value={k}>{mLabel(k)}</option>)}</select></label>
        </>}
      </>}

      {modo === "entrada" && <>
        {Chips({ items: [...d.rendas.filter(r => r.ativo).map(r => [r.id, r.nome.split(" (")[0]] as [string, string]), ["extra", "Extra / presente"], ["emprestimo", "Empréstimo recebido"]], val: tipoEnt, set: setTipoEnt, c: "var(--ok)" })}
        {tipoEnt === locacaoDe(d)?.id && <div className="chips">{ITENS_LOC.map(i => <button type="button" key={i} className={"chip" + (desc.startsWith(i) ? " on" : "")} style={ESTILO("var(--esc)")} onClick={() => setDesc(i === "Outro" ? "" : i)}>{i}</button>)}</div>}
        {tipoEnt === "emprestimo" && <>
          <p className="mut" style={{ margin: 0 }}>Quem emprestou (vira dívida)</p>{CredorPicker()}
          <div className="grid2"><label className="mut">Parcelas<input type="number" min={1} max={48} value={nParc} onChange={e => setNParc(Math.max(1, +e.target.value || 1))} /></label>
            <label className="mut">1ª parcela<select value={primeiro} onChange={e => setPrimeiro(e.target.value)}>{meses.map(k => <option key={k} value={k}>{mLabel(k)}</option>)}</select></label></div>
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
        <input type="date" value={data} onChange={e => setData(e.target.value)} aria-label="Data" />
      </div>
      <button className="btn pri" disabled={busy}>{modo === "gasto" ? "Lançar gasto" : modo === "entrada" ? "Lançar entrada" : "Transferir"}</button>
      <p className="msg">{msg}</p>
    </form>
  );
}

// ---------- conta fixa ----------
function FixoRow({ d, reload, s, mes }: { d: Data; reload: () => void; s: { g: any; teto: number; gasto: number }; mes: string }) {
  const [busy, setBusy] = useState(false);
  const banco = d.contas.find(c => c.nome === "Banco")?.id ?? d.contas[0]?.id;
  return <div className="row">
    <span><b>{s.g.nome}</b><br /><span className="mut">{brl(s.teto)} por mês</span></span>
    {s.gasto > 0 ? <b style={{ color: "var(--ok)" }}>{s.g.poupanca ? "Guardado" : "Pago"} {brl(s.gasto)}</b>
      : <button className="btn sm" disabled={busy} onClick={async () => {
        setBusy(true);
        await sb.from("movimentos").insert({ household_id: d.hh, tipo: "gasto", conta_id: banco, valor: s.teto, grupo_id: s.g.id, data: mes === curM() ? hoje() : mes + "-01", criado_por: d.uid });
        reload();
      }}>{s.g.poupanca ? "Marcar guardado" : "Marcar pago"}</button>}
  </div>;
}

// ---------- movimento (editar / apagar) ----------
const ROTULO: Record<string, string> = { gasto: "Gasto", renda: "Renda", extra: "Extra", emprestimo: "Empréstimo recebido", pagamento: "Pagamento", transferencia: "Transferência", ajuste: "Ajuste de saldo" };
function MovRow({ d, m, reload }: { d: Data; m: C.Mov; reload: () => void }) {
  const [ed, setEd] = useState(false), [sure, setSure] = useState(false);
  const [v, setV] = useState(toInput(Math.abs(m.valor))), [ds, setDs] = useState(m.descricao ?? ""), [dt, setDt] = useState(m.data);
  const entra = ["renda", "extra", "emprestimo"].includes(m.tipo) || (m.tipo === "ajuste" && m.valor > 0);
  const parc = m.parcela_id ? d.ps.find(p => p.id === m.parcela_id) : null;
  const comp = parc ? d.comps.find(c => c.id === parc.compromisso_id) : null;
  const titulo = m.descricao || (m.tipo === "gasto" ? nomeGrupo(d, m.grupo_id) : m.tipo === "renda" ? d.rendas.find(r => r.id === m.renda_id)?.nome : comp ? `${comp.credor} (${parc!.numero}ª parcela)` : ROTULO[m.tipo]);
  const sub = [ROTULO[m.tipo], m.tipo === "gasto" && m.descricao ? nomeGrupo(d, m.grupo_id) : "", m.tipo === "transferencia" ? `${nomeConta(d, m.conta_id)} → ${nomeConta(d, m.conta_destino_id)}` : nomeConta(d, m.conta_id)].filter(Boolean).join(" · ");
  if (ed) return <div style={{ display: "grid", gap: 8, padding: "10px 0", borderBottom: "1px solid var(--line)" }}>
    <div className="grid2"><input inputMode="decimal" value={v} onChange={e => setV(e.target.value)} aria-label="Valor" /><input type="date" value={dt} onChange={e => setDt(e.target.value)} /></div>
    <input value={ds} onChange={e => setDs(e.target.value)} placeholder="Descrição" maxLength={80} />
    <div style={{ display: "flex", gap: 8 }}>
      <button className="btn sm ok" onClick={async () => {
        const nv = cents(v); if (!nv) return;
        await sb.from("movimentos").update({ valor: m.tipo === "ajuste" && m.valor < 0 ? -nv : nv, descricao: ds.trim() || null, data: dt }).eq("id", m.id);
        setEd(false); reload();
      }}>Salvar</button><button className="btn sm" onClick={() => setEd(false)}>Cancelar</button></div>
  </div>;
  return <div className="row">
    <span><span className="mut">{dm(m.data)}</span> {titulo}<br /><span className="mut" style={{ fontSize: 13 }}>{sub}</span></span>
    <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
      <b className="num" style={{ color: entra ? "var(--ok)" : undefined }}>{entra ? "+" : m.tipo === "transferencia" ? "" : "−"}{brl(Math.abs(m.valor))}</b>
      <button className="btn sm" onClick={() => setEd(true)} aria-label="Editar">✎</button>
      <button className={"btn sm" + (sure ? " pri" : "")} onClick={async () => {
        if (!sure) { setSure(true); setTimeout(() => setSure(false), 4000); return; }
        await sb.from("movimentos").delete().eq("id", m.id); reload();
      }}>{sure ? "Apagar?" : "×"}</button></span>
  </div>;
}
