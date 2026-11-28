import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { AGENTS_JOURNAL, lireEntree, type AgentJournal, type EntreeJournal } from "@/lib/journal/regles.mjs";

/**
 * Le journal des agents de la salle Marketing (28/11/2026) : la lecture (table de la migration 0021). Tant que la migration
 * n'est pas appliquée, la lecture lève une ErreurJournal avec `migrationAbsente` (les bureaux le disent). Lecture seule : le
 * journal est écrit par les tâches du Mac de Daniel (scripts/journal-agent.mjs).
 */
export const TABLE_JOURNAL = "admin_agents_journal";
const COLONNES = "le, agent, jour, resume, faits, chiffres, attend, prochaine";

export class ErreurJournal extends Error {
  readonly migrationAbsente: boolean;
  constructor(message: string, migrationAbsente: boolean) { super(message); this.migrationAbsente = migrationAbsente; }
}

export type JournalAgents = {
  /** La dernière tournée de chaque agent (absente = il n'a encore rien écrit). */
  derniers: Partial<Record<AgentJournal, EntreeJournal>>;
  /** Les tournées des 7 derniers jours, les plus récentes d'abord (le bilan de la semaine). */
  semaine: EntreeJournal[];
};

const tableAbsente = (e: { code?: string; message?: string }) => e.code === "42P01" || e.code === "PGRST205" || /does not exist|could not find the table/i.test(e.message ?? "");

/** La dernière tournée de chaque agent et celles des 7 derniers jours. Lève si la table n'existe pas. */
export async function lireJournal(maintenant = new Date()): Promise<JournalAgents> {
  const t = () => supabaseAdmin().from(TABLE_JOURNAL);
  const [semaine, ...derniers] = await Promise.all([
    t().select(COLONNES).gte("le", new Date(maintenant.getTime() - 7 * 864e5).toISOString()).order("le", { ascending: false }).limit(300),
    ...AGENTS_JOURNAL.map((a) => t().select(COLONNES).eq("agent", a).order("le", { ascending: false }).limit(1).maybeSingle()),
  ]);
  for (const x of [semaine, ...derniers]) if (x.error) throw new ErreurJournal(x.error.message, tableAbsente(x.error));
  const res: JournalAgents = { derniers: {}, semaine: ((semaine.data ?? []) as unknown[]).map(lireEntree).filter((e): e is EntreeJournal => !!e) };
  AGENTS_JOURNAL.forEach((a, i) => { const e = lireEntree(derniers[i].data); if (e && e.agent === a) res.derniers[a] = e; });
  return res;
}

/** Les N dernières tournées d'un agent, les plus récentes d'abord (pages Marketing · SEO et Réseaux). Lève si la table n'existe pas. */
export async function lirePassages(agent: AgentJournal, n = 7): Promise<EntreeJournal[]> {
  const { data, error } = await supabaseAdmin().from(TABLE_JOURNAL).select(COLONNES).eq("agent", agent).order("le", { ascending: false }).limit(n);
  if (error) throw new ErreurJournal(error.message, tableAbsente(error));
  return ((data ?? []) as unknown[]).map(lireEntree).filter((e): e is EntreeJournal => !!e && e.agent === agent);
}
