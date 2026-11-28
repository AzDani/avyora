import { AGENTS_JOURNAL, jourParis, type AgentJournal } from "@/lib/journal/regles.mjs";
import type { JournalAgents } from "@/lib/data/journal";
import type { ResumeProspection } from "@/lib/prospection/statuts";
import type { Etat, IdPiece, RappelProspection } from "@/lib/bureaux/donnees";

/**
 * « Où mettre ton énergie aujourd'hui » (28/11/2026) : la liste du jour de Daniel, courte et honnête. Une ligne n'apparaît que
 * s'il y a vraiment quelque chose à faire, et disparaît une fois faite. Fichier PUR : rien ici ne lit la base.
 *
 * Dans l'ordre (décision de Dani) :
 * 1. automatique, depuis les données du site : le go des e-mails de prospection (la même règle et le même texte que la bulle
 *    « ❗ »), les prospects intéressés à rappeler, ceux qui ont écrit, les artisans et les avis à valider ;
 * 2. ce que les agents attendent de lui : les lignes « attend » de leur tournée DU JOUR (heure de Paris), préfixées par l'agent ;
 * 3. la routine fixe, à cocher (table de la migration 0022) : cochée, elle disparaît jusqu'au lendemain.
 * Le panneau du bureau montre tout ; le bloc des bureaux en montre PLAFOND_LISTE_JOUR, puis « + N autres ».
 */

/** La routine fixe de Daniel. Pour changer le texte : ici. Pour ajouter une ligne : une nouvelle clé (minuscules, chiffres, tirets). */
export const ROUTINE_CEO: readonly { cle: string; texte: string }[] = [
  { cle: "reseaux-15min", texte: "Répondre aux commentaires et messages sur tes réseaux (15 min)" },
];
export const estCleRoutine = (v: unknown): v is string => typeof v === "string" && ROUTINE_CEO.some((r) => r.cle === v);

/** Au-delà, le bloc affiche « + N autres » ; rien n'est perdu dans le panneau du bureau. */
export const PLAFOND_LISTE_JOUR = 8;

export type LigneJour = {
  texte: string;
  /** L'agent qui l'attend (« Prospection », « SEO », « Réseaux »), affiché discrètement devant ; null pour le reste. */
  agent: string | null;
  /** La vraie page de l'admin ; null s'il n'y en a pas. */
  lien: string | null;
  /** La pièce de la scène qui s'ouvre au clic, et le bureau d'agent de la salle Marketing s'il y en a un. */
  piece: IdPiece;
  poste: AgentJournal | null;
  etat: Etat;
  /** La ligne de routine : sa clé, et si la case peut se cocher (false tant que la migration 0022 n'est pas appliquée). */
  routine: { cle: string; cochable: boolean } | null;
};
export type ListeJour = { lignes: LigneJour[]; plafond: number; autres: number };

const NOMS_AGENTS: Record<AgentJournal, string> = { prospection: "Prospection", seo: "SEO", reseaux: "Réseaux" };
/** La sous-page de l'admin de chaque agent de la salle Marketing (Marketing › Prospection, SEO, Réseaux, depuis le 28/11/2026). */
export const LIENS_AGENTS: Record<AgentJournal, string> = { prospection: "/admin/marketing/prospection", seo: "/admin/marketing/seo", reseaux: "/admin/marketing/reseaux" };
const s = (n: number) => (n > 1 ? "s" : "");

/**
 * Une ligne de l'Agent Prospection qui parle du go ou du lot d'e-mails (« Go pour le lot du 28 novembre », « 20 e-mails préparés :
 * ils attendent ton go », « Valider les e-mails du jour »). La règle calculée (bulle « ❗ ») fait foi à sa place, qu'elle affiche
 * une ligne ou non (limite du jour atteinte, e-mails déjà partis). Une ligne qui parle des relances reste : la bulle ne les compte pas.
 */
export function parleDuGo(texte: string): boolean {
  if (/relanc/i.test(texte)) return false;
  return /\bgo\b|\blots?\b|valider les e-?mails|e-?mails?\b[^.]*(prêts?|préparés?|à envoyer|à valider)/i.test(texte);
}
/** Une ligne de l'Agent Prospection qui demande de rappeler un intéressé : la base les compte déjà (« Rappeler N prospects intéressés »). */
export const parleDUnInteresse = (texte: string) => /rappel/i.test(texte) && /int[ée]ress/i.test(texte);

export type SourcesListeJour = {
  /** La bulle « ❗ » Prospection (lib/bureaux/donnees.ts, rappelProspection) : sa première ligne est le go des e-mails. */
  rappel: RappelProspection | null;
  /** Les prospects (migration 0019) ; null = illisible (les lignes de l'agent restent alors telles quelles). */
  prospection: ResumeProspection | null;
  /** Les candidatures d'artisans en attente de validation (null = illisible), et celles en retard. */
  artisansAValider: number | null;
  artisansEnRetard: number;
  /** Les avis clients à valider (compteAModerer) ; null = illisible. */
  avisAValider: number | null;
  journal: JournalAgents | null;
  /** Les clés de routine cochées aujourd'hui (migration 0022) ; null = table absente ou illisible (pas de case). */
  routineCochee: string[] | null;
  maintenant: Date;
};

export function listeDuJour(src: SourcesListeJour): ListeJour {
  const { rappel, prospection: p, artisansAValider, artisansEnRetard, avisAValider, journal, routineCochee, maintenant } = src;
  const lignes: LigneJour[] = [];
  const auto = (texte: string, piece: IdPiece, lien: string | null, etat: Etat = "attention", poste: AgentJournal | null = null) =>
    lignes.push({ texte, agent: null, lien, piece, poste, etat, routine: null });

  // 1. Automatique, depuis les données du site
  if (rappel?.emails) auto(rappel.lignes[0], "marketing", LIENS_AGENTS.prospection, "attention", "prospection");
  // « intéressé » seulement : un rendez-vous (« rdv ») est déjà calé, il n'est pas à rappeler ; « a répondu » = un message à lire
  const interesses = p?.parStatut.interesse ?? 0, ecrits = p?.parStatut.repondu ?? 0;
  if (interesses) auto(`Rappeler ${interesses} prospect${s(interesses)} intéressé${s(interesses)}`, "marketing", LIENS_AGENTS.prospection, "attention", "prospection");
  if (ecrits) auto(`Répondre à ${ecrits} prospect${s(ecrits)} qui t'${ecrits > 1 ? "ont" : "a"} écrit`, "marketing", LIENS_AGENTS.prospection, "attention", "prospection");
  if (artisansAValider) auto(`${artisansAValider} artisan${s(artisansAValider)} à valider`, "attente", "/admin/artisans", artisansEnRetard ? "critique" : "attention");
  if (avisAValider) auto(`${avisAValider} avis client${s(avisAValider)} à valider`, "devis", "/admin/avis");

  // 2. Ce que les agents attendent de toi : leur tournée du jour seulement (heure de Paris) ; les lignes calmes (« vide ») n'y vont pas
  const auj = jourParis(maintenant), vus = new Set(lignes.map((l) => l.texte));
  for (const agent of AGENTS_JOURNAL) {
    const e = journal?.derniers[agent];
    if (!e || e.jour !== auj) continue;
    for (const [texte, etat] of e.attend) {
      if (etat === "vide" || vus.has(texte)) continue;
      // la base fait foi pour le go et les intéressés de l'Agent Prospection (quand elle se lit)
      if (agent === "prospection" && p && (parleDuGo(texte) || parleDUnInteresse(texte))) continue;
      vus.add(texte);
      lignes.push({ texte, agent: NOMS_AGENTS[agent], lien: LIENS_AGENTS[agent], piece: "marketing", poste: agent, etat, routine: null });
    }
  }

  // 3. La routine : cochée aujourd'hui, elle disparaît jusqu'au lendemain ; sans la migration 0022, elle s'affiche sans case
  for (const r of ROUTINE_CEO) {
    if (routineCochee?.includes(r.cle)) continue;
    lignes.push({ texte: r.texte, agent: null, lien: null, piece: "bureau", poste: null, etat: "bon", routine: { cle: r.cle, cochable: routineCochee !== null } });
  }

  return { lignes, plafond: PLAFOND_LISTE_JOUR, autres: Math.max(0, lignes.length - PLAFOND_LISTE_JOUR) };
}
