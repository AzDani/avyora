import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { jourParis } from "@/lib/journal/regles.mjs";

/**
 * La routine du CEO (migration 0022, 28/11/2026) : la lecture des cases cochées AUJOURD'HUI (heure de Paris). Tant que la
 * migration n'est pas appliquée, la lecture lève une ErreurRoutine avec `migrationAbsente` : les bureaux affichent alors la
 * ligne sans case. L'écriture est l'action admin lib/actions/routine.ts.
 */
export const TABLE_ROUTINE = "admin_routine_ceo";

export class ErreurRoutine extends Error {
  readonly migrationAbsente: boolean;
  constructor(message: string, migrationAbsente: boolean) { super(message); this.migrationAbsente = migrationAbsente; }
}

/** Postgres « relation does not exist » (42P01) ou PostgREST « table introuvable » (PGRST205). */
export const tableRoutineAbsente = (e: { code?: string; message?: string }) => e.code === "42P01" || e.code === "PGRST205" || /does not exist|could not find the table/i.test(e.message ?? "");

/** Les clés de routine cochées aujourd'hui (heure de Paris). Lève si la table n'existe pas. */
export async function lireRoutine(maintenant = new Date()): Promise<string[]> {
  const { data, error } = await supabaseAdmin().from(TABLE_ROUTINE).select("cle").eq("jour", jourParis(maintenant)).limit(50);
  if (error) throw new ErreurRoutine(error.message, tableRoutineAbsente(error));
  return ((data ?? []) as { cle: unknown }[]).map((l) => l.cle).filter((c): c is string => typeof c === "string");
}
