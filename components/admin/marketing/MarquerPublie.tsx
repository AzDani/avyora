"use client";

import { useActionState } from "react";
import { marquerPublie, type Retour } from "@/lib/actions/reseaux";

/** Le bouton « Marquer publié » d'un contenu de l'Agent Réseaux (/admin/marketing/reseaux) : tu l'as publié toi-même. */
export default function MarquerPublie({ cle, titre }: { cle: string; titre: string }) {
  const [r, action, enCours] = useActionState<Retour | null, FormData>(marquerPublie, null);
  return (
    <form action={action} className="flex flex-col gap-1">
      <input type="hidden" name="cle" value={cle} />
      <button type="submit" disabled={enCours} aria-label={`Marquer publié : ${titre}`} className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#d9486e] px-4 text-[14px] font-semibold text-white hover:bg-[#c03a5e] disabled:opacity-60">
        {enCours ? "…" : "Marquer publié"}
      </button>
      {r && <p role={r.ok ? "status" : "alert"} className={"text-[12.5px] " + (r.ok ? "text-[#0b7a53]" : "text-[#b42318]")}>{r.message}</p>}
    </form>
  );
}
