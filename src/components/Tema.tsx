"use client";
import { useEffect, useState } from "react";

const KEY = "financas-bcl-tema";
/** Segue o aparelho até a pessoa escolher; a escolha fica guardada neste aparelho. O script em layout.tsx aplica antes de desenhar a tela. */
export default function Tema() {
  const [escuro, setEscuro] = useState<boolean | null>(null);
  useEffect(() => {
    const t = document.documentElement.dataset.tema;
    setEscuro(t ? t === "escuro" : matchMedia("(prefers-color-scheme: dark)").matches);
  }, []);
  if (escuro === null) return null;
  return <button type="button" className="btn sm" onClick={() => {
    const novo = escuro ? "claro" : "escuro";
    document.documentElement.dataset.tema = novo; setEscuro(!escuro);
    try { localStorage.setItem(KEY, novo); } catch {}
  }}>{escuro ? "Modo claro" : "Modo escuro"}</button>;
}
