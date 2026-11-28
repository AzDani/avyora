import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
/** Une fausse base (pour vérifier la lecture sans toucher à Supabase) : une liste rend `reponse`, une ligne seule (maybeSingle)
 *  rend `parAgent[agent]`. */
type Rep = { data: unknown; error: { code?: string; message: string } | null };
let reponse: Rep = { data: [], error: null }, parAgent: Record<string, unknown> = {};
vi.mock("@/lib/supabase/admin", () => ({
  supabaseAdmin: () => ({
    from: () => {
      let seule = false, agent = "";
      const c: Record<string, unknown> = {};
      for (const m of ["select", "gte", "order", "limit"]) c[m] = () => c;
      c.eq = (_: string, v: string) => { agent = v; return c; };
      c.maybeSingle = () => { seule = true; return c; };
      c.then = (ok: (v: Rep) => unknown) => Promise.resolve(reponse.error || !seule ? reponse : { data: parAgent[agent] ?? null, error: null }).then(ok);
      return c;
    },
  }),
}));
import { readFileSync } from "node:fs";
import { bilanSemaine, jourParis, lireEntree, validerEntree, type EntreeJournal } from "@/lib/journal/regles.mjs";
import { ErreurJournal, lireJournal, type JournalAgents } from "@/lib/data/journal";
import { construireBureaux, ligneReseaux, postesMarketing, quandTournee, rappelProspection, salleMarketing, type SourcesBureaux } from "@/lib/bureaux/donnees";
import { attenteEnvoi, limiteEnvoisDuJour, partisAujourdhui, resumerProspection, type Prospect } from "@/lib/prospection/statuts";
import { resumerSeo } from "@/lib/seo/resume";
import { assembler } from "../maquettes/bureaux/assembler.mjs";
import * as Script from "../scripts/journal-agent.mjs";

/** Le journal des agents de la salle Marketing (28/11/2026) : validation, lecture, les trois bureaux cliquables. */
const MAINTENANT = new Date("2026-11-28T10:30:00Z"); // samedi 28 novembre 2026, 11 h 30 à Paris
const sources = (s: Partial<SourcesBureaux> = {}): SourcesBureaux => ({ inscrits: [], plans: [], demandes: [], artisans: [], devis: [], avisAModerer: 0, enLigne: null, journee: null, maintenant: MAINTENANT, ...s });
let n = 0;
const prospect = (p: Partial<Prospect> = {}): Prospect => ({
  id: `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`, email: `pro${n}@exemple.fr`, canal: "email", instagram: null, entreprise: `Entreprise ${n}`, contact: null, cible: "artisan", metier: "Plombier",
  commune: "Mérignac", ville: "Bordeaux", lot: "2026-11-27", envoyeLe: "2026-11-27T08:00:00Z", relanceLe: null, reponseLe: null, statut: "envoye", note: null, majLe: "2026-11-27T08:00:00Z", ...p,
});
const entree = (e: Partial<EntreeJournal> = {}): EntreeJournal => ({
  le: "2026-11-28T09:05:00Z", agent: "prospection", jour: "2026-11-28", resume: "12 réponses lues · 2 STOP · 20 e-mails préparés · envoyés à 10 h 05",
  faits: [["12 réponses lues", "bon"], ["2 STOP enregistrés", "vide"]], chiffres: { "E-mails préparés": 20, "Réponses lues": 12 }, attend: [["Go pour le lot du 28 novembre", "attention"]], prochaine: "demain 8 h", ...e,
});
const journal = (...es: EntreeJournal[]): JournalAgents => {
  const derniers: JournalAgents["derniers"] = {};
  for (const e of [...es].sort((a, b) => b.le.localeCompare(a.le))) if (!derniers[e.agent]) derniers[e.agent] = e;
  return { derniers, semaine: [...es].sort((a, b) => b.le.localeCompare(a.le)) };
};

describe("valider une tournée (scripts/journal-agent.mjs ecrire)", () => {
  it("une tournée complète passe, nettoyée ; sans jour, c'est aujourd'hui à Paris", () => {
    const r = validerEntree({ agent: "prospection", resume: "  12 réponses lues ·   2 STOP ", faits: [["12 réponses lues", "bon"]], chiffres: { "E-mails préparés": 20, Lot: "28 novembre" }, attend: [["Go pour le lot", "attention"]], prochaine: "demain 8 h" }, MAINTENANT);
    expect(r).toEqual({ entree: { agent: "prospection", jour: "2026-11-28", resume: "12 réponses lues · 2 STOP", faits: [["12 réponses lues", "bon"]], chiffres: { "E-mails préparés": 20, Lot: "28 novembre" }, attend: [["Go pour le lot", "attention"]], prochaine: "demain 8 h" } });
    // 23 h 30 UTC le vendredi = déjà samedi à Paris
    expect(validerEntree({ agent: "seo", resume: "ok" }, new Date("2026-11-27T23:30:00Z")).entree).toEqual({ agent: "seo", jour: "2026-11-28", resume: "ok", faits: [], chiffres: {}, attend: [], prochaine: null });
    expect(validerEntree({ agent: "reseaux", resume: "ok", jour: "2026-11-20" }).entree?.jour).toBe("2026-11-20");
  });
  it("refuse strictement, avec toutes les raisons", () => {
    const erreurs = (o: unknown) => validerEntree(o, MAINTENANT).erreurs ?? [];
    expect(erreurs([])).toEqual(["le fichier doit contenir un objet JSON"]);
    expect(erreurs({ agent: "compta", resume: "x" })).toEqual(["agent inconnu : compta (prospection, seo, reseaux)"]);
    expect(erreurs({ agent: "seo", resume: "   " })).toEqual(["resume vide"]);
    expect(erreurs({ agent: "seo", resume: "x".repeat(301) })).toEqual(["resume trop long (300 caractères)"]);
    expect(erreurs({ agent: "seo", resume: "x".repeat(300) })).toEqual([]);
    expect(erreurs({ agent: "seo", resume: "x", resumé: "faute" })[0]).toMatch(/^clé inconnue : resumé/);
    expect(erreurs({ agent: "seo", resume: "x", jour: "2026-02-30" })).toEqual(["jour illisible (AAAA-MM-JJ)"]);
    expect(erreurs({ agent: "seo", resume: "x", faits: "12 réponses" })).toEqual(["faits doit être un tableau de lignes [texte, état]"]);
    expect(erreurs({ agent: "seo", resume: "x", faits: [["a", "rouge"]] })).toEqual(["faits[0] : état inconnu « rouge » (critique, attention, bon, vide)"]);
    expect(erreurs({ agent: "seo", resume: "x", attend: [["a"]] })).toEqual(["attend[0] doit être [texte, état]"]);
    expect(erreurs({ agent: "seo", resume: "x", attend: [["a".repeat(161), "bon"]] })).toEqual(["attend[0] : texte trop long (160 caractères)"]);
    expect(erreurs({ agent: "seo", resume: "x", faits: Array.from({ length: 13 }, () => ["a", "bon"]) })).toEqual(["faits : 12 lignes au plus (13 reçues)"]);
    expect(erreurs({ agent: "seo", resume: "x", chiffres: [1, 2] })).toEqual(["chiffres doit être un objet { libellé: valeur }"]);
    expect(erreurs({ agent: "seo", resume: "x", chiffres: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`c${i}`, i])) })).toEqual(["chiffres : 8 paires au plus (9 reçues)"]);
    expect(erreurs({ agent: "seo", resume: "x", chiffres: { a: { b: 1 } } })).toEqual(["chiffres « a » : un nombre ou un texte court (40 caractères)"]);
    expect(erreurs({ agent: "seo", resume: "x", chiffres: { a: Number.NaN } })).toHaveLength(1);
    expect(erreurs({ agent: "seo", resume: "x", prochaine: "x".repeat(81) })).toEqual(["prochaine trop long (80 caractères)"]);
    expect(erreurs({ agent: "seo", resume: "", faits: 3 })).toHaveLength(2);
  });
  it("le script lit le fichier : JSON illisible refusé, sinon les mêmes règles", () => {
    expect(Script.preparerEcriture("{pas du json").erreurs?.[0]).toMatch(/^JSON illisible/);
    expect(Script.preparerEcriture(JSON.stringify({ agent: "reseaux", resume: "3 Reels préparés" }), MAINTENANT)).toEqual(validerEntree({ agent: "reseaux", resume: "3 Reels préparés" }, MAINTENANT));
  });
  it("une ligne lue en base est nettoyée (lignes abîmées ignorées)", () => {
    expect(lireEntree({ le: "2026-11-28T09:05:00Z", agent: "seo", jour: "2026-11-28", resume: "ok", faits: [["a", "bon"], ["b", "rouge"], "c"], chiffres: { x: 1, y: { z: 1 } }, attend: null, prochaine: "" }))
      .toEqual({ le: "2026-11-28T09:05:00Z", agent: "seo", jour: "2026-11-28", resume: "ok", faits: [["a", "bon"]], chiffres: { x: 1 }, attend: [], prochaine: null });
    expect(lireEntree({ agent: "compta", resume: "x", le: "2026-11-28T09:05:00Z" })).toBeNull();
  });
  it("le bilan de la semaine additionne les chiffres numériques, compte les tournées", () => {
    const es = [entree({ chiffres: { "E-mails préparés": 20, Lot: "28 nov." } }), entree({ le: "2026-11-27T08:00:00Z", chiffres: { "E-mails préparés": 15, "Réponses lues": 3 } }), entree({ agent: "seo", chiffres: { Pages: 40 } })];
    expect(bilanSemaine(es, "prospection")).toEqual([["Tournées", "2"], ["E-mails préparés", "35"], ["Réponses lues", "3"]]);
    expect(bilanSemaine(es, "reseaux")).toEqual([["Tournées", "0"]]);
  });
  it("le jour de Paris", () => {
    expect(jourParis(new Date("2026-11-27T23:30:00Z"))).toBe("2026-11-28");
  });
});

describe("la lecture du journal (lib/data/journal.ts)", () => {
  it("table absente : ErreurJournal avec migrationAbsente", async () => {
    reponse = { data: null, error: { code: "42P01", message: 'relation "public.admin_agents_journal" does not exist' } };
    const e = await lireJournal(MAINTENANT).catch((x) => x);
    expect(e).toBeInstanceOf(ErreurJournal);
    expect(e.migrationAbsente).toBe(true);
    reponse = { data: null, error: { code: "57014", message: "délai dépassé" } };
    expect((await lireJournal(MAINTENANT).catch((x) => x)).migrationAbsente).toBe(false);
  });
  it("une lecture qui passe : les dernières tournées et celles de la semaine", async () => {
    const ligne = { le: "2026-11-28T09:05:00Z", agent: "prospection", jour: "2026-11-28", resume: "ok", faits: [], chiffres: {}, attend: [], prochaine: null };
    reponse = { data: [ligne, { ...ligne, agent: "inconnu" }], error: null };
    parAgent = { prospection: ligne, seo: { ...ligne, agent: "reseaux" } };
    const j = await lireJournal(MAINTENANT);
    expect(j.derniers.prospection?.resume).toBe("ok");
    expect(j.derniers.seo).toBeUndefined();
    expect(j.derniers.reseaux).toBeUndefined();
    expect(j.semaine).toHaveLength(1);
  });
});

describe("les trois bureaux de la salle Marketing", () => {
  const avecProspects = () => resumerProspection([
    prospect({ entreprise: "Plomberie Garonne", statut: "interesse", reponseLe: "2026-11-28T08:00:00Z" }),
    prospect({ envoyeLe: "2026-11-16T08:00:00Z" }),
    prospect({ statut: "a_envoyer", envoyeLe: null, lot: "2026-11-28" }),
    prospect({ statut: "a_envoyer", envoyeLe: null, canal: "instagram", instagram: "@reno.chez.nous", email: null, cible: "createur" }),
    prospect({ canal: "instagram", instagram: "@deja", email: null, envoyeLe: "2026-11-27T09:00:00Z" }),
    prospect({ statut: "stop", reponseLe: "2026-11-27T12:00:00Z" }),
  ], MAINTENANT);

  it("l'heure de la tournée, à l'heure de Paris", () => {
    expect(quandTournee("2026-11-28T09:05:00Z", MAINTENANT)).toBe("aujourd'hui à 10 h 05");
    expect(quandTournee("2026-11-27T07:00:00Z", MAINTENANT)).toBe("hier à 8 h 00");
    expect(quandTournee("2026-11-26T07:00:00Z", MAINTENANT)).toBe("jeudi 26 novembre à 8 h 00");
  });

  it("avec journal : la journée, le bilan, ce qui t'attend (vrais chiffres d'abord), la prochaine tournée", () => {
    const d = construireBureaux(sources({ prospection: avecProspects(), journal: journal(entree(), entree({ le: "2026-11-25T07:00:00Z", jour: "2026-11-25", chiffres: { "E-mails préparés": 10 } })) }));
    const p = d.agentsMarketing.prospection;
    expect(p.resume).toBe("12 réponses lues · 2 STOP · 20 e-mails préparés · envoyés à 10 h 05");
    expect(p.tournee).toBe("aujourd'hui à 10 h 05");
    expect(p.faits).toEqual([["12 réponses lues", "bon"], ["2 STOP enregistrés", "vide"]]);
    expect(p.chiffres).toEqual([["E-mails préparés", "20"], ["Réponses lues", "12"]]);
    expect(p.bilan).toEqual([["Tournées", "2"], ["E-mails envoyés", "2"], ["Messages Instagram", "1"], ["Réponses", "2"], ["STOP", "1"], ["Rendez-vous", "0"]]);
    expect(p.attend).toEqual([
      ["1 e-mail à envoyer aujourd'hui : il attend ton go", "attention"],
      ["1 message Instagram à envoyer toi-même, puis « Marquer envoyé »", "attention"],
      ["Plomberie Garonne · Intéressé · à rappeler", "attention"],
      ["1 relance due : 7 jours sans réponse", "attention"],
      ["Go pour le lot du 28 novembre", "attention"],
    ]);
    expect(p.prochaine).toBe("demain 8 h");
    expect(p.etat).toBe("attend");
    expect(d.priorites.map((x) => x[1])).toContain("Envoyer 1 message Instagram");
  });

  it("sans journal : « Pas encore de tournée » pour Prospection et SEO, « À créer » pour Réseaux", () => {
    const d = construireBureaux(sources({ prospection: resumerProspection([prospect()], MAINTENANT), journal: { derniers: {}, semaine: [] } }));
    const { prospection, seo, reseaux } = d.agentsMarketing;
    expect(prospection).toMatchObject({ resume: "Pas encore de tournée", tournee: null, faits: [], prochaine: "Pas encore prévue", etat: "travail" });
    expect(prospection.bilan[0]).toEqual(["Tournées", "0"]);
    expect(seo).toMatchObject({ resume: "Pas encore de tournée", tournee: null, etat: "repos" });
    expect(reseaux).toEqual({ etat: "creer", resume: "À créer", tournee: null, faits: [], chiffres: [], bilan: [], attend: [], prochaine: "Quand l'agent sera créé", lien: "/admin/marketing/reseaux" });
    expect(d.cabines.reseaux).toBe(false);
  });

  it("l'Agent Réseaux sort de « À créer » dès sa première tournée ; son robot devient plein", () => {
    const d = construireBureaux(sources({ journal: journal(entree({ agent: "reseaux", resume: "3 Reels préparés", attend: [], chiffres: { "Reels préparés": 3 }, prochaine: "lundi 9 h" })) }));
    expect(d.agentsMarketing.reseaux).toMatchObject({ etat: "travail", resume: "3 Reels préparés", tournee: "aujourd'hui à 10 h 05", bilan: [["Tournées", "1"], ["Reels préparés", "3"]], prochaine: "lundi 9 h" });
    expect(d.cabines.reseaux).toBe(true);
    // une tournée d'un autre jour, rien en attente : au repos
    const vieux = construireBureaux(sources({ journal: journal(entree({ agent: "reseaux", le: "2026-11-25T07:00:00Z", jour: "2026-11-25", attend: [] })) }));
    expect(vieux.agentsMarketing.reseaux.etat).toBe("repos");
  });

  it("Agent SEO : ce qui t'attend vient aussi de Search Console et de la santé des pages", () => {
    const seo = resumerSeo(null, { jour: "2026-11-28", donnees: { verifiees: 40, graves: 2, finitions: 0, parCode: { erreur: 2 }, pages: [] } }, { id: "r", jour: "2026-11-28", resume: "R", points: [], statut: "nouveau" });
    const d = construireBureaux(sources({ seo, journal: journal(entree({ agent: "seo", resume: "40 pages vérifiées", attend: [["Lire le rapport SEO et dire go", "attention"]] })) }));
    expect(d.agentsMarketing.seo.attend).toEqual([["Corriger 2 pages qui sortent de Google", "critique"], ["Lire le rapport SEO et dire go", "attention"]]);
    expect(d.agentsMarketing.seo.bilan).toEqual([["Tournées", "1"], ["Pages vérifiées", "40"], ["Hors de Google", "2"]]);
    expect(d.agentsMarketing.seo.etat).toBe("attend");
  });

  it("migration 0021 absente : le panneau le dit, sans planter ; les vrais chiffres des prospects restent", () => {
    const d = construireBureaux(sources({ prospection: avecProspects(), journal: null, sansTableJournal: true }));
    for (const a of ["prospection", "seo", "reseaux"] as const) expect(d.agentsMarketing[a].resume).toBe("Migration 0021 à appliquer : le journal des tournées n'existe pas encore.");
    expect(d.agentsMarketing.prospection.attend).toHaveLength(4);
    expect(d.agentsMarketing.prospection.bilan[0]).toEqual(["E-mails envoyés", "2"]);
    expect(postesMarketing({ journal: null, sansTableJournal: false, prospection: null, sansTableProspection: true, seo: null, maintenant: MAINTENANT }).prospection)
      .toMatchObject({ resume: "Le journal n'a pas pu être lu, la page réessaie dans une minute.", attend: [["Migration 0019 à appliquer : la table des prospects n'existe pas", "vide"]] });
  });
});

describe("la bulle « ❗ » au-dessus de l'Agent Prospection : seulement quand il y a quelque chose à faire maintenant", () => {
  const aEnvoyer = (p: Partial<Prospect> = {}) => prospect({ statut: "a_envoyer", envoyeLe: null, ...p });
  const insta = () => aEnvoyer({ canal: "instagram", email: null, instagram: "@reno.chez.nous", cible: "createur" });
  /** n prospects partis aujourd'hui (28/11, heure de Paris) */
  const partis = (n: number, quand = "2026-11-28T09:10:00Z") => Array.from({ length: n }, () => prospect({ envoyeLe: quand }));
  const prets = (n: number) => Array.from({ length: n }, () => aEnvoyer());
  const tourneeDuJour = (le = "2026-11-28T07:00:00Z", jour = "2026-11-28") => journal(entree({ le, jour, attend: [] }));
  const donnees = (ps: Prospect[], j: JournalAgents | null = tourneeDuJour(), maintenant = MAINTENANT) =>
    construireBureaux(sources({ prospection: resumerProspection(ps, maintenant), journal: j, maintenant }));
  const bulle = (ps: Prospect[], j?: JournalAgents | null, maintenant?: Date) => donnees(ps, j, maintenant).rappelProspection;

  it("tournée du jour passée, e-mails prêts, limite pas atteinte : la bulle, N = ce qu'il reste à envoyer aujourd'hui", () => {
    expect(bulle(prets(5))).toEqual({ emails: 5, instagram: 0, lignes: ["Pense à valider les e-mails de prospection (5 à envoyer aujourd'hui)"] });
    // 28 prêts, limite 20 : 20 à envoyer aujourd'hui
    expect(bulle(prets(28))?.lignes).toEqual(["Pense à valider les e-mails de prospection (20 à envoyer aujourd'hui)"]);
  });
  it("quota partiel : 12 partis aujourd'hui, 28 prêts → 8 à envoyer aujourd'hui (les relances du jour ne comptent pas : elles viennent en plus)", () => {
    expect(bulle([...partis(12), ...prets(28)])?.lignes[0]).toBe("Pense à valider les e-mails de prospection (8 à envoyer aujourd'hui)");
    const relances = Array.from({ length: 2 }, () => prospect({ statut: "relance", envoyeLe: "2026-11-20T08:00:00Z", relanceLe: "2026-11-28T09:00:00Z" }));
    expect(bulle([...partis(10), ...relances, ...prets(28)])?.emails).toBe(10);
    // envoyés hier soir à Paris (23 h 30) : ne comptent pas pour aujourd'hui
    expect(bulle([...partis(12, "2026-11-27T22:30:00Z"), ...prets(28)])?.emails).toBe(20);
  });
  it("tournée du jour pas encore passée : pas de bulle ; une ligne calme « à valider après la tournée de 8 h »", () => {
    const hier = tourneeDuJour("2026-11-27T07:00:00Z", "2026-11-27");
    for (const j of [hier, journal(), null]) expect(bulle(prets(28), j)).toBeNull();
    const d = donnees(prets(28), hier);
    expect(d.agentsMarketing.prospection.attend[0]).toEqual(["28 e-mails prêts · à valider après la tournée de 8 h", "vide"]);
    expect(d.agentsMarketing.prospection.etat).not.toBe("attend");
    // la ligne Instagram de la bulle attend aussi la tournée du jour
    expect(bulle([insta()], hier)).toBeNull();
  });
  it("limite du jour atteinte (20 partis aujourd'hui) : pas de bulle ; une ligne calme « prochain envoi demain »", () => {
    const d = donnees([...partis(20), ...prets(28)]);
    expect(d.rappelProspection).toBeNull();
    expect(d.agentsMarketing.prospection.attend[0]).toEqual(["28 e-mails prêts · prochain envoi demain", "vide"]);
    expect(d.agentsMarketing.prospection.etat).toBe("travail");
    expect(d.priorites.map((x) => x[1]).join(" ")).not.toContain("Pense à valider");
    // limite atteinte ET tournée pas passée (le cas du 28/11) : c'est la limite qui parle
    expect(donnees([...partis(20), ...prets(28)], null).agentsMarketing.prospection.attend[0]).toEqual(["28 e-mails prêts · prochain envoi demain", "vide"]);
  });
  it("la limite bascule de 20 à 30 le 6 décembre 2026 (heure de Paris)", () => {
    expect(limiteEnvoisDuJour("2026-11-28")).toBe(20);
    expect(limiteEnvoisDuJour("2026-12-05")).toBe(20);
    expect(limiteEnvoisDuJour("2026-12-06")).toBe(30);
    expect(limiteEnvoisDuJour("2027-01-15")).toBe(30);
    const le5 = new Date("2026-12-05T10:00:00Z"), le6 = new Date("2026-12-06T10:00:00Z"), lendemain6 = new Date("2026-12-05T23:30:00Z"); // 6/12 à 0 h 30 à Paris
    expect(bulle(prets(40), tourneeDuJour("2026-12-05T07:00:00Z", "2026-12-05"), le5)?.emails).toBe(20);
    expect(bulle(prets(40), tourneeDuJour("2026-12-06T07:00:00Z", "2026-12-06"), le6)?.emails).toBe(30);
    expect(bulle([...partis(22, "2026-12-06T08:00:00Z"), ...prets(40)], tourneeDuJour("2026-12-06T07:00:00Z", "2026-12-06"), le6)?.emails).toBe(8);
    expect(bulle(prets(40), tourneeDuJour("2026-12-05T23:10:00Z", "2026-12-06"), lendemain6)?.emails).toBe(30);
    expect(partisAujourdhui([{ envoyeLe: "2026-12-05T23:10:00Z" }, { envoyeLe: "2026-12-05T22:50:00Z" }], lendemain6)).toBe(1);
  });
  it("Instagram : « + M messages » avec des e-mails, seul sinon (pas de limite pour lui) ; rien du tout : pas de bulle", () => {
    expect(bulle([...prets(3), insta()])?.lignes).toEqual(["Pense à valider les e-mails de prospection (3 à envoyer aujourd'hui)", "+ 1 message Instagram à envoyer"]);
    expect(bulle([insta(), insta()])).toEqual({ emails: 0, instagram: 2, lignes: ["2 messages Instagram à envoyer"] });
    expect(bulle([...partis(20), ...prets(5), insta()])).toEqual({ emails: 0, instagram: 1, lignes: ["1 message Instagram à envoyer"] });
    expect(bulle([])).toBeNull();
    expect(bulle([prospect(), prospect({ statut: "interesse" })])).toBeNull();
  });
  it("après le go (statut « envoyé ») la bulle disparaît d'elle-même", () => {
    const ps = prets(2);
    expect(bulle(ps)?.emails).toBe(2);
    expect(bulle(ps.map((p) => ({ ...p, statut: "envoye" as const, envoyeLe: "2026-11-28T10:00:00Z" })))).toBeNull();
  });
  it("table ou migration absente, lecture en échec : pas de bulle, pas de plantage", () => {
    expect(construireBureaux(sources({ prospection: null, sansTableProspection: true, journal: tourneeDuJour() })).rappelProspection).toBeNull();
    expect(construireBureaux(sources()).rappelProspection).toBeNull();
    expect(rappelProspection(null, tourneeDuJour(), MAINTENANT)).toBeNull();
  });
  it("la règle des e-mails prêts : « à envoyer », canal e-mail ou absent (avant 0021), avec une adresse ; Instagram à part", () => {
    expect(attenteEnvoi([
      { statut: "a_envoyer", canal: "email", email: "a@b.fr" }, { statut: "a_envoyer", canal: null, email: "c@d.fr" }, { statut: "a_envoyer", email: "e@f.fr" },
      { statut: "a_envoyer", canal: "email", email: null }, { statut: "envoye", canal: "email", email: "g@h.fr" }, { statut: "erreur", canal: "email", email: "i@j.fr" },
      { statut: "a_envoyer", canal: "instagram", email: null }, { statut: "envoye", canal: "instagram", email: null },
    ])).toEqual({ emails: 3, instagram: 1 });
  });
  it("le panneau de l'agent met l'envoi du jour en tête de « Ce qui t'attend »", () => {
    const d = donnees([prospect({ entreprise: "Plomberie Garonne", statut: "interesse", reponseLe: "2026-11-28T08:00:00Z" }), ...partis(12), ...prets(28), aEnvoyer({ email: null }), insta()]);
    expect(d.agentsMarketing.prospection.attend.slice(0, 3)).toEqual([
      ["8 e-mails à envoyer aujourd'hui : ils attendent ton go", "attention"],
      ["1 message Instagram à envoyer toi-même, puis « Marquer envoyé »", "attention"],
      ["Plomberie Garonne · Intéressé · à rappeler", "attention"],
    ]);
  });
  it("« Où mettre ton énergie aujourd'hui » : la même attente que la bulle, avec le même texte, seulement quand elle s'affiche", () => {
    const avec = donnees(prets(28));
    expect(avec.priorites[0]).toEqual(["marketing", "Pense à valider les e-mails de prospection (20 à envoyer aujourd'hui)", "réseau"]);
    expect(avec.listeJour.lignes[0].texte).toBe("Pense à valider les e-mails de prospection (20 à envoyer aujourd'hui)");
    // dans le panneau du bureau, la liste du jour est en tête : la ligne n'est pas répétée dans « Ailleurs dans les pièces »
    expect(avec.pieces.bureau.liste.map((l) => l[0])).not.toContain("Pense à valider les e-mails de prospection (20 à envoyer aujourd'hui)");
    // tournée pas passée, ou limite atteinte : rien dans la liste (« Rien ne t'attend » s'il n'y a rien d'autre)
    expect(donnees(prets(28), journal()).priorites).toEqual([["projets", "Rien ne t'attend : regarde les estimations de la semaine", "à jour"]]);
    expect(donnees([...partis(20), ...prets(28)]).priorites).toEqual([["projets", "Rien ne t'attend : regarde les estimations de la semaine", "à jour"]]);
  });
  it("la scène : la bulle lit les données par net(), se place au-dessus du robot, ouvre son bureau ; le rebond respecte « moins d'animations »", () => {
    const r = assembler() as { scene: string; css: string };
    expect(r.scene).toContain("d.rappelProspection");
    expect(r.scene).toMatch(/r\.lignes\.slice\(0, 2\)\.map\(net\)/);
    expect(r.scene).toContain("placerSignal(loin);");
    expect(r.scene).toContain('choisir(parId.marketing, "prospection")');
    expect(r.scene).toMatch(/majPriorites\(\); majSignal\(\);/);
    expect(r.scene).toContain('def.id === "prospection" && RAPPEL_PROSPECTION');
    expect(r.css).toMatch(/@media \(prefers-reduced-motion: reduce\)\{\.signal-pt\{animation:none\}\}/);
  });
});

describe("salle Marketing : l'Agent Réseaux dans « Une cabine par agent »", () => {
  it("« à créer » sans journal ; en service dès sa première tournée, comme son bureau cliquable", () => {
    expect(ligneReseaux(null)).toEqual(["Agent Réseaux", "Reels et publications", "vide", "à créer"]);
    expect(ligneReseaux(journal())).toEqual(["Agent Réseaux", "Reels et publications", "vide", "à créer"]);
    const j = journal(entree({ agent: "reseaux", resume: "Agent Réseaux mis en service", attend: [] }));
    expect(ligneReseaux(j)).toEqual(["Agent Réseaux", "Agent Réseaux mis en service", "bon", "en service"]);
    expect(ligneReseaux(journal(entree({ agent: "reseaux", resume: "3 Reels préparés", attend: [["Renommer le TikTok", "attention"]] }))))
      .toEqual(["Agent Réseaux", "3 Reels préparés", "attention", "t'attend"]);
    const d = construireBureaux(sources({ prospection: resumerProspection([prospect()], MAINTENANT), journal: j }));
    expect(d.pieces.marketing.liste[2]).toEqual(["Agent Réseaux", "Agent Réseaux mis en service", "bon", "en service"]);
    expect(salleMarketing(null, true, null, false, j).liste[2][3]).toBe("en service");
  });
});

describe("la migration 0021 et la scène", () => {
  it("le journal : une table fermée à tous sauf au serveur, bornée, et son retour", () => {
    const sql = readFileSync("supabase/migrations/0021_journal_agents.sql", "utf8");
    expect(sql).toMatch(/create table if not exists public\.admin_agents_journal/);
    expect(sql).toMatch(/agent text not null check \(agent in \('prospection', 'seo', 'reseaux'\)\)/);
    expect(sql).toMatch(/resume text not null check \(char_length\(resume\) between 1 and 300\)/);
    expect(sql).toMatch(/prochaine text check \(prochaine is null or char_length\(prochaine\) <= 80\)/);
    expect(sql).toMatch(/on public\.admin_agents_journal \(agent, le desc\)/);
    expect(sql).not.toMatch(/create policy/i);
    const retour = readFileSync("supabase/migrations/0021_journal_agents_retour.sql", "utf8");
    expect(retour).toMatch(/drop table if exists public\.admin_agents_journal/);
    expect(retour).toMatch(/drop column if exists canal/);
  });
  it("la scène : les trois bureaux sont visés par la souris et ouvrent le panneau de l'agent ; la syntaxe du script tient", () => {
    const r = assembler() as { scene: string };
    expect(() => new Function(r.scene)).not.toThrow();
    expect(r.scene).toContain("rayon.intersectObjects(ZONES_POSTES.concat(sols), false)");
    expect(r.scene).toContain("choisir(v.piece, v.poste || null)");
    expect(r.scene).toMatch(/ZONES_POSTES\.push\(zone\)/);
    for (const t of ["La journée", "Le bilan · 7 derniers jours", "Ce qui t\\'attend", "Prochaine tournée"]) expect(r.scene).toContain(t);
    // tout ce qui vient des données passe par net() (texte, jamais du HTML)
    expect(r.scene).toContain("resume: net(v.resume)");
    expect(r.scene).toContain('const v = d.agentsMarketing[def.id]');
  });
});
