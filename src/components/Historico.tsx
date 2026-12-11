"use client";
import * as C from "@/lib/caixa";
import { type Data, brl, mLabel, tetoEm } from "@/lib/ui";

export default function Historico({ d }: { d: Data }) {
  const comprasIds = new Set(d.comps.filter(c => c.grupo_id).map(c => c.id));
  const meses = [...new Set([
    ...d.movs.filter(m => m.tipo === "gasto").map(m => m.mes),
    ...d.ps.filter(p => comprasIds.has(p.compromisso_id)).map(p => p.mes),
  ])].sort().slice(-12);
  if (!meses.length) return <><h2>Histórico</h2><p className="mut">Começa com o primeiro gasto.</p></>;
  const por = Object.fromEntries(meses.map(m => [m, C.gastoGrupos(m, d.movs, d.comps, d.ps)]));
  const rows = d.gruposTodos.filter(g => meses.some(m => por[m][g.id]));
  const ent = (m: string) => d.movs.filter(x => x.mes === m && ["renda", "extra", "emprestimo"].includes(x.tipo)).reduce((a, x) => a + x.valor, 0);
  return (
    <>
      <h2 style={{ marginTop: 4 }}>Real gasto por grupo</h2>
      <p className="mut">Por mês de competência: parcela conta no mês em que vence. Vermelho passou do teto.</p>
      <div className="scroll card" style={{ padding: 0 }}><table>
        <thead><tr><th>Grupo</th>{meses.map(m => <th key={m}>{mLabel(m)}</th>)}</tr></thead>
        <tbody>
          {rows.map(g => <tr key={g.id}><td>{g.nome}</td>{meses.map(m => {
            const v = por[m][g.id] ?? 0, t = tetoEm(d.tetos, g.id, m);
            return <td key={m} className={!g.poupanca && v > t ? "over" : ""}>{v ? brl(v) : "–"}</td>;
          })}</tr>)}
          <tr><td><b>Total gasto</b></td>{meses.map(m => <td key={m}><b>{brl(Object.values(por[m]).reduce((a, v) => a + v, 0))}</b></td>)}</tr>
          <tr><td><b>Entrou</b></td>{meses.map(m => <td key={m} style={{ color: "var(--ok)" }}>{brl(ent(m))}</td>)}</tr>
        </tbody>
      </table></div>
    </>
  );
}
