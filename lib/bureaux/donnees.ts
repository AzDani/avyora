import type { AdminInscrit, AdminPlan } from "@/lib/data/admin";
import type { ArtisanListe, DemandeAdmin } from "@/lib/data/reseau";
import { dureeVisite, type EnLigne, type Journee } from "@/lib/presence";
import { depuis, nomPage, type DemandeAccompagnement } from "@/lib/admin/outils";
import { joursAvantFinDecennale } from "@/lib/reseau/artisan";
import { aujourdhuiParis } from "@/lib/reseau/candidature";
import { labelMetier } from "@/lib/reseau/metiers";
import { LIMITES_SUPABASE, LIMITES_VERCEL, SEUIL_ATTENTION, SEUIL_CRITIQUE, poids } from "@/lib/bureaux/limites";
import type { MesureServeurs } from "@/lib/bureaux/serveurs";
import type { BilanSentinelle } from "@/lib/securite/sentinelle";
import { dateExpiration, dollars, jaugesClaude, joursAvantExpiration, releveVieux, type AppelsMois, type ReleveClaude } from "@/lib/bureaux/claude";
import { NOMS_STATUTS, attenteEnvoi, limiteEnvoisDuJour, nomLot, partisAujourdhui, type ResumeProspection } from "@/lib/prospection/statuts";
import { position, seoEnService, type ResumeSeo } from "@/lib/seo/resume";
import { bilanSemaine, jourParis, type AgentJournal, type EntreeJournal, type LigneJournal } from "@/lib/journal/regles.mjs";
import type { JournalAgents } from "@/lib/data/journal";
import { LIENS_AGENTS, listeDuJour, type ListeJour } from "@/lib/bureaux/liste-du-jour";
import { MODES_RDV, TYPES_RDV, heureParis, jourDepuisLundi, libelle, lundiParis, montant, parMois, totalMensuel, totalTexte, type Charge, type EntreesStripe, type RendezVous } from "@/lib/admin/gestion";

/**
 * Les bureaux virtuels (/admin/bureaux, 27/11/2026) : l'étage en 3D où chaque pièce est une activité d'AVYORA.
 * Ce fichier est PUR : il transforme ce que l'admin sait déjà lire (inscrits, plans, demandes, artisans, devis, présence)
 * en contenu de pièces. Rien ici ne lit la base ; `app/api/admin/bureaux/route.ts` fait les lectures.
 *
 * Une source illisible (null) ne fait pas tomber l'étage : sa pièce passe « pas encore en service » avec une ligne
 * qui le dit. Aucun montant n'est inventé : la comptabilité et le planning arrivent à l'étape suivante.
 * Tous les textes sont du texte brut : la page les échappe avant de les afficher.
 */

export type Etat = "critique" | "attention" | "bon" | "vide";
/** [titre, détail, couleur de la pastille, mot de la pastille] */
export type Ligne = [string, string, Etat, string];
export type IdPiece =
  | "accueil" | "accompagnement" | "reunion" | "projets" | "plan" | "attente" | "atelier" | "devis" | "bureau" | "marketing" | "caisse" | "archives" | "serveurs" | "claude" | "securite";

/** Une jauge de la salle des serveurs : part utilisée (0 à 1), ou null si elle ne se mesure pas encore. */
/** `mot` : ce qu'affiche la pastille quand la jauge n'est pas mesurée (sinon « à brancher »). */
export type Jauge = { cle: string; hote: "Supabase" | "Vercel" | "Claude Code" | "API Claude"; nom: string; part: number | null; texte: string; mot?: string };

export type PieceBureaux = {
  etat: Etat;
  /** Le chiffre de l'étiquette (0 = pas de chiffre). */
  nb: number;
  /** Jamais de montant « à aller chercher » tant qu'il ne vient pas d'une vraie vente. */
  euro: null;
  kpis: [string, string][];
  titre: string;
  liste: Ligne[];
  conseil: string;
  /** Combien de personnes la pièce montre (la page plafonne). */
  gens: number;
  /** La vraie page de l'admin derrière cette pièce. */
  lien: string | null;
  /** Salles des serveurs et de Claude Code : les jauges, dessinées sur l'écran mural. */
  jauges?: Jauge[];
  /** Accueil : tous les visiteurs passés aujourd'hui (heure de Paris), du plus récent au plus ancien ; null = historique illisible. */
  visiteursJour?: VisiteurJourBureaux[] | null;
};

/** Un visiteur du jour, prêt à afficher : un membre (son pseudo ou son e-mail, lien vers sa fiche) ou « Visiteur sans compte ». */
export type VisiteurJourBureaux = { qui: string; lien: string | null; lieu: string; heures: string; duree: string; pages: string; plus: number };
/** Au-delà, la liste du panneau est coupée (le total reste juste). */
export const MAX_VISITEURS_JOUR = 150;

export type DonneesBureaux = {
  genereLe: string;
  pieces: Record<IdPiece, PieceBureaux>;
  /** Les trois premières choses à faire, triées par ce qui rapporte : [pièce, texte, ce que ça apporte]. (Le bloc « Où mettre ton
   *  énergie aujourd'hui » de la scène montre désormais `listeJour` ; ceci reste pour l'ancienne scène et les tests.) */
  priorites: [IdPiece, string, string][];
  /** « Où mettre ton énergie aujourd'hui » : la liste du jour de Daniel (lib/bureaux/liste-du-jour.ts). */
  listeJour: ListeJour;
  /** Les rendez-vous de cette semaine et de la suivante, pour la salle de réunion : j = jours depuis le lundi (heure de France). */
  rdvs: RdvBureaux[];
  /** Les agents qui travaillent déjà pour de vrai : leur état et leurs tâches (les autres restent « à créer »). */
  agents: Partial<Record<IdPiece, AgentBureaux>>;
  /** Les cabines de la salle Marketing : true = l'agent est construit et en service (son robot est plein, plus un hologramme). */
  cabines: { prospection: boolean; seo: boolean; reseaux: boolean };
  /** Les trois bureaux de la salle Marketing, chacun cliquable dans la scène : la journée, le bilan, ce qui t'attend. */
  agentsMarketing: Record<AgentJournal, PosteMarketing>;
  /** La bulle « ❗ » au-dessus de l'Agent Prospection : des e-mails attendent ton go (et des messages Instagram, à envoyer à
   *  la main). null = rien n'attend, ou la table des prospects ne se lit pas : pas de bulle. */
  rappelProspection: RappelProspection | null;
};
/** emails : les e-mails à envoyer AUJOURD'HUI (prêts, dans la limite du jour) ; instagram : les messages à envoyer à la main ;
 *  lignes : le texte de la bulle, une ou deux lignes. */
export type RappelProspection = { emails: number; instagram: number; lignes: string[] };
/**
 * Le panneau d'un bureau de la salle Marketing (clic sur le bonhomme ou son bureau) :
 * - resume / tournee / faits / chiffres : la dernière tournée (son résumé, son heure, ce qu'il a fait, ses chiffres) ;
 * - bilan : les chiffres de la semaine ; attend : ce qui attend une action de Daniel ; prochaine : la prochaine tournée.
 * Sans tournée : resume dit « Pas encore de tournée » (« À créer » pour un agent pas encore construit) et tournee est null.
 */
export type PosteMarketing = {
  etat: AgentBureaux["etat"];
  resume: string;
  tournee: string | null;
  faits: LigneJournal[];
  chiffres: [string, string][];
  bilan: [string, string][];
  attend: LigneJournal[];
  prochaine: string;
  /** Sa sous-page de l'admin (« Ouvrir dans l'admin » de son bureau) : /admin/marketing/prospection, /seo ou /reseaux. */
  lien: string;
};
export type AgentBureaux = { etat: "travail" | "attend" | "repos" | "creer"; fait: string; taches: Ligne[] };
export type RdvBureaux = { j: number; h: string; qui: string; quoi: string; mode: string; sujet: string; confirme: boolean; cr: "envoye" | "a_relire" | null };

export type SourcesBureaux = {
  inscrits: AdminInscrit[];
  plans: AdminPlan[] | null;
  demandes: DemandeAccompagnement[] | null;
  artisans: ArtisanListe[] | null;
  devis: DemandeAdmin[] | null;
  avisAModerer: number | null;
  enLigne: EnLigne | null;
  journee: Journee | null;
  /** La mesure des fichiers et de la base (lib/bureaux/serveurs.ts) ; null si elle n'a pas pu se faire. */
  serveurs?: MesureServeurs | null;
  /** Compta et planning (migration 0016, Stripe) : null si illisible ; absent = pas encore lu. */
  charges?: Charge[] | null;
  entrees?: EntreesStripe | null;
  rendezVous?: RendezVous[] | null;
  /** La clé de l'API Claude est posée (les agents Rappels et Agenda peuvent travailler). */
  cleClaude?: boolean;
  /** Salle Claude Code (migration 0018) : le dernier relevé des limites et les appels du mois ; null = illisible. */
  releveClaude?: ReleveClaude | null;
  appelsClaude?: AppelsMois | null;
  /** La migration 0018 n'est pas appliquée (les deux lectures ont échoué). */
  sansTablesClaude?: boolean;
  /** Agent Prospection (migration 0019) : le résumé des prospects ; null = illisible ; absent = pas encore lu. */
  prospection?: ResumeProspection | null;
  /** La migration 0019 n'est pas appliquée (la table des prospects n'existe pas). */
  sansTableProspection?: boolean;
  /** Agent SEO (migration 0020) : le dernier relevé et le dernier rapport ; null = illisible ; absent = pas encore lu. */
  seo?: ResumeSeo | null;
  /** La migration 0020 n'est pas appliquée. */
  sansTableSeo?: boolean;
  /** Le journal des agents (migration 0021) : leurs tournées ; null = illisible ; absent = pas encore lu. */
  journal?: JournalAgents | null;
  /** La migration 0021 n'est pas appliquée (la table du journal n'existe pas). */
  sansTableJournal?: boolean;
  /** La routine du CEO (migration 0022) : les clés cochées aujourd'hui ; null = table absente ou illisible (ligne sans case). */
  routine?: string[] | null;
  /** L'Agent Sentinelle (lib/securite/sentinelle.ts) : le bilan des événements de sécurité ; null = journal illisible ; absent = pas encore lu. */
  securite?: BilanSentinelle | null;
  maintenant: Date;
};

const JOUR = 864e5;
/** À partir de combien de jours une attente devient un retard. */
export const RETARD_RAPPEL_J = 2;
export const RETARD_CANDIDATURE_J = 5;
/** Une demande de devis sans aucune réponse d'artisan au bout de ce délai est « sans réponse ». */
export const DEVIS_SANS_REPONSE_J = 2;

const s = (n: number) => (n > 1 ? "s" : "");
const joursDepuis = (iso: string, maintenant: Date) => Math.max(0, Math.floor((maintenant.getTime() - new Date(iso).getTime()) / JOUR));
const ilYA = (j: number) => (j === 0 ? "aujourd'hui" : j === 1 ? "depuis hier" : `depuis ${j} jours`);
const nomArtisan = (a: { nomCommercial: string | null; raisonSociale: string }) => a.nomCommercial || a.raisonSociale;

const piece = (p: Partial<PieceBureaux> & Pick<PieceBureaux, "etat" | "kpis" | "titre" | "liste" | "conseil">): PieceBureaux => ({ nb: 0, euro: null, gens: 0, lien: null, ...p });

/** Une pièce dont la source n'a pas pu être lue. */
const illisible = (quoi: string, kpis: [string, string][], lien: string | null): PieceBureaux =>
  piece({ etat: "vide", kpis, titre: "Lecture impossible", liste: [[quoi, "La lecture a échoué, la page réessaie dans une minute", "vide", "erreur"]], conseil: "Cette pièce reviendra toute seule dès que la lecture repasse.", lien });

export function construireBureaux(src: SourcesBureaux): DonneesBureaux {
  const { inscrits, plans, demandes, artisans, devis, avisAModerer, enLigne, journee, serveurs = null, charges = null, entrees = null, rendezVous = null, cleClaude = false, releveClaude = null, appelsClaude = null, sansTablesClaude = false, prospection = null, sansTableProspection = false, seo = null, sansTableSeo = false, journal = null, sansTableJournal = false, routine = null, securite, maintenant } = src;
  const jour = aujourdhuiParis(maintenant);
  const projets = inscrits.flatMap((i) => i.projets);
  const projets7 = projets.filter((p) => depuis([p.createdAt], 7, maintenant) === 1);

  // ── Accompagnement : les demandes de rappel pas encore traitées, les plus anciennes d'abord
  const aRappeler = (demandes ?? []).filter((d) => !d.traiteeLe).sort((a, b) => +new Date(a.recueLe) - +new Date(b.recueLe));
  const rappelsEnRetard = aRappeler.filter((d) => joursDepuis(d.recueLe, maintenant) >= RETARD_RAPPEL_J).length;
  const attenteRappel = aRappeler.length ? joursDepuis(aRappeler[0].recueLe, maintenant) : 0;
  const accompagnement = demandes === null
    ? illisible("Demandes de rappel", [["À rappeler", "—"], ["Reçues / 30 j", "—"], ["Attente max", "—"]], "/admin/accompagnement")
    : piece({
        etat: !aRappeler.length ? "bon" : rappelsEnRetard ? "critique" : "attention",
        nb: aRappeler.length,
        kpis: [["À rappeler", String(aRappeler.length)], ["Reçues / 30 j", String(depuis(demandes.map((d) => d.recueLe), 30, maintenant))], ["Attente max", aRappeler.length ? `${attenteRappel} j` : "—"]],
        titre: "À rappeler",
        liste: aRappeler.length
          ? aRappeler.slice(0, 5).map((d): Ligne => {
              const j = joursDepuis(d.recueLe, maintenant);
              return [d.prenom || d.email, [d.typeProjet, (d.besoins ?? [])[0], `demandé ${ilYA(j)}`].filter(Boolean).join(" · "), j >= RETARD_RAPPEL_J ? "critique" : "attention", j >= RETARD_RAPPEL_J ? "en retard" : "à rappeler"];
            })
          : [["Aucun rappel en attente", "Tout le monde a été rappelé", "bon", "à jour"]],
        conseil: aRappeler.length ? "Un rappel qui attend, c'est une vente qui refroidit. Commence ici." : "Rien n'attend ici : les prochaines demandes arriveront dans cette pièce.",
        gens: aRappeler.length,
        lien: "/admin/accompagnement",
      });

  // ── Projets : les inscrits et leurs estimations
  const sansType = inscrits.filter((i) => i.plan !== "admin" && !(i.profil?.tuEs ?? []).length).length;
  const parSorte = (nature: "reno" | "neuf", mode?: "rapide" | "detaille") => projets7.filter((p) => p.nature === nature && (!mode || p.mode === mode)).length;
  const ligneSorte = (nom: string, n: number): Ligne => [nom, `${n} estimation${s(n)} cette semaine`, n ? "bon" : "vide", n ? "cette semaine" : "aucune"];
  const inscrits7 = depuis(inscrits.map((i) => i.createdAt), 7, maintenant);
  const salleProjets = piece({
    etat: projets7.length ? "bon" : "attention",
    nb: projets7.length,
    kpis: [["Inscrits", String(inscrits.length)], ["Estimations / 7 j", String(projets7.length)], ["Sans « Tu es… »", String(sansType)]],
    titre: "Cette semaine",
    liste: [
      ligneSorte("Rénovation rapide", parSorte("reno", "rapide")),
      ligneSorte("Rénovation détaillée", parSorte("reno", "detaille")),
      ligneSorte("Construction neuve", parSorte("neuf")),
      ["Nouveaux inscrits", `${inscrits7} cette semaine`, inscrits7 ? "bon" : "vide", inscrits7 ? "cette semaine" : "aucun"],
    ],
    conseil: sansType ? `${sansType} compte${s(sansType)} n'${sansType > 1 ? "ont" : "a"} pas encore dit s'il${s(sansType)} ${sansType > 1 ? "sont" : "est"} particulier${s(sansType)} ou pro${s(sansType)}.` : "Tous les comptes ont rempli « Tu es… ».",
    gens: projets7.length,
    lien: "/admin/projets",
  });

  // ── Studio Plan 2D & 3D
  const studio = plans === null
    ? illisible("Plans", [["Plans dessinés", "—"], ["Cette semaine", "—"], ["Vers l'estimation", "—"]], "/admin/plans")
    : (() => {
        const crees7 = depuis(plans.map((p) => p.createdAt), 7, maintenant), repris7 = depuis(plans.map((p) => p.updatedAt), 7, maintenant);
        const estimes = plans.filter((p) => p.estimations.length > 0).length, faible = plans.length >= 3 && estimes * 3 < plans.length;
        return piece({
          etat: !plans.length ? "vide" : faible ? "attention" : "bon",
          nb: crees7,
          kpis: [["Plans dessinés", String(plans.length)], ["Cette semaine", String(crees7)], ["Vers l'estimation", String(estimes)]],
          titre: "Le parcours",
          liste: [
            ["Plans commencés", `${crees7} cette semaine`, crees7 ? "bon" : "vide", crees7 ? "ok" : "aucun"],
            ["Plans retravaillés", `${repris7} cette semaine`, repris7 ? "bon" : "vide", repris7 ? "ok" : "aucun"],
            ["Estimés depuis le plan", `${estimes} sur ${plans.length}`, faible ? "attention" : estimes ? "bon" : "vide", faible ? "faible" : estimes ? "ok" : "aucun"],
          ],
          conseil: faible ? "Peu de plans vont jusqu'à l'estimation : c'est le passage à améliorer." : "Le plan mène à l'estimation : c'est le chemin à garder fluide.",
          gens: repris7,
          lien: "/admin/plans",
        });
      })();

  // ── Salle d'attente : les candidatures d'artisans, les plus anciennes d'abord
  const enAttente = (artisans ?? []).filter((a) => a.statut === "en_attente").sort((a, b) => +new Date(a.soumiseLe) - +new Date(b.soumiseLe));
  const aCompleter = (artisans ?? []).filter((a) => a.statut === "a_completer");
  const candidaturesEnRetard = enAttente.filter((a) => joursDepuis(a.soumiseLe, maintenant) >= RETARD_CANDIDATURE_J).length;
  const zone = (a: { departements: string[] }) => ((a.departements ?? []).length ? `dép. ${a.departements.slice(0, 2).join(", ")}${a.departements.length > 2 ? "…" : ""}` : "zone non précisée");
  const attente = artisans === null
    ? illisible("Candidatures", [["À examiner", "—"], ["À compléter", "—"], ["Attente max", "—"]], "/admin/artisans")
    : piece({
        etat: candidaturesEnRetard ? "critique" : enAttente.length ? "attention" : "bon",
        nb: enAttente.length,
        kpis: [["À examiner", String(enAttente.length)], ["À compléter", String(aCompleter.length)], ["Attente max", enAttente.length ? `${joursDepuis(enAttente[0].soumiseLe, maintenant)} j` : "—"]],
        titre: enAttente.length ? "Ils attendent ta réponse" : "Les candidatures",
        liste: enAttente.length || aCompleter.length
          ? [
              ...enAttente.slice(0, 4).map((a): Ligne => {
                const j = joursDepuis(a.soumiseLe, maintenant);
                return [nomArtisan(a), `${zone(a)} · ${ilYA(j)}`, j >= RETARD_CANDIDATURE_J ? "critique" : "attention", a.appelLe ? "à examiner" : "à appeler"];
              }),
              ...aCompleter.slice(0, Math.max(1, 5 - Math.min(4, enAttente.length))).map((a): Ligne => [nomArtisan(a), `${zone(a)} · dossier renvoyé à l'artisan`, "vide", "à compléter"]),
            ]
          : [["Aucune candidature en attente", "Personne n'attend ta réponse", "bon", "à jour"]],
        conseil: enAttente.length ? "Un artisan qui attend une semaine va s'inscrire ailleurs." : "Plus d'artisans par département, c'est plus de demandes de devis satisfaites.",
        gens: enAttente.length + aCompleter.length,
        lien: "/admin/artisans",
      });

  // ── Atelier : les artisans validés
  const valides = (artisans ?? []).filter((a) => a.statut === "valide");
  const visibles = valides.filter((a) => !a.masqueLe), masques = valides.filter((a) => a.masqueLe);
  const decennales = valides.map((a) => ({ a, j: joursAvantFinDecennale(a.decennaleFin, jour) })).filter((x) => x.j <= 30).sort((x, y) => x.j - y.j);
  const expirees = decennales.filter((x) => x.j < 0).length;
  const majs = valides.filter((a) => a.majDemandee);
  const signales = new Set([...decennales.map((x) => x.a.id), ...majs.map((a) => a.id), ...masques.map((a) => a.id)]);
  const aJour = valides.filter((a) => !signales.has(a.id)).length;
  const atelier = artisans === null
    ? illisible("Artisans", [["Validés", "—"], ["Masqués", "—"], ["Décennales à refaire", "—"]], "/admin/artisans")
    : piece({
        etat: !valides.length ? "vide" : expirees ? "critique" : decennales.length || majs.length ? "attention" : "bon",
        nb: visibles.length,
        kpis: [["Validés", String(visibles.length)], ["Masqués", String(masques.length)], ["Décennales à refaire", String(decennales.length)]],
        titre: decennales.length || majs.length ? "À surveiller" : "Le réseau",
        liste: valides.length
          ? [
              ...decennales.slice(0, 3).map(({ a, j }): Ligne => [nomArtisan(a), j < 0 ? `Décennale expirée depuis ${-j} jour${s(-j)}` : j === 0 ? "Décennale expire aujourd'hui" : `Décennale expire dans ${j} jour${s(j)}`, j < 0 ? "critique" : "attention", "à relancer"]),
              ...majs.slice(0, 2).map((a): Ligne => [nomArtisan(a), "Mise à jour de sa fiche demandée", "attention", "à valider"]),
              ...masques.slice(0, 2).map((a): Ligne => [nomArtisan(a), "Masqué du réseau", "vide", "masqué"]),
              ...(aJour ? [[`${aJour} ${signales.size ? "autre" + s(aJour) + " " : ""}artisan${s(aJour)}`, "Dossier à jour", "bon", "ok"] as Ligne] : []),
            ].slice(0, 6)
          : [["Aucun artisan validé", "Le réseau commence par la salle d'attente", "vide", "vide"]],
        conseil: "Plus d'artisans par département, c'est plus de demandes de devis satisfaites.",
        gens: visibles.length,
        lien: "/admin/artisans",
      });

  // ── Salle des devis
  const devis30 = (devis ?? []).filter((d) => depuis([d.created_at], 30, maintenant) === 1);
  const sansArtisan = devis30.filter((d) => d.reponses.length === 0);
  const sansReponse = devis30.filter((d) => d.reponses.length > 0 && d.reponses.every((r) => r.statut === "envoyee") && joursDepuis(d.created_at, maintenant) >= DEVIS_SANS_REPONSE_J);
  const nbAvis = avisAModerer ?? 0;
  const ligneDevis = (d: DemandeAdmin): Ligne => {
    const repondu = d.reponses.filter((r) => r.statut !== "envoyee").length, n = d.reponses.length;
    const titre = `${(d.metiers ?? []).slice(0, 2).map(labelMetier).join(", ") || "Demande"} · ${d.ville || d.departement}`;
    if (!n) return [titre, `${d.prenom} · aucun artisan dans la zone`, "attention", "zone vide"];
    const calme = repondu === 0 && joursDepuis(d.created_at, maintenant) >= DEVIS_SANS_REPONSE_J;
    return [titre, `${d.prenom} · ${repondu} réponse${s(repondu)} sur ${n} artisan${s(n)}, ${ilYA(joursDepuis(d.created_at, maintenant))}`, calme ? "attention" : "bon", calme ? "à relancer" : repondu ? "ok" : "envoyée"];
  };
  const salleDevis = devis === null
    ? illisible("Demandes de devis", [["Demandes / 30 j", "—"], ["Sans réponse", "—"], ["Avis à modérer", nbAvis ? String(nbAvis) : "—"]], "/admin/devis")
    : piece({
        etat: nbAvis || sansArtisan.length || sansReponse.length ? "attention" : "bon",
        nb: devis30.length,
        kpis: [["Demandes / 30 j", String(devis30.length)], ["Sans réponse", String(sansArtisan.length + sansReponse.length)], ["Avis à modérer", String(nbAvis)]],
        titre: "En ce moment",
        liste: [
          ...(nbAvis ? [[`${nbAvis} avis à modérer`, "En attente de ta validation", "attention", "à publier"] as Ligne] : []),
          ...devis30.slice(0, nbAvis ? 4 : 5).map(ligneDevis),
          ...(!nbAvis && !devis30.length ? [["Aucune demande ce mois-ci", "Les demandes de devis arriveront ici", "vide", "calme"] as Ligne] : []),
        ],
        conseil: nbAvis ? "Un avis publié rassure le prochain client : valide-les vite." : "Chaque demande sans artisan montre un département où recruter.",
        gens: devis30.length,
        lien: nbAvis ? "/admin/avis" : "/admin/devis",
      });

  // ── Accueil : les visiteurs en ligne (un onglet ouvert sur le site dans les 90 dernières secondes)
  const inscritsDuJour = inscrits.filter((i) => aujourdhuiParis(new Date(i.createdAt)) === jour).length;
  const accueil = piece({
    etat: enLigne ? "bon" : "vide",
    nb: enLigne?.total ?? 0,
    kpis: [["En ce moment", enLigne ? String(enLigne.total) : "—"], ["Aujourd'hui", journee ? String(journee.total) : "—"], ["Inscrits du jour", String(inscritsDuJour)]],
    titre: "Où ils sont",
    liste: !enLigne
      ? [["Compteur en ligne", "Indisponible pour l'instant", "vide", "éteint"]]
      : enLigne.pages.length
        ? enLigne.pages.slice(0, 5).map((p): Ligne => [nomPage(p.chemin), `${p.n} visiteur${s(p.n)}`, "bon", "en direct"])
        : [["Personne en ce moment", "Le site est calme", "vide", "calme"]],
    conseil: "Un visiteur compté, c'est un onglet ouvert sur le site dans la dernière minute et demie. Toi, tu n'es pas compté.",
    gens: enLigne?.total ?? 0,
    lien: "/admin",
  });
  accueil.visiteursJour = journee ? visiteursDuJour(journee, inscrits) : null;



  // ── Salle de réunion : les rendez-vous de cette semaine et de la suivante (heure de France)
  const lundi = lundiParis(maintenant);
  const rdvsActifs = (rendezVous ?? []).filter((r) => r.statut !== "annule").map((r) => ({ r, t: new Date(r.debut), j: jourDepuisLundi(new Date(r.debut), lundi) })).filter((x) => x.j >= 0 && x.j < 14);
  const aConfirmer = rdvsActifs.filter((x) => x.r.statut === "a_confirmer" && x.t > maintenant);
  const aRelire = (rendezVous ?? []).filter((r) => r.compteRendu === "a_relire");
  const rdvs: RdvBureaux[] = rdvsActifs.map(({ r, t, j }) => ({ j, h: heureParis(t), qui: r.client, quoi: libelle(TYPES_RDV, r.type), mode: libelle(MODES_RDV, r.mode), sujet: r.sujet ?? "", confirme: r.statut !== "a_confirmer", cr: r.compteRendu === "aucun" ? null : r.compteRendu }));
  // ── Salle des serveurs : où en est AVYORA face aux limites de Supabase et de Vercel
  const salle = salleServeurs(serveurs, inscrits, maintenant);
  const jaugeHaute = (salle.jauges ?? []).filter((j) => j.part != null && j.part >= SEUIL_ATTENTION).sort((a, b) => (b.part ?? 0) - (a.part ?? 0))[0];
  // ── Salle Claude Code : les limites de Claude Code, les crédits de l'API, la clé
  const salleIa = salleClaude(releveClaude, appelsClaude, cleClaude, sansTablesClaude, maintenant);
  const iaHaute = (salleIa.jauges ?? []).filter((j) => j.part != null && j.part >= SEUIL_CRITIQUE).sort((a, b) => (b.part ?? 0) - (a.part ?? 0))[0];
  const joursCle = joursAvantExpiration(maintenant);
  // ── Ton bureau : ce qui t'attend, trié par ce qui rapporte
  const sansArtisanTous = sansArtisan.length;
  const rappel = rappelProspection(prospection, journal, maintenant);
  // `jour` : la tâche est aussi dans la liste du jour (listeJour, en tête du panneau du bureau) : elle n'est pas répétée en dessous
  const taches: { piece: IdPiece; n: number; texte: string; ou: string; gain: string; retard: number; jour?: boolean }[] = [
    { piece: "accompagnement" as const, n: aRappeler.length, texte: `Rappeler ${aRappeler.length} demande${s(aRappeler.length)} d'accompagnement`, ou: "Bureau Accompagnement", gain: "ce qui rapporte", retard: rappelsEnRetard },
    { piece: "reunion" as const, n: aConfirmer.length, texte: `Confirmer ${aConfirmer.length} rendez-vous`, ou: "Salle de réunion", gain: "ce qui rapporte", retard: 0 },
    { piece: "reunion" as const, n: aRelire.length, texte: `Relire ${aRelire.length} compte${s(aRelire.length)} rendu${s(aRelire.length)} d'appel`, ou: "Salle de réunion", gain: "ce qui rapporte", retard: 0 },
    { piece: "marketing" as const, n: prospection?.aTraiter ?? 0, texte: `Rappeler ${prospection?.aTraiter ?? 0} prospect${s(prospection?.aTraiter ?? 0)} intéressé${s(prospection?.aTraiter ?? 0)}`, ou: "Marketing · Agent Prospection", gain: "réseau", retard: 0, jour: true },
    // les e-mails qui attendent ton go : seulement quand la bulle « ❗ » est affichée (tournée du jour passée, limite du jour pas atteinte)
    { piece: "marketing" as const, n: rappel?.emails ?? 0, texte: rappel?.emails ? rappel.lignes[0] : "", ou: "Marketing · Agent Prospection", gain: "réseau", retard: 0, jour: true },
    { piece: "marketing" as const, n: prospection?.aEnvoyerParCanal.instagram ?? 0, texte: `Envoyer ${prospection?.aEnvoyerParCanal.instagram ?? 0} message${s(prospection?.aEnvoyerParCanal.instagram ?? 0)} Instagram`, ou: "Marketing · Agent Prospection", gain: "réseau", retard: 0 },
    { piece: "marketing" as const, n: seo?.sante?.graves ?? 0, texte: `Corriger ${seo?.sante?.graves ?? 0} page${s(seo?.sante?.graves ?? 0)} qui sor${(seo?.sante?.graves ?? 0) > 1 ? "tent" : "t"} de Google`, ou: "Marketing · Agent SEO", gain: "visibilité", retard: 0 },
    { piece: "marketing" as const, n: seo?.rapport?.statut === "nouveau" ? 1 : 0, texte: "Lire le rapport SEO et dire go", ou: "Marketing · Agent SEO", gain: "visibilité", retard: 0 },
    { piece: "attente" as const, n: enAttente.length, texte: `Examiner ${enAttente.length} candidature${s(enAttente.length)} d'artisan${s(enAttente.length)}`, ou: "Salle d'attente artisans", gain: "réseau", retard: candidaturesEnRetard, jour: true },
    { piece: "devis" as const, n: nbAvis, texte: `Modérer ${nbAvis} avis en attente`, ou: "Salle des devis", gain: "confiance", retard: 0, jour: true },
    { piece: "atelier" as const, n: decennales.length, texte: `Relancer ${decennales.length} décennale${s(decennales.length)}`, ou: "Atelier du réseau", gain: "réseau", retard: expirees },
    { piece: "atelier" as const, n: majs.length, texte: `Valider ${majs.length} mise${s(majs.length)} à jour d'artisan${s(majs.length)}`, ou: "Atelier du réseau", gain: "réseau", retard: 0 },
    { piece: "devis" as const, n: sansArtisanTous, texte: `${sansArtisanTous} demande${s(sansArtisanTous)} de devis sans artisan`, ou: "Un département où recruter", gain: "réseau", retard: 0 },
  ].filter((t) => t.n > 0);
  // Une limite d'hébergeur presque atteinte passe en tête : quand elle tombe, c'est tout le site qui s'arrête.
  if (jaugeHaute && jaugeHaute.part != null && jaugeHaute.part >= SEUIL_CRITIQUE)
    taches.unshift({ piece: "serveurs", n: 1, texte: `${jaugeHaute.hote} : ${jaugeHaute.nom.toLowerCase()} à ${Math.round(jaugeHaute.part * 100)} %`, ou: "Salle des serveurs · passer en Pro", gain: "le site tient", retard: 1 });
  // Un quota Claude presque épuisé, ou la clé qui expire dans le mois : ça passe aussi en tête (les agents s'arrêteraient).
  if (joursCle <= 30) taches.unshift({ piece: "claude", n: 1, texte: joursCle < 0 ? "La clé de l'API Claude a expiré" : `La clé de l'API Claude expire dans ${joursCle} jour${s(joursCle)}`, ou: "Salle Claude Code · console Anthropic", gain: "les agents tiennent", retard: joursCle < 0 ? 1 : 0 });
  if (iaHaute && iaHaute.part != null) taches.unshift({ piece: "claude", n: 1, texte: `${iaHaute.hote} : ${iaHaute.nom.toLowerCase()} à ${Math.round(iaHaute.part * 100)} %`, ou: "Salle Claude Code", gain: "pas de débordement", retard: iaHaute.part >= 1 ? 1 : 0 });
  // Une alerte de la Sentinelle passe devant tout : quelqu'un s'en prend au site en ce moment.
  if (securite && securite.niveau !== "calme") {
    const c = securite.constats[0];
    const t = { piece: "securite" as const, n: 1, texte: c.titre, ou: "Salle Sécurité · Agent Sentinelle", gain: "le site et les données restent à l'abri", retard: securite.niveau === "alerte" ? 1 : 0 };
    if (securite.niveau === "alerte") taches.unshift(t); else taches.push(t);
  }
  const aFaire = taches.reduce((t, x) => t + x.n, 0), enRetard = taches.reduce((t, x) => t + x.retard, 0);
  const listeJour = listeDuJour({ rappel, prospection, artisansAValider: artisans === null ? null : enAttente.length, artisansEnRetard: candidaturesEnRetard, avisAValider: avisAModerer, journal, routineCochee: routine, maintenant });
  const ailleurs = taches.filter((t) => !t.jour);
  const bureau = piece({
    etat: enRetard ? "critique" : aFaire ? "attention" : "bon",
    nb: aFaire,
    kpis: [["À faire", String(aFaire)], ["Qui rapportent", String(aRappeler.length)], ["En retard", String(enRetard)]],
    // sous la liste du jour (dessinée par la scène en tête du panneau), le reste des pièces, trié par ce qui rapporte
    titre: "Ailleurs dans les pièces, triée par ce qui rapporte",
    liste: !taches.length ? [["Rien ne t'attend", "Tout est à jour dans les pièces", "bon", "à jour"]]
      : ailleurs.length ? ailleurs.slice(0, 6).map((t, i): Ligne => [t.texte, t.ou, t.retard ? "critique" : i === 0 ? "attention" : "bon", String(i + 1)])
      : [["Rien d'autre", "Le reste des pièces est à jour", "bon", "à jour"]],
    conseil: taches.length ? "Tu commences par le haut de la liste, tu descends." : "Profites-en pour regarder les nouvelles estimations et les plans de la semaine.",
    lien: "/admin",
  });

  // ── Les pièces qui se branchent à l'étape suivante : rien d'inventé d'ici là
  const pros = inscrits.filter((i) => i.plan === "pro").length;
  const comptabilite = salleCompta(charges, entrees, rendezVous === null && charges === null);
  const s0 = rdvsActifs.filter((x) => x.j < 7).length;
  const reunion = rendezVous === null
    ? illisible("Rendez-vous", [["Cette semaine", "—"], ["Semaine prochaine", "—"], ["À confirmer", "—"]], "/admin/planning")
    : piece({
        etat: aConfirmer.length || aRelire.length ? "attention" : rdvsActifs.length ? "bon" : "vide",
        nb: s0,
        kpis: [["Cette semaine", String(s0)], ["Semaine prochaine", String(rdvsActifs.length - s0)], ["À confirmer", String(aConfirmer.length)]],
        titre: "Le planning",
        liste: [],
        conseil: aConfirmer.length ? "Un rendez-vous confirmé, c'est un accompagnement qui se tient : réponds vite aux créneaux en attente." : rdvsActifs.length ? "Après chaque appel, colle la transcription : l'agent rédige le compte rendu." : "Aucun rendez-vous : cale-les depuis les demandes de rappel.",
        gens: Math.min(4, rdvsActifs.filter((x) => x.j === jourDepuisLundi(maintenant, lundi)).length),
        lien: "/admin/planning",
      });
  const marketing = salleMarketing(prospection, sansTableProspection, seo, sansTableSeo, journal);
  const agentProspection = agentMarketing(prospection);
  const reno = projets.filter((p) => p.nature === "reno").length, traitees = (demandes ?? []).filter((d) => d.traiteeLe).length;
  const dossiers = projets.length + (devis?.length ?? 0) + (plans?.length ?? 0);
  const archives = piece({
    etat: "bon",
    nb: dossiers,
    kpis: [["Estimations", String(projets.length)], ["Demandes de devis", devis ? String(devis.length) : "—"], ["Plans", plans ? String(plans.length) : "—"]],
    titre: "Les rayons",
    liste: [
      ["Estimations rénovation", `${reno} dossier${s(reno)}`, "bon", "classé"],
      ["Estimations neuf", `${projets.length - reno} dossier${s(projets.length - reno)}`, "bon", "classé"],
      ...(devis ? [["Demandes de devis", `${devis.length} dossier${s(devis.length)}`, "bon", "classé"] as Ligne] : []),
      ...(plans ? [["Plans", `${plans.length} dossier${s(plans.length)}`, "bon", "classé"] as Ligne] : []),
      ...(demandes ? [["Rappels traités", `${traitees} dossier${s(traitees)}`, "bon", "classé"] as Ligne] : []),
    ],
    conseil: "Chaque rayon rouvre la vraie liste dans l'admin.",
    lien: "/admin/projets",
  });

  const priorites: DonneesBureaux["priorites"] = taches.length
    ? taches.slice(0, 3).map((t) => [t.piece, t.texte, t.gain])
    : [["projets", "Rien ne t'attend : regarde les estimations de la semaine", "à jour"]];

  return {
    genereLe: maintenant.toISOString(),
    pieces: { accueil, accompagnement, reunion, projets: salleProjets, plan: studio, attente, atelier, devis: salleDevis, bureau, marketing, caisse: comptabilite, archives, serveurs: salle, claude: salleIa, securite: salleSecurite(securite) },
    priorites,
    listeJour,
    rdvs,
    agents: { ...agentsBureaux(rendezVous, cleClaude, maintenant), ...(agentProspection ? { marketing: agentProspection } : {}), ...(securite !== undefined ? { securite: agentSentinelle(securite) } : {}) },
    cabines: { prospection: !!agentProspection, seo: seoEnService(seo) || !!journal?.derniers.seo, reseaux: !!journal?.derniers.reseaux },
    agentsMarketing: postesMarketing({ journal, sansTableJournal, prospection, sansTableProspection, seo, maintenant }),
    rappelProspection: rappel,
  };
}

const pct = (part: number) => (part > 0 && part < 0.01 ? "< 1 %" : `${Math.round(part * 100)} %`);
const etatPart = (part: number | null): Etat => (part == null ? "vide" : part >= SEUIL_CRITIQUE ? "critique" : part >= SEUIL_ATTENTION ? "attention" : "bon");

let nomsPays: Intl.DisplayNames | null = null;
const nomPays = (code?: string) => {
  if (!code) return "";
  try { nomsPays ??= new Intl.DisplayNames(["fr"], { type: "region" }); return nomsPays.of(code) ?? code; } catch { return code; }
};

/** L'historique du jour (lib/presence.ts) mis en lignes pour le panneau de l'Accueil : qui, d'où, à quelle heure, quelles pages. */
export function visiteursDuJour(journee: Journee, inscrits: AdminInscrit[]): VisiteurJourBureaux[] {
  const comptes = new Map(inscrits.map((i) => [i.id, i]));
  return journee.visiteurs.slice(0, MAX_VISITEURS_JOUR).map((v) => {
    const c = v.userId ? comptes.get(v.userId) : undefined;
    const a = heureParis(new Date(v.arrivee)), d = heureParis(new Date(v.dernier));
    return {
      qui: v.userId ? c?.username || c?.email || "Membre connecté" : "Visiteur sans compte",
      lien: v.userId ? `/admin/inscrits/${v.userId}` : null,
      lieu: [v.ville, nomPays(v.pays)].filter(Boolean).join(", ") || "Lieu inconnu",
      heures: a === d ? a : `${a} → ${d}`,
      duree: dureeVisite(v.arrivee, v.dernier),
      pages: v.pages.slice(-3).map(nomPage).join(" → "),
      plus: Math.max(0, v.pages.length - 3),
    };
  });
}

/** Les jauges et la pièce « Salle des serveurs ». Ce qui ne se mesure pas encore le dit, sans chiffre inventé. */
export function salleServeurs(m: MesureServeurs | null, inscrits: AdminInscrit[], maintenant: Date): PieceBureaux {
  const planS = m?.planSupabase ?? "gratuit", planV = m?.planVercel ?? "gratuit", L = LIMITES_SUPABASE[planS];
  const actifs = inscrits.filter((i) => i.lastSignIn && depuis([i.lastSignIn], 30, maintenant) === 1).length;
  const jauges: Jauge[] = [
    m?.fichiers
      ? { cle: "fichiers", hote: "Supabase", nom: "Photos et fichiers", part: m.fichiers.octets / L.fichiers, texte: `${m.fichiers.partiel ? "au moins " : ""}${poids(m.fichiers.octets)} sur ${poids(L.fichiers)} · ${m.fichiers.nb} fichier${s(m.fichiers.nb)}` }
      : { cle: "fichiers", hote: "Supabase", nom: "Photos et fichiers", part: null, texte: "Mesure impossible pour l'instant" },
    m?.base != null
      ? { cle: "base", hote: "Supabase", nom: "Base de données", part: m.base / L.base, texte: `${poids(m.base)} sur ${poids(L.base)}` }
      : { cle: "base", hote: "Supabase", nom: "Base de données", part: null, texte: m ? "Migration 0015 à appliquer" : "Mesure impossible pour l'instant" },
    L.actifs
      ? { cle: "actifs", hote: "Supabase", nom: "Comptes actifs ce mois", part: actifs / L.actifs, texte: `${actifs.toLocaleString("fr-FR")} sur ${L.actifs.toLocaleString("fr-FR")} · connectés depuis 30 jours` }
      : { cle: "actifs", hote: "Supabase", nom: "Comptes actifs ce mois", part: null, texte: `${actifs.toLocaleString("fr-FR")} connectés depuis 30 jours` },
    { cle: "envoi-supabase", hote: "Supabase", nom: "Données envoyées", part: null, texte: `Limite ${poids(L.envoi)} par mois · clé d'accès à créer` },
    { cle: "envoi-vercel", hote: "Vercel", nom: "Données envoyées", part: null, texte: `Limite ${poids(LIMITES_VERCEL[planV].envoi)} par mois · clé d'accès à créer` },
  ];
  const mesurees = jauges.filter((j) => j.part != null), haute = Math.max(0, ...mesurees.map((j) => j.part ?? 0));
  const etat: Etat = !mesurees.length ? "vide" : etatPart(haute);
  const nomPlan = (p: string) => (p === "pro" ? "Pro" : "gratuit");
  return piece({
    etat,
    nb: mesurees.length ? Math.round(haute * 100) : 0,
    kpis: jauges.slice(0, 3).map((j) => [j.nom, j.part == null ? "—" : pct(j.part)] as [string, string]),
    titre: `Supabase ${nomPlan(planS)} · Vercel ${nomPlan(planV)}`,
    liste: jauges.map((j): Ligne => [`${j.hote} · ${j.nom}`, j.texte, etatPart(j.part), j.part == null ? (j.cle.startsWith("envoi") ? "à brancher" : "—") : pct(j.part)]),
    conseil: etat === "critique"
      ? "Une limite est presque atteinte : quand elle tombe, la fonction concernée s'arrête jusqu'au mois suivant. Passe en Pro maintenant."
      : planV === "gratuit"
        ? "Vercel gratuit interdit l'usage commercial : AVYORA vend, le passage en Pro est à faire même si les jauges sont vertes."
        : "Les jauges passent à l'orange à 60 % et au rouge à 85 %.",
    jauges,
    lien: null,
  });
}

/** La comptabilité : les entrées Stripe du mois, les charges fixes saisies, le résultat (en euros seulement). */
export function salleCompta(charges: Charge[] | null, entrees: EntreesStripe | null, migrationAbsente: boolean): PieceBureaux {
  if (charges === null && entrees === null)
    return piece({ etat: "vide", kpis: [["Entrées du mois", "—"], ["Charges fixes", "—"], ["Résultat", "—"]], titre: "À brancher", liste: [["Compta", migrationAbsente ? "Migration 0016 à appliquer" : "Stripe et les charges ne répondent pas", "vide", "à brancher"]], conseil: "Aucun montant n'est affiché tant qu'il ne vient pas de Stripe ou de toi.", lien: "/admin/compta" });
  const total = charges ? totalMensuel(charges) : {};
  const resultat = entrees && charges ? entrees.mois.net - (total.EUR ?? 0) : null;
  const actives = (charges ?? []).filter((c) => c.actif);
  return piece({
    etat: resultat == null ? "vide" : resultat < 0 ? "attention" : "bon",
    nb: actives.length,
    kpis: [["Entrées du mois", entrees ? montant(entrees.mois.net) : "—"], ["Charges fixes", charges ? totalTexte(total) : "—"], ["Résultat", resultat == null ? "—" : montant(resultat)]],
    titre: "Ce mois-ci",
    liste: [
      entrees
        ? [`Entrées · Stripe`, `${entrees.mois.nb} paiement${s(entrees.mois.nb)} · ${montant(entrees.mois.brut)} encaissés, ${montant(entrees.mois.frais)} de frais`, entrees.mois.nb ? "bon" : "vide", entrees.mois.nb ? "encaissé" : "rien"]
        : ["Entrées · Stripe", "Stripe ne répond pas pour l'instant", "vide", "—"],
      ...actives.slice(0, 5).map((c): Ligne => [c.nom, `${montant(parMois(c), c.devise)} par mois${c.frequence === "an" ? ` (${montant(c.montantCentimes, c.devise)} par an)` : ""}`, "vide", "charge"]),
      ...(charges && !actives.length ? [["Aucune charge saisie", "Ajoute tes abonnements dans Compta", "attention", "à saisir"] as Ligne] : []),
    ],
    conseil: resultat == null ? "Il manque les entrées ou les charges pour calculer le résultat." : resultat < 0 ? "Les charges dépassent encore les entrées ce mois-ci." : "Les entrées couvrent les charges ce mois-ci.",
    lien: "/admin/compta",
  });
}

/** L'état réel des agents Rappels (accompagnement) et Agenda (salle de réunion), tiré des rendez-vous (migration 0017). */
export function agentsBureaux(rendezVous: RendezVous[] | null, cleClaude: boolean, maintenant: Date): DonneesBureaux["agents"] {
  if (!rendezVous) return {};
  const actifs = rendezVous.filter((r) => r.statut !== "annule"), avecAgents = actifs.filter((r) => r.agents);
  if (!avecAgents.length && actifs.length) return {};                     // migration 0017 pas encore appliquée : on ne dit rien
  const aVenir = actifs.filter((r) => new Date(r.debut) > maintenant);
  const fiches = aVenir.filter((r) => r.agents?.ficheLe), aRelire = actifs.filter((r) => r.compteRendu === "a_relire" && !r.agents?.compteRenduEnvoyeLe);
  const envoyes = actifs.filter((r) => r.agents?.compteRenduEnvoyeLe), rappels = actifs.filter((r) => r.agents?.rappelEnvoyeLe);
  const sansEmail = aVenir.filter((r) => r.agents && !r.agents.email), aConfirmer = aVenir.filter((r) => r.statut === "a_confirmer");
  const cle: Ligne = ["Clé de l'API Claude", "À poser dans Vercel (ANTHROPIC_API_KEY) pour que l'agent écrive", "attention", "à poser"];
  const rappelsAgent: AgentBureaux = !cleClaude
    ? { etat: "creer", fait: "Attend la clé de l'API Claude", taches: [cle] }
    : {
        etat: aRelire.length ? "attend" : aVenir.length ? "travail" : "repos",
        fait: aRelire.length ? `${aRelire.length} compte${s(aRelire.length)} rendu${s(aRelire.length)} à relire` : fiches.length ? `${fiches.length} fiche${s(fiches.length)} prête${s(fiches.length)}` : aVenir.length ? "Attend tes notes après l'appel" : "Aucun appel à préparer",
        taches: [
          ...aRelire.slice(0, 3).map((r): Ligne => [`Compte rendu · ${r.client}`, "Écrit, à relire avant l'envoi", "attention", "t'attend"]),
          ...fiches.slice(0, 3).map((r): Ligne => [`Fiche de ${r.client}`, `${libelle(TYPES_RDV, r.type)} · ${heureParis(new Date(r.debut))}`, "bon", "prête"]),
          ...(envoyes.length ? [[`${envoyes.length} compte${s(envoyes.length)} rendu${s(envoyes.length)} envoyé${s(envoyes.length)}`, "Ces deux semaines", "vide", "fait"] as Ligne] : []),
        ],
      };
  const agenda: AgentBureaux = {
    etat: aConfirmer.length || sansEmail.length ? "attend" : aVenir.length ? "travail" : "repos",
    fait: aConfirmer.length ? `${aConfirmer.length} créneau${aConfirmer.length > 1 ? "x" : ""} à confirmer` : sansEmail.length ? `${sansEmail.length} client${s(sansEmail.length)} sans e-mail` : aVenir.length ? "Rappelle les clients la veille" : "Aucun rendez-vous à venir",
    taches: [
      ...aConfirmer.slice(0, 3).map((r): Ligne => [`Confirmer · ${r.client}`, `${libelle(TYPES_RDV, r.type)} · ${heureParis(new Date(r.debut))}`, "attention", "t'attend"]),
      ...sansEmail.slice(0, 2).map((r): Ligne => [`E-mail de ${r.client}`, "Sans adresse, pas de rappel la veille", "attention", "à ajouter"]),
      ...(rappels.length ? [[`${rappels.length} rappel${s(rappels.length)} envoyé${s(rappels.length)}`, "La veille de chaque rendez-vous confirmé", "vide", "fait"] as Ligne] : []),
    ],
  };
  return { accompagnement: rappelsAgent, reunion: agenda };
}

/**
 * La salle Claude Code : les trois limites de Claude Code (relevées depuis une session Claude), les crédits de l'API
 * dépensés par les agents du site ce mois-ci, et l'expiration de la clé. Orange à 60 %, rouge à 85 % comme les serveurs.
 */
export function salleClaude(releve: ReleveClaude | null, appels: AppelsMois | null, cleClaude: boolean, sansTables: boolean, maintenant: Date): PieceBureaux {
  const jours = joursAvantExpiration(maintenant), vieux = releveVieux(releve, maintenant);
  const jauges: Jauge[] = [...jaugesClaude({ releve, appels, cleClaude, maintenant, sansTables }),
    { cle: "cle", hote: "API Claude", nom: "Clé du site", part: null, texte: jours < 0 ? "Expirée : crée-en une nouvelle dans la console Anthropic" : `Expire le ${dateExpiration()} · à renouveler dans la console Anthropic`, mot: jours < 0 ? "expirée" : `${jours} j` }];
  const mesurees = jauges.filter((j) => j.part != null), haute = Math.max(0, ...mesurees.map((j) => j.part ?? 0));
  const etatCle: Etat = jours < 0 ? "critique" : jours <= 30 ? "attention" : "bon";
  const rang = { vide: 0, bon: 1, attention: 2, critique: 3 } as const;
  let etat: Etat = !mesurees.length ? "vide" : etatPart(haute);
  if (rang[etatCle] > rang[etat]) etat = etatCle;
  if (vieux && etat === "bon") etat = "attention";
  const cle: Ligne = [`Clé de l'API · expire le ${dateExpiration()}`, jours < 0 ? "Expirée : crée-en une nouvelle dans la console Anthropic" : `Dans ${jours} jour${s(jours)} · à renouveler dans la console Anthropic`, etatCle, jours < 0 ? "expirée" : jours <= 30 ? "à renouveler" : `${jours} j`];
  const parTache = appels ? Object.entries(appels.parTache).sort((a, b) => b[1] - a[1]) : [];
  const nomTache: Record<string, string> = { compte_rendu: "Comptes rendus", fiche: "Pense-bêtes avant l'appel" };
  return piece({
    etat,
    nb: mesurees.length ? Math.round(haute * 100) : 0,
    kpis: [
      ["Fenêtre de 5 h", jauges[0].part == null ? "—" : pct(jauges[0].part)],
      ["Semaine · Fable", jauges[2].part == null ? "—" : pct(jauges[2].part)],
      ["Crédits API du mois", appels ? dollars(appels.coutMicro) : "—"],
    ],
    titre: "Forfait Max · API Claude",
    liste: [
      ...jauges.filter((j) => j.cle !== "cle").map((j): Ligne => [`${j.hote} · ${j.nom}`, j.texte, etatPart(j.part), j.part == null ? (j.mot ?? "—") : pct(j.part)]),
      cle,
      ...parTache.slice(0, 3).map(([t, n]): Ligne => [`Agents · ${nomTache[t] ?? t}`, `${n} appel${s(n)} ce mois-ci`, "vide", String(n)]),
    ],
    conseil: vieux
      ? "Le dernier relevé de Claude Code date de plus de 6 heures : le Mac était en veille ou l'app fermée. Les chiffres reviennent au prochain relevé."
      : etat === "critique"
        ? "Une limite est presque atteinte : ralentis, ou garde Fable pour ce qui en a vraiment besoin."
        : "Les jauges passent à l'orange à 60 % et au rouge à 85 %. Les crédits API se comptent appel par appel, au tarif officiel.",
    jauges,
    lien: null,
  });
}

/* ─── Marketing : l'Agent Prospection (migration 0019) ──────────────────────── */

const AGENT_RESEAUX: Ligne = ["Agent Réseaux", "Reels et publications", "vide", "à créer"];
/** La ligne de l'Agent Réseaux dans la salle Marketing : « à créer » tant qu'il n'a rien écrit au journal, en service ensuite
 *  (comme son bureau cliquable et son robot, voir postesMarketing et `cabines`). */
export function ligneReseaux(journal: JournalAgents | null): Ligne {
  const e = journal?.derniers.reseaux;
  if (!e) return AGENT_RESEAUX;
  const attend = e.attend.length;
  return ["Agent Réseaux", e.resume.length > 90 ? e.resume.slice(0, 89).trimEnd() + "…" : e.resume, attend ? "attention" : "bon", attend ? "t'attend" : "en service"];
}

/** La ligne de l'Agent SEO dans la salle Marketing : ce qu'il a relevé, ce qui t'attend. */
export function ligneSeo(r: ResumeSeo | null, sansTable: boolean): Ligne {
  if (!seoEnService(r)) return ["Agent SEO", sansTable ? "Migration 0020 à appliquer" : "Branche Search Console (mode d'emploi sur le Mac)", "vide", "à brancher"];
  const g = r!.gsc, graves = r!.sante?.graves ?? 0;
  const texte = g ? `${g.actuelle.clics} clic${s(g.actuelle.clics)} en 28 jours · position ${position(g.actuelle.position)}` : `${r!.sante!.verifiees} pages vérifiées`;
  if (graves) return ["Agent SEO", `${texte} · ${graves} page${s(graves)} hors de Google`, "attention", "à corriger"];
  if (r!.rapport?.statut === "nouveau") return ["Agent SEO", `${texte} · rapport à lire`, "attention", "t'attend"];
  return ["Agent SEO", texte, "bon", "au travail"];
}

/**
 * La salle Marketing : une cabine par agent. L'Agent Prospection est réel (les e-mails partent du Mac de Daniel, le site
 * ne fait que lire) ; SEO et Réseaux restent « à créer ». Sans la migration 0019, la pièce le dit sans planter.
 */
export function salleMarketing(p: ResumeProspection | null, sansTable: boolean, seo: ResumeSeo | null = null, sansTableSeo = false, journal: JournalAgents | null = null): PieceBureaux {
  const AGENTS_A_CREER: Ligne[] = [ligneSeo(seo, sansTableSeo), ligneReseaux(journal)];
  const seoActif = seoEnService(seo) ? 1 : 0;
  if (!p)
    return piece({
      etat: "vide",
      kpis: [["Agents actifs", seoActif ? "1" : "—"], ["E-mails envoyés", "—"], ["Réponses", "—"]],
      titre: "Une cabine par agent",
      liste: [["Agent Prospection", sansTable ? "Migration 0019 à appliquer" : "La lecture a échoué, la page réessaie dans une minute", "vide", sansTable ? "à brancher" : "erreur"], ...AGENTS_A_CREER],
      conseil: sansTable ? "Applique la migration 0019 dans Supabase : l'Agent Prospection affichera ici ses envois et les réponses." : "Cette pièce reviendra toute seule dès que la lecture repasse.",
      lien: "/admin/marketing",
    });
  const { envoyes, envoyes7, reponses, aTraiter } = p;
  return piece({
    etat: aTraiter ? "attention" : envoyes7 ? "bon" : "vide",
    nb: aTraiter || envoyes7,
    kpis: [["Agents actifs", String((envoyes ? 1 : 0) + seoActif + (journal?.derniers.reseaux ? 1 : 0))], ["E-mails envoyés", String(envoyes)], ["Réponses", String(reponses)]],
    titre: "Une cabine par agent",
    liste: [
      ["Agent Prospection", `${envoyes} e-mail${s(envoyes)} envoyé${s(envoyes)} · ${reponses} réponse${s(reponses)}`, aTraiter ? "attention" : envoyes7 ? "bon" : "vide", aTraiter ? "à traiter" : envoyes7 ? "au travail" : envoyes ? "au repos" : "prêt"],
      ...AGENTS_A_CREER,
    ],
    conseil: aTraiter
      ? `${aTraiter} prospect${s(aTraiter)} ${aTraiter > 1 ? "ont" : "a"} répondu : rappelle-${aTraiter > 1 ? "les" : "le"} tant que c'est chaud.`
      : envoyes
        ? "Une seule relance, 7 jours après le premier e-mail ; ensuite plus rien. Un STOP, et plus jamais d'e-mail à cette personne."
        : "L'agent prépare les e-mails chaque matin ; rien ne part sans ton go.",
    gens: envoyes7 ? 1 : 0,
    lien: "/admin/marketing",
  });
}

/** Où en sont les e-mails de prospection aujourd'hui (heure de Paris) : prêts (lib/prospection/statuts.ts, attenteEnvoi), premiers
 *  envois partis aujourd'hui (les relances viennent en plus et ne comptent pas), la limite du jour, et la tournée Prospection du
 *  jour (journal, migration 0021). */
export function envoisDuJour(p: ResumeProspection, journal: JournalAgents | null, maintenant: Date) {
  const { emails: prets, instagram } = attenteEnvoi(p.prospects);
  const jour = jourParis(maintenant), limite = limiteEnvoisDuJour(jour), partis = partisAujourdhui(p.prospects, maintenant);
  const tournee = journal?.derniers.prospection?.jour === jour;
  return { prets, instagram, partis, limite, tournee, possibles: Math.min(prets, Math.max(0, limite - partis)) };
}

/**
 * La bulle « ❗ » au-dessus du bonhomme Prospection : seulement quand il y a quelque chose à faire MAINTENANT (décision de Dani
 * du 28/11/2026). Il faut que la tournée Prospection du jour soit passée (le journal a une entrée datée d'aujourd'hui), puis :
 * des e-mails prêts ET la limite du jour pas atteinte (N = ce qu'il reste à envoyer aujourd'hui), et/ou des messages Instagram
 * à envoyer (sans limite). Sinon, ou table illisible : pas de bulle. Elle part d'elle-même à la relecture suivante.
 */
export function rappelProspection(p: ResumeProspection | null, journal: JournalAgents | null, maintenant: Date): RappelProspection | null {
  if (!p) return null;
  const e = envoisDuJour(p, journal, maintenant);
  if (!e.tournee) return null;
  const lignes: string[] = [];
  if (e.possibles) lignes.push(`Pense à valider les e-mails de prospection (${e.possibles} à envoyer aujourd'hui)`);
  if (e.instagram) lignes.push(`${e.possibles ? "+ " : ""}${e.instagram} message${s(e.instagram)} Instagram à envoyer`);
  return lignes.length ? { emails: e.possibles, instagram: e.instagram, lignes } : null;
}

/** L'état réel de l'Agent Prospection ; null tant que sa table ne se lit pas (il reste alors « à créer » dans la scène). */
export function agentMarketing(p: ResumeProspection | null): AgentBureaux | null {
  if (!p) return null;
  const aTraiter = p.prospects.filter((x) => x.statut === "repondu" || x.statut === "interesse");
  const stops = p.parStatut.stop;
  return {
    etat: aTraiter.length ? "attend" : p.envoyes7 ? "travail" : "repos",
    fait: aTraiter.length
      ? `${aTraiter.length} réponse${s(aTraiter.length)} à traiter`
      : p.envoyes7 ? `${p.envoyes7} e-mail${s(p.envoyes7)} envoyé${s(p.envoyes7)} en 7 jours` : "Aucun envoi ces 7 derniers jours",
    taches: [
      ...aTraiter.slice(0, 3).map((x): Ligne => [x.entreprise, [x.contact, NOMS_STATUTS[x.statut], x.commune || x.ville].filter(Boolean).join(" · "), "attention", "t'attend"]),
      ...(p.aRelancer ? [[`${p.aRelancer} relance${s(p.aRelancer)} due${s(p.aRelancer)}`, "Sans réponse depuis 7 jours", "attention", "à relancer"] as Ligne] : []),
      ...(stops ? [[`${stops} STOP à respecter`, "Plus jamais d'e-mail à ces adresses", "vide", "respecté"] as Ligne] : []),
      ...(p.dernierLot ? [[`Dernier lot · ${nomLot(p.dernierLot.lot)}`, `${p.dernierLot.nb} prospect${s(p.dernierLot.nb)} dans ce lot`, "vide", "fait"] as Ligne] : []),
    ],
  };
}

/* ─── Marketing : les trois bureaux cliquables et le journal des agents (migration 0021) ──────────────────────── */

const fmtHeure = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const fmtDate = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", weekday: "long", day: "numeric", month: "long" });
/** « aujourd'hui à 10 h 05 », « hier à 8 h 00 », « jeudi 26 novembre à 8 h 00 » (heure de Paris). */
export function quandTournee(iso: string, maintenant: Date): string {
  const t = new Date(iso), [h, m] = fmtHeure.format(t).split(":"), heure = `${Number(h)} h ${m}`;
  const j = jourParis(t), auj = jourParis(maintenant), hier = jourParis(new Date(maintenant.getTime() - JOUR));
  return `${j === auj ? "aujourd'hui" : j === hier ? "hier" : fmtDate.format(t)} à ${heure}`;
}

const texteChiffre = (v: string | number) => (typeof v === "number" ? (Number.isInteger(v) ? String(v) : v.toFixed(1).replace(".", ",")) : v);
/** Les lignes qui attendent Daniel : celles tirées des vraies données d'abord, puis celles de l'agent (sans doublon), 10 au plus. */
const fusion = (reelles: LigneJournal[], agent: LigneJournal[]) => {
  const vus = new Set(reelles.map((l) => l[0]));
  return [...reelles, ...agent.filter((l) => !vus.has(l[0]))].slice(0, 10);
};

/**
 * Les trois bureaux de la salle Marketing. La journée vient du journal (la dernière tournée) ; le bilan et « ce qui t'attend »
 * mêlent le journal et les vrais chiffres (prospects pour l'Agent Prospection, Search Console pour l'Agent SEO).
 * Migration 0021 absente : la journée le dit ; les vrais chiffres restent affichés.
 */
export function postesMarketing(src: {
  journal: JournalAgents | null; sansTableJournal: boolean; prospection: ResumeProspection | null; sansTableProspection: boolean; seo: ResumeSeo | null; maintenant: Date;
}): Record<AgentJournal, PosteMarketing> {
  const { journal, sansTableJournal, prospection: p, sansTableProspection, seo, maintenant } = src;
  const auj = jourParis(maintenant), il7 = maintenant.getTime() - 7 * JOUR;
  const dans7 = (iso: string | null) => !!iso && new Date(iso).getTime() >= il7;

  // Prospection et SEO sont construits (leurs scripts existent) : sans tournée, ils disent « Pas encore de tournée ». L'Agent
  // Réseaux reste « À créer » tant qu'il n'a rien écrit au journal.
  const poste = (agent: AgentJournal, reel: { attend: LigneJournal[]; bilan: [string, string][]; actif: boolean; construit: boolean }): PosteMarketing => {
    const e: EntreeJournal | undefined = journal?.derniers[agent];
    const attend = fusion(reel.attend, e?.attend ?? []);
    const tournees = journal ? bilanSemaine(journal.semaine, agent) : [];
    const construit = reel.construit || !!e;
    const bilan = construit ? [...(journal ? [tournees[0]] : []), ...reel.bilan, ...(agent === "reseaux" ? tournees.slice(1) : [])].slice(0, 6) : [];
    const etat: PosteMarketing["etat"] = !construit ? "creer" : attend.some((l) => l[1] !== "vide") ? "attend" : (e && e.jour === auj) || reel.actif ? "travail" : "repos";
    const sansJournal = !journal
      ? sansTableJournal ? "Migration 0021 à appliquer : le journal des tournées n'existe pas encore." : "Le journal n'a pas pu être lu, la page réessaie dans une minute."
      : construit ? "Pas encore de tournée" : "À créer";
    return {
      etat,
      resume: e ? e.resume : sansJournal,
      tournee: e ? quandTournee(e.le, maintenant) : null,
      faits: e ? e.faits : [],
      chiffres: e ? Object.entries(e.chiffres).map(([k, v]): [string, string] => [k, texteChiffre(v)]) : [],
      bilan,
      attend,
      prochaine: e?.prochaine ?? (construit ? (e ? "Pas indiquée" : "Pas encore prévue") : "Quand l'agent sera créé"),
      lien: LIENS_AGENTS[agent],
    };
  };

  // ── Agent Prospection : les vrais prospects (réponses, relances, lot en attente de go, messages Instagram à envoyer)
  const attendP: LigneJournal[] = [], bilanP: [string, string][] = [];
  if (p) {
    // en tête : ce qui attend ton go (la même règle que la bulle « ❗ » au-dessus du bonhomme), puis les réponses et les relances
    const e = envoisDuJour(p, journal, maintenant), insta = e.instagram, prets = `${e.prets} e-mail${s(e.prets)} prêt${s(e.prets)}`;
    // limite du jour atteinte : plus rien aujourd'hui, tournée passée ou non ; sinon, sans la tournée du jour, on l'attend
    if (e.prets) attendP.push(!e.possibles ? [`${prets} · prochain envoi demain`, "vide"]
      : !e.tournee ? [`${prets} · à valider après la tournée de 8 h`, "vide"]
      : [`${e.possibles} e-mail${s(e.possibles)} à envoyer aujourd'hui : ${e.possibles > 1 ? "ils attendent" : "il attend"} ton go`, "attention"]);
    if (insta) attendP.push([`${insta} message${s(insta)} Instagram à envoyer toi-même, puis « Marquer envoyé »`, "attention"]);
    const repondu = p.prospects.filter((x) => x.statut === "repondu" || x.statut === "interesse");
    for (const x of repondu.slice(0, 3)) attendP.push([`${x.entreprise} · ${NOMS_STATUTS[x.statut]} · à rappeler`, "attention"]);
    if (repondu.length > 3) attendP.push([`Et ${repondu.length - 3} autre${s(repondu.length - 3)} réponse${s(repondu.length - 3)} à traiter`, "attention"]);
    if (p.aRelancer) attendP.push([`${p.aRelancer} relance${s(p.aRelancer)} due${s(p.aRelancer)} : 7 jours sans réponse`, "attention"]);
    // un e-mail refusé (adresse invalide, rejet du serveur) n'a pas été reçu : il ne compte pas dans « envoyés », il est signalé
    const nonRecus = p.prospects.filter((x) => x.canal === "email" && x.statut === "erreur");
    if (nonRecus.length) attendP.push([`${nonRecus.length} e-mail${s(nonRecus.length)} non reçu${s(nonRecus.length)} (refusé${s(nonRecus.length)} par le serveur du destinataire) : ${nonRecus.slice(0, 2).map((x) => x.entreprise).join(", ")}${nonRecus.length > 2 ? "…" : ""}`, "attention"]);
    const env = (c: "email" | "instagram") => p.prospects.filter((x) => x.canal === c && x.statut !== "erreur" && dans7(x.envoyeLe)).length;
    const rep7 = p.prospects.filter((x) => dans7(x.reponseLe)).length, stop7 = p.prospects.filter((x) => x.statut === "stop" && dans7(x.reponseLe)).length;
    bilanP.push(["E-mails envoyés", String(env("email"))], ["Messages Instagram", String(env("instagram"))], ["Réponses", String(rep7)], ["STOP", String(stop7)], ["Rendez-vous", String(p.parStatut.rdv)]);
  } else if (sansTableProspection) attendP.push(["Migration 0019 à appliquer : la table des prospects n'existe pas", "vide"]);

  // ── Agent SEO : Search Console et la santé des pages
  const attendS: LigneJournal[] = [], bilanS: [string, string][] = [];
  const graves = seo?.sante?.graves ?? 0;
  if (graves) attendS.push([`Corriger ${graves} page${s(graves)} qui sor${graves > 1 ? "tent" : "t"} de Google`, "critique"]);
  if (seo?.rapport?.statut === "nouveau") attendS.push(["Lire le rapport SEO et dire go", "attention"]);
  if (seo?.gsc) bilanS.push(["Clics · 28 jours", String(seo.gsc.actuelle.clics)], ["Position moyenne", position(seo.gsc.actuelle.position)]);
  if (seo?.sante) bilanS.push(["Pages vérifiées", String(seo.sante.verifiees)], ["Hors de Google", String(graves)]);

  return {
    prospection: poste("prospection", { attend: attendP, bilan: bilanP, actif: !!p && p.envoyes7 > 0, construit: true }),
    seo: poste("seo", { attend: attendS, bilan: bilanS, actif: seoEnService(seo) && (seo?.gsc?.jour === auj || seo?.sante?.jour === auj), construit: true }),
    reseaux: poste("reseaux", { attend: [], bilan: [], actif: false, construit: false }),
  };
}

/**
 * La salle Sécurité (03/12/2026) : ce que l'Agent Sentinelle voit dans le journal de sécurité du site. Sans le journal
 * (lecture impossible), la pièce le dit ; jamais de « tout va bien » inventé.
 */
export function salleSecurite(b: BilanSentinelle | null | undefined): PieceBureaux {
  const lien = "/admin/securite";
  if (!b) return illisible("Journal de sécurité", [["Alertes", "—"], ["Mots de passe ratés", "—"], ["Événements surveillés", "—"]], lien);
  const alertes = b.constats.filter((c) => c.etat === "critique").length;
  const ch = b.chiffres;
  return piece({
    etat: b.niveau === "alerte" ? "critique" : b.niveau === "attention" ? "attention" : "bon",
    nb: b.constats.length,
    kpis: [["Alertes", String(alertes)], ["Mots de passe ratés", String(ch.connexionsRatees)], ["Événements surveillés", String(ch.evenements)]],
    titre: b.niveau === "calme" ? "Dernières 24 h : rien d'anormal" : "Ce que la Sentinelle a vu (24 h)",
    liste: b.constats.length
      ? b.constats.slice(0, 6).map((c): Ligne => [c.titre, c.detail, c.etat, c.etat === "critique" ? "alerte" : "à surveiller"])
      : [
          ["Connexions", `${ch.connexionsReussies} réussie${s(ch.connexionsReussies)} · ${ch.connexionsRatees} ratée${s(ch.connexionsRatees)}`, "bon", "normal"],
          ["Inscriptions", `${ch.inscriptions} nouvelle${s(ch.inscriptions)}`, "bon", "normal"],
          ["Admin", ch.accesRefuses ? `${ch.accesRefuses} tentative${s(ch.accesRefuses)} bloquée${s(ch.accesRefuses)}` : "Aucune tentative", "bon", "fermé"],
          ["Barème des prix", `${ch.baremes} chargement${s(ch.baremes)}`, "bon", "normal"],
        ],
    conseil: b.niveau === "alerte"
      ? "Regarde l'alerte en haut : si c'est ton compte, change ton mot de passe ; si c'est une attaque en cours, active le mode attaque de Vercel (Firewall)."
      : b.niveau === "attention" ? "Rien de grave pour l'instant, mais garde un œil dessus : la Sentinelle repasse toutes les minutes."
      : "La Sentinelle ne voit pas les attaques arrêtées avant le site (Vercel) ni les appels directs au service de connexion de Supabase.",
    gens: 1,
    lien,
  });
}

/** L'Agent Sentinelle dans sa fiche : il travaille en continu, il t'attend dès qu'il voit quelque chose. */
export function agentSentinelle(b: BilanSentinelle | null): AgentBureaux {
  if (!b) return { etat: "repos", fait: "Ne lit pas le journal de sécurité pour l'instant", taches: [["Journal de sécurité", "La lecture a échoué, nouvel essai dans une minute", "vide", "erreur"]] };
  return {
    etat: b.niveau === "calme" ? "travail" : "attend",
    fait: b.niveau === "calme" ? "Surveille les connexions, l'admin et le barème" : `${b.constats.length} chose${s(b.constats.length)} à regarder`,
    taches: b.constats.length
      ? b.constats.slice(0, 4).map((c): Ligne => [c.titre, c.detail, c.etat, c.etat === "critique" ? "alerte" : "à voir"])
      : [["Rien d'anormal ces dernières 24 h", `${b.chiffres.evenements} événement${s(b.chiffres.evenements)} relu${s(b.chiffres.evenements)}`, "bon", "calme"]],
  };
}
