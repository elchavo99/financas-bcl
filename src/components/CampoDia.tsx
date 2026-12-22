"use client";
/** Dia do mês (1 a 31), salvo ao sair do campo. Vazio = sem data. */
export default function CampoDia({ texto, nome, dia, onSave, onErro }: { texto: string; nome: string; dia: number | null; onSave: (dia: number | null) => void; onErro: (m: string) => void }) {
  return <label className="mut" style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13, marginTop: 6 }}>{texto}
    <input key={dia ?? ""} type="number" inputMode="numeric" min={1} max={31} placeholder="—" defaultValue={dia ?? ""} style={{ width: 64, textAlign: "center" }} aria-label={`${texto}: ${nome}`}
      onBlur={e => {
        const t = e.target.value.trim(), v = t ? Math.round(+t) : null;
        if (v === dia) return;
        if (v !== null && !(v >= 1 && v <= 31)) { onErro("O dia vai de 1 a 31."); e.target.value = String(dia ?? ""); return; }
        onSave(v);
      }} /></label>;
}
