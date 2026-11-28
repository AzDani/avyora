"use server";

import { revalidatePath } from "next/cache";
import { getAdmin, getUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { journaliser } from "@/lib/audit";
import { TABLE_RESEAUX } from "@/lib/data/reseaux";
import { estCle, marquage, peutMarquerPublie } from "@/lib/reseaux/regles.mjs";

/**
 * L'Agent Réseaux (28/11/2026) : la seule écriture du site, réservée à l'admin. Daniel a publié lui-même une vidéo ou un
 * carrousel (sur YouTube, TikTok, Instagram) ; il coche « Marquer publié ». Le site ne publie RIEN sur aucun réseau.
 * Mêmes règles que scripts/reseaux.mjs marquer (lib/reseaux/regles.mjs) : la date de publication est posée par le serveur.
 */
export type Retour = { ok: boolean; message: string };

export async function marquerPublie(_: Retour | null, f: FormData): Promise<Retour> {
  const admin = await getAdmin();
  if (!admin) {
    const user = await getUser();
    if (user) await journaliser("acces_refuse", { userId: user.id, email: user.email, payload: { cible: "admin:reseaux" } });
    return { ok: false, message: "Réservé à l'admin." };
  }
  const cle = f.get("cle");
  if (!estCle(cle)) return { ok: false, message: "Demande illisible." };
  const { data, error } = await supabaseAdmin().from(TABLE_RESEAUX).select("statut, publie_le").eq("cle", cle).maybeSingle();
  if (error) return { ok: false, message: "Pas enregistré : la migration 0023 est-elle appliquée ?" };
  if (!data) return { ok: false, message: "Contenu introuvable." };
  if (data.statut === "publie") return { ok: false, message: "Déjà marqué publié." };
  if (!peutMarquerPublie(data.statut)) return { ok: false, message: "Ce contenu est abandonné : il ne se marque pas publié." };
  const m = marquage(data, "publie");
  if (!m.maj) return { ok: false, message: m.erreur };
  const { error: e2 } = await supabaseAdmin().from(TABLE_RESEAUX).update(m.maj).eq("cle", cle).eq("statut", data.statut);
  if (e2) return { ok: false, message: "Pas enregistré : réessaie." };
  await journaliser("action_admin", { userId: admin.id, payload: { action: "reseaux_publie", contenu: cle, avant: data.statut } });
  revalidatePath("/admin/marketing");
  revalidatePath("/admin/marketing/reseaux");
  return { ok: true, message: "Noté : publié." };
}
