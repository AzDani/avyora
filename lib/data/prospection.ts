import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { estCanal, estCible, estStatut, resumerProspection, type Prospect, type ResumeProspection } from "@/lib/prospection/statuts";

/**
 * L'Agent Prospection (28/11/2026) : la lecture. Table de la migration 0019 ; tant qu'elle n'est pas appliquée, la lecture
 * lève une ErreurProspection avec `migrationAbsente` (la salle Marketing et /admin/marketing le disent). Lecture seule :
 * le site n'envoie aucun e-mail de prospection.
 *
 * Les colonnes canal et instagram arrivent avec la migration 0021 : tant qu'elle n'est pas appliquée, la lecture se rabat
 * sur les colonnes de 0019 (tout le monde est alors « email ») au lieu de tomber.
 */
export const TABLE_PROSPECTS = "admin_prospects";

export class ErreurProspection extends Error {
  readonly migrationAbsente: boolean;
  constructor(message: string, migrationAbsente: boolean) { super(message); this.migrationAbsente = migrationAbsente; }
}

type Ligne = {
  id: string; email: string | null; canal?: string; instagram?: string | null; entreprise: string; contact: string | null; cible: string; metier: string | null; commune: string | null; ville: string | null;
  lot: string | null; envoye_le: string | null; relance_le: string | null; reponse_le: string | null; statut: string; note: string | null; maj_le: string;
};
const COLONNES_0019 = "id, email, entreprise, contact, cible, metier, commune, ville, lot, envoye_le, relance_le, reponse_le, statut, note, maj_le";
const COLONNES = "id, email, canal, instagram, entreprise, contact, cible, metier, commune, ville, lot, envoye_le, relance_le, reponse_le, statut, note, maj_le";

/** Postgres « column does not exist » (42703) : la migration 0021 n'est pas encore appliquée. */
export const colonneAbsente = (e: { code?: string; message?: string }) => e.code === "42703" || /column .* does not exist/i.test(e.message ?? "");
/** Postgres « relation does not exist » (42P01) ou PostgREST « table introuvable » (PGRST205). */
const tableAbsente = (e: { code?: string; message?: string }) => !colonneAbsente(e) && (e.code === "42P01" || e.code === "PGRST205" || /does not exist|could not find the table/i.test(e.message ?? ""));

/** Tous les prospects et leur résumé, les derniers envoyés d'abord. Lève si la table n'existe pas. */
export async function lireProspection(maintenant = new Date()): Promise<ResumeProspection> {
  const lire = (colonnes: string) => supabaseAdmin().from(TABLE_PROSPECTS).select(colonnes)
    .order("envoye_le", { ascending: false, nullsFirst: false }).order("cree_le", { ascending: false }).limit(5000);
  let { data, error } = await lire(COLONNES);
  if (error && colonneAbsente(error)) ({ data, error } = await lire(COLONNES_0019));
  if (error) throw new ErreurProspection(error.message, tableAbsente(error));
  const prospects: Prospect[] = ((data ?? []) as unknown as Ligne[])
    .filter((l) => estStatut(l.statut) && estCible(l.cible))
    .map((l) => ({
      id: l.id, email: l.email, canal: estCanal(l.canal) ? l.canal : "email", instagram: l.instagram ?? null, entreprise: l.entreprise, contact: l.contact, cible: l.cible as Prospect["cible"], metier: l.metier, commune: l.commune, ville: l.ville,
      lot: l.lot, envoyeLe: l.envoye_le, relanceLe: l.relance_le, reponseLe: l.reponse_le, statut: l.statut as Prospect["statut"], note: l.note, majLe: l.maj_le,
    }));
  return resumerProspection(prospects, maintenant);
}
