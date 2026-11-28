"use server";

import { getAdmin, getUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { journaliser } from "@/lib/audit";
import { jourParis } from "@/lib/journal/regles.mjs";
import { TABLE_ROUTINE, tableRoutineAbsente } from "@/lib/data/routine";
import { estCleRoutine } from "@/lib/bureaux/liste-du-jour";

/**
 * La routine du CEO (migration 0022, 28/11/2026) : Daniel coche « fait » dans « Où mettre ton énergie aujourd'hui » (bureaux 3D,
 * depuis le Mac ou le téléphone). Réservée à l'admin. Le jour est celui de Paris, calculé ici (jamais envoyé par le navigateur) :
 * la case vaut pour aujourd'hui, la ligne revient demain. Rien d'autre n'est écrit.
 */
export type Retour = { ok: boolean; message: string };

async function garde(): Promise<{ id: string } | null> {
  const admin = await getAdmin();
  if (admin) return admin;
  const user = await getUser();
  if (user) await journaliser("acces_refuse", { userId: user.id, email: user.email, payload: { cible: "admin:routine" } });
  return null;
}

export async function cocherRoutine(_: Retour | null, f: FormData): Promise<Retour> {
  const admin = await garde();
  if (!admin) return { ok: false, message: "Réservé à l'admin." };
  const cle = f.get("cle");
  if (!estCleRoutine(cle)) return { ok: false, message: "Ligne de routine inconnue." };
  const jour = jourParis(new Date());
  const { error } = await supabaseAdmin().from(TABLE_ROUTINE).upsert({ cle, jour }, { onConflict: "cle,jour", ignoreDuplicates: true });
  if (error) return { ok: false, message: tableRoutineAbsente(error) ? "Pas enregistré : la migration 0022 est-elle appliquée ?" : "Pas enregistré : réessaie." };
  await journaliser("action_admin", { userId: admin.id, payload: { action: "routine_cochee", cle, jour } });
  return { ok: true, message: "C'est fait pour aujourd'hui." };
}
