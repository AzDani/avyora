import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { lireContenu, type Contenu } from "@/lib/reseaux/regles.mjs";

/**
 * L'Agent Réseaux (28/11/2026) : la lecture des contenus préparés (table de la migration 0023). Tant que la migration n'est
 * pas appliquée, la lecture lève une ErreurReseaux avec `migrationAbsente` (la page le dit calmement). Le site ne publie rien :
 * les contenus sont importés depuis le Mac de Daniel (scripts/reseaux.mjs).
 */
export const TABLE_RESEAUX = "admin_reseaux_contenus";
const COLONNES = "cle, type, titre, episode, corps, plateformes, prevu_le, heure, fichier, legende, hashtags, commentaire_epingle, titres_youtube, statut, publie_le, stats, ordre, lien";

export class ErreurReseaux extends Error {
  readonly migrationAbsente: boolean;
  constructor(message: string, migrationAbsente: boolean) { super(message); this.migrationAbsente = migrationAbsente; }
}
export const tableAbsente = (e: { code?: string; message?: string }) => e.code === "42P01" || e.code === "PGRST205" || /does not exist|could not find the table/i.test(e.message ?? "");

/** Tous les contenus (1 000 au plus), propres. Lève si la table n'existe pas. */
export async function lireReseaux(): Promise<Contenu[]> {
  const lire = (cols: string) => supabaseAdmin().from(TABLE_RESEAUX).select(cols)
    .order("ordre", { ascending: true, nullsFirst: false }).order("prevu_le", { ascending: true, nullsFirst: false }).limit(1000);
  let { data, error } = await lire(COLONNES);
  // la colonne `lien` arrive avec la migration 0024 : tant qu'elle manque, on relit sans elle (la page reste lisible)
  if (error && !tableAbsente(error) && /lien/.test(error.message ?? "")) ({ data, error } = await lire(COLONNES.replace(", lien", "")));
  if (error) throw new ErreurReseaux(error.message, tableAbsente(error));
  return ((data ?? []) as unknown[]).map(lireContenu).filter((c): c is Contenu => !!c);
}
