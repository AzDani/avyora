"use client";

import { useEffect, useRef, useState } from "react";
import type { ApercuAnonyme } from "@/lib/estimateur/apercu";

/**
 * L'aperçu d'un estimateur DÉTAILLÉ pour un visiteur sans compte (08/12/2026) : les réponses partent à
 * `POST /api/estimateur/apercu` (groupées à ~0,4 s), la fourchette arrondie et les grands postes reviennent. La
 * dernière réponse reste affichée pendant le calcul suivant. Inactif (`actif` faux, un compte) : aucune requête.
 */
export function useApercuDetaille(actif: boolean, entree: { ctx: unknown; sel: unknown; custom?: unknown }): { apercu: ApercuAnonyme | null; calcul: boolean } {
  const cle = actif ? JSON.stringify(entree) : "";
  const [etat, setEtat] = useState<{ cle: string; apercu: ApercuAnonyme | null } | null>(null);
  const cache = useRef(new Map<string, ApercuAnonyme | null>());
  useEffect(() => {
    if (!cle) return;
    const vu = cache.current.get(cle);
    if (vu !== undefined) { setEtat({ cle, apercu: vu }); return; }
    let vivant = true;
    const id = window.setTimeout(() => {
      fetch("/api/estimateur/apercu", { method: "POST", headers: { "Content-Type": "application/json" }, body: cle, credentials: "same-origin" })
        .then(async (r) => (r.ok ? ((await r.json()) as { apercu: ApercuAnonyme | null }).apercu : Promise.reject(new Error(String(r.status)))))
        .then((a) => {
          if (cache.current.size > 80) cache.current.clear();
          cache.current.set(cle, a);
          if (vivant) setEtat({ cle, apercu: a });
        })
        .catch(() => { /* réseau ou plafond : la dernière réponse reste */ });
    }, 400);
    return () => { vivant = false; window.clearTimeout(id); };
  }, [cle]);
  return { apercu: actif ? etat?.apercu ?? null : null, calcul: actif && etat?.cle !== cle };
}
