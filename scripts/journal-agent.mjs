/**
 * Le journal des agents de la salle Marketing (28/11/2026) : à la fin de chaque tournée, la tâche Claude Code du Mac de Daniel
 * (Agent Prospection, Agent SEO, Agent Réseaux) écrit ce qu'elle a fait. Les bureaux 3D l'affichent quand Daniel clique sur
 * le bureau de l'agent. Table admin_agents_journal (migration 0021), clé service_role lue dans .env.local et jamais affichée.
 *
 *   node scripts/journal-agent.mjs ecrire <fichier.json>   valide STRICTEMENT puis écrit une tournée
 *   node scripts/journal-agent.mjs dernier <agent>         la dernière tournée de l'agent (prospection | seo | reseaux), ou null
 *
 * Le fichier de « ecrire » :
 *   {
 *     "agent": "prospection",                                   prospection | seo | reseaux (obligatoire)
 *     "jour": "2026-11-28",                                     facultatif : aujourd'hui (heure de Paris) si absent
 *     "resume": "12 réponses lues · 2 STOP · 20 e-mails préparés",   obligatoire, 300 caractères au plus
 *     "faits":  [["12 réponses lues", "bon"], ["2 STOP enregistrés", "vide"]],      12 lignes [texte ≤ 160, état] au plus
 *     "chiffres": { "E-mails préparés": 20, "Réponses lues": 12 },                  8 paires au plus (nombre ou texte ≤ 40)
 *     "attend": [["Go pour le lot du 28 novembre", "attention"]],                   12 lignes au plus
 *     "prochaine": "demain 8 h"                                                       80 caractères au plus
 *   }
 * état d'une ligne : critique | attention | bon | vide. Une clé inconnue est refusée. Les chiffres numériques s'additionnent
 * dans le bilan de la semaine : y mettre des comptes (« E-mails préparés »), pas des moyennes.
 *
 * Les sorties sont du JSON sur stdout ; une erreur sort en JSON sur stderr avec le code 1. Les règles sont celles du site :
 * lib/journal/regles.mjs, une seule copie.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { AGENTS_JOURNAL, lireEntree, validerEntree } from "../lib/journal/regles.mjs";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const TABLE = "admin_agents_journal";
const COLONNES = "id, le, agent, jour, resume, faits, chiffres, attend, prochaine";

/** Le contenu du fichier → { entree } ou { erreurs } (sans toucher à la base). */
export function preparerEcriture(texte, maintenant = new Date()) {
  let o;
  try { o = JSON.parse(texte); } catch (e) { return { erreurs: ["JSON illisible : " + (e instanceof Error ? e.message : String(e))] }; }
  return validerEntree(o, maintenant);
}

function lireEnv() {
  const env = {};
  for (const l of readFileSync(join(RACINE, ".env.local"), "utf8").split("\n")) {
    const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return env;
}

async function client() {
  const { createClient } = await import("@supabase/supabase-js");
  const env = lireEnv();
  if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("NEXT_PUBLIC_SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY absent de .env.local.");
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
}

const sortir = (o) => console.log(JSON.stringify(o, null, 2));
const migration = (e) => (/does not exist|could not find the table/i.test(e.message ?? "") ? " (la migration 0021 est-elle appliquée ?)" : "");

async function principal(args) {
  const [cmd, arg] = args;
  if (cmd === "ecrire") {
    if (!arg) throw new Error("Usage : node scripts/journal-agent.mjs ecrire <fichier.json>");
    const r = preparerEcriture(readFileSync(arg, "utf8"));
    if (r.erreurs) throw new Error("Tournée refusée : " + r.erreurs.join(" · "));
    const { data, error } = await (await client()).from(TABLE).insert(r.entree).select(COLONNES).single();
    if (error) throw new Error(error.message + migration(error));
    return sortir({ ok: true, id: data.id, ...lireEntree(data) });
  }
  if (cmd === "dernier") {
    if (!AGENTS_JOURNAL.includes(arg)) throw new Error(`Usage : node scripts/journal-agent.mjs dernier <${AGENTS_JOURNAL.join(" | ")}>`);
    const { data, error } = await (await client()).from(TABLE).select(COLONNES).eq("agent", arg).order("le", { ascending: false }).limit(1).maybeSingle();
    if (error) throw new Error(error.message + migration(error));
    return sortir(data ? { id: data.id, ...lireEntree(data) } : null);
  }
  throw new Error("Sous-commandes : ecrire <fichier.json> · dernier <prospection | seo | reseaux>");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  principal(process.argv.slice(2)).catch((e) => {
    console.error(JSON.stringify({ erreur: e instanceof Error ? e.message : String(e) }));
    process.exit(1);
  });
}
