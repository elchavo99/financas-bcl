"use client";
import { useEffect, useRef, useState } from "react";
import { dm, isoDe, mascaraData } from "@/lib/ui";

/** Data sempre em dd/mm/aaaa (o campo nativo segue o idioma do aparelho). Entrega "AAAA-MM-DD", ou "" se incompleta ou inválida. */
export default function CampoData({ value, onChange, label }: { value: string; onChange: (iso: string) => void; label?: string }) {
  const [txt, setTxt] = useState(value ? dm(value) : "");
  const nativo = useRef<HTMLInputElement>(null);
  useEffect(() => { if (value) setTxt(t => (isoDe(t) === value ? t : dm(value))); }, [value]);
  const invalida = txt.length === 10 && !isoDe(txt);
  return <span style={{ position: "relative", display: "block", width: "100%" }}>
    <input type="text" inputMode="numeric" placeholder="dd/mm/aaaa" autoComplete="off" value={txt} aria-label={label} aria-invalid={invalida}
      style={{ paddingRight: 38, borderColor: invalida ? "var(--bad)" : undefined }}
      onChange={e => { const t = mascaraData(e.target.value); setTxt(t); onChange(isoDe(t)); }} />
    <input ref={nativo} type="date" tabIndex={-1} aria-hidden="true" value={value} onChange={e => { if (e.target.value) onChange(e.target.value); }}
      style={{ position: "absolute", right: 0, bottom: 0, width: 38, height: "100%", padding: 0, border: 0, opacity: 0, pointerEvents: "none" }} />
    <button type="button" aria-label="Abrir calendário" onClick={e => { e.preventDefault(); try { nativo.current?.showPicker(); } catch { nativo.current?.focus(); } }}
      style={{ position: "absolute", right: 0, top: 0, width: 38, height: "100%", border: 0, background: "none", color: "var(--mut)", cursor: "pointer", display: "grid", placeItems: "center" }}>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><rect x="1.75" y="2.75" width="12.5" height="11.5" rx="2" /><path d="M1.75 6.5h12.5M5 1v3M11 1v3" /></svg>
    </button>
  </span>;
}
