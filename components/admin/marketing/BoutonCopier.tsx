"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Le bouton « Copier » des pages Marketing (Réseaux d'abord) : copie un texte prêt à coller dans TikTok, Instagram ou YouTube.
 * Pensé pour le téléphone : grande cible, le résultat est annoncé (lecteurs d'écran compris). Si le presse-papiers est
 * refusé par le navigateur, on retombe sur l'ancienne méthode (zone de texte cachée), puis on le dit.
 */
export default function BoutonCopier({ texte, libelle = "Copier", quoi }: { texte: string; libelle?: string; quoi: string }) {
  const [etat, setEtat] = useState<"" | "ok" | "echec">("");
  const minuteur = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (minuteur.current) clearTimeout(minuteur.current); }, []);

  async function copier() {
    let ok = false;
    try {
      await navigator.clipboard.writeText(texte);
      ok = true;
    } catch {
      const zone = document.createElement("textarea");
      zone.value = texte;
      zone.setAttribute("readonly", "");
      zone.style.position = "fixed";
      zone.style.opacity = "0";
      document.body.appendChild(zone);
      zone.select();
      try { ok = document.execCommand("copy"); } catch { ok = false; }
      zone.remove();
    }
    setEtat(ok ? "ok" : "echec");
    if (minuteur.current) clearTimeout(minuteur.current);
    minuteur.current = setTimeout(() => setEtat(""), 2500);
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={copier}
        aria-label={`${libelle} : ${quoi}`}
        className={
          "inline-flex min-h-11 min-w-[5.5rem] items-center justify-center gap-1.5 rounded-xl border px-3.5 text-[14px] font-semibold transition-colors " +
          (etat === "ok" ? "border-[#0b7a53] bg-[#0b7a53] text-white" : "border-brand-600 bg-surface text-brand-700 hover:bg-brand-50")
        }
      >
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          {etat === "ok" ? <path d="m3.5 8.5 3 3 6-7" /> : <><rect x="5" y="5" width="8.5" height="8.5" rx="1.5" /><path d="M11 5V3.5A1.5 1.5 0 0 0 9.5 2h-6A1.5 1.5 0 0 0 2 3.5v6A1.5 1.5 0 0 0 3.5 11H5" /></>}
        </svg>
        {etat === "ok" ? "Copié" : libelle}
      </button>
      <span role="status" aria-live="polite" className={etat === "echec" ? "text-[12.5px] text-[#b42318]" : "sr-only"}>
        {etat === "ok" ? `${quoi} copié` : etat === "echec" ? "Copie refusée : appuie longuement sur le texte pour le copier." : ""}
      </span>
    </span>
  );
}
