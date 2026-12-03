import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { analyser, lireLigne, SEUILS, type BilanSentinelle, type EvenementSecu } from "@/lib/securite/sentinelle";

/**
 * L'Agent Sentinelle : la lecture des événements de sécurité (activity_log, type « secu:* ») des 30 derniers jours, puis le
 * bilan (lib/securite/sentinelle.ts). Lecture seule, clé service_role côté serveur. Les chargements du barème, nombreux et
 * sans intérêt au-delà de 24 h, ne sont lus que sur la dernière journée.
 */
const PLAFOND = 5000;

export function adminsConfigures(): string[] {
  return (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
}

export async function lireEvenementsSecu(maintenant = new Date()): Promise<EvenementSecu[]> {
  const depuis = new Date(maintenant.getTime() - SEUILS.joursHistoriqueAdmin * 864e5).toISOString();
  const hier = new Date(maintenant.getTime() - 864e5).toISOString();
  const sb = supabaseAdmin();
  const cols = "created_at, type, user_id, payload";
  const [{ data: a, error: e1 }, { data: b, error: e2 }] = await Promise.all([
    sb.from("activity_log").select(cols).like("type", "secu:%").neq("type", "secu:bareme_charge").gte("created_at", depuis).order("created_at", { ascending: false }).limit(PLAFOND),
    sb.from("activity_log").select(cols).eq("type", "secu:bareme_charge").gte("created_at", hier).order("created_at", { ascending: false }).limit(PLAFOND),
  ]);
  if (e1 || e2) throw new Error("Lecture du journal de sécurité impossible : " + (e1 ?? e2)?.message);
  return [...(a ?? []), ...(b ?? [])].map(lireLigne).filter((e): e is EvenementSecu => !!e);
}

export async function bilanSentinelle(maintenant = new Date()): Promise<BilanSentinelle> {
  return analyser(await lireEvenementsSecu(maintenant), adminsConfigures(), maintenant);
}
