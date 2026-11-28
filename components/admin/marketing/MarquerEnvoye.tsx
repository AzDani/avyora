"use client";

import { useActionState } from "react";
import { marquerEnvoye, type Retour } from "@/lib/actions/prospection";

/** Le bouton « Marquer envoyé » d'un prospect Instagram prêt (/admin/marketing/prospection) : tu as envoyé le message à la main. */
export default function MarquerEnvoye({ id }: { id: string }) {
  const [r, action, enCours] = useActionState<Retour | null, FormData>(marquerEnvoye, null);
  return (
    <form action={action} className="mb-1.5 flex flex-col gap-1">
      <input type="hidden" name="id" value={id} />
      <button type="submit" disabled={enCours} className="inline-flex min-h-9 items-center justify-center rounded-lg bg-[#d9486e] px-3 text-[13px] font-semibold text-white hover:bg-[#c03a5e] disabled:opacity-60">
        {enCours ? "…" : "Marquer envoyé"}
      </button>
      {r && <p role={r.ok ? "status" : "alert"} className={"text-[12px] " + (r.ok ? "text-[#0b7a53]" : "text-[#b42318]")}>{r.message}</p>}
    </form>
  );
}
