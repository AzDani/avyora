import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
/** Une fausse base : la lecture rend `reponse` ; une écriture (upsert) est notée dans `ecrits` et rend `reponseEcriture`. */
type Rep = { data: unknown; error: { code?: string; message: string } | null };
let reponse: Rep = { data: [], error: null }, reponseEcriture: Rep = { data: null, error: null };
const ecrits: { table: string; ligne: unknown; options: unknown }[] = [], filtres: [string, unknown][] = [];
vi.mock("@/lib/supabase/admin", () => ({
  supabaseAdmin: () => ({
    from: (table: string) => {
      const c: Record<string, unknown> = {};
      for (const m of ["select", "limit"]) c[m] = () => c;
      c.eq = (k: string, v: unknown) => { filtres.push([k, v]); return c; };
      c.then = (ok: (v: Rep) => unknown) => Promise.resolve(reponse).then(ok);
      c.upsert = (ligne: unknown, options: unknown) => { ecrits.push({ table, ligne, options }); return Promise.resolve(reponseEcriture); };
      return c;
    },
  }),
}));
let admin: { id: string } | null = null;
vi.mock("@/lib/auth", () => ({ getAdmin: async () => admin, getUser: async () => null }));
const journalises: unknown[] = [];
vi.mock("@/lib/audit", () => ({ journaliser: async (...a: unknown[]) => { journalises.push(a); } }));

import { readFileSync } from "node:fs";
import { construireBureaux, type SourcesBureaux } from "@/lib/bureaux/donnees";
import { PLAFOND_LISTE_JOUR, ROUTINE_CEO, listeDuJour, parleDUnInteresse, parleDuGo, type SourcesListeJour } from "@/lib/bureaux/liste-du-jour";
import { ErreurRoutine, lireRoutine } from "@/lib/data/routine";
import { cocherRoutine } from "@/lib/actions/routine";
import type { JournalAgents } from "@/lib/data/journal";
import type { EntreeJournal, LigneJournal } from "@/lib/journal/regles.mjs";
import type { ArtisanListe } from "@/lib/data/reseau";
import { partisAujourdhui, resumerProspection, type Prospect } from "@/lib/prospection/statuts";
import { assembler } from "../maquettes/bureaux/assembler.mjs";

/** « Où mettre ton énergie aujourd'hui » devient la liste du jour de Daniel (28/11/2026). */
const MAINTENANT = new Date("2026-11-28T10:30:00Z"); // samedi 28 novembre 2026, 11 h 30 à Paris
const ROUTINE = "Répondre aux commentaires et messages sur tes réseaux (15 min)";
let n = 0;
const prospect = (p: Partial<Prospect> = {}): Prospect => ({
  id: `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`, email: `pro${n}@exemple.fr`, canal: "email", instagram: null, entreprise: `Entreprise ${n}`, contact: null, cible: "artisan", metier: "Plombier",
  commune: "Mérignac", ville: "Bordeaux", lot: "2026-11-27", envoyeLe: "2026-11-27T08:00:00Z", relanceLe: null, reponseLe: null, statut: "envoye", note: null, majLe: "2026-11-27T08:00:00Z", ...p,
});
const prets = (k: number) => Array.from({ length: k }, () => prospect({ statut: "a_envoyer", envoyeLe: null }));
const entree = (e: Partial<EntreeJournal> = {}): EntreeJournal => ({
  le: "2026-11-28T07:05:00Z", agent: "prospection", jour: "2026-11-28", resume: "Tournée", faits: [], chiffres: {}, attend: [], prochaine: "demain 8 h", ...e,
});
const journal = (...es: EntreeJournal[]): JournalAgents => {
  const derniers: JournalAgents["derniers"] = {};
  for (const e of [...es].sort((a, b) => b.le.localeCompare(a.le))) if (!derniers[e.agent]) derniers[e.agent] = e;
  return { derniers, semaine: [...es] };
};
const tournee = (attend: LigneJournal[] = []) => journal(entree({ attend }));
const artisan = (a: Partial<ArtisanListe> = {}) => ({ id: `a${++n}`, statut: "en_attente", soumiseLe: "2026-11-27T10:00:00Z", raisonSociale: `Artisan ${n}`, nomCommercial: null, departements: ["33"], appelLe: null, ...a }) as unknown as ArtisanListe;
const sources = (s: Partial<SourcesBureaux> = {}): SourcesBureaux => ({ inscrits: [], plans: [], demandes: [], artisans: [], devis: [], avisAModerer: 0, enLigne: null, journee: null, routine: [], maintenant: MAINTENANT, ...s });
const bureaux = (s: Partial<SourcesBureaux> = {}) => construireBureaux(sources(s));
const textes = (s: Partial<SourcesBureaux> = {}) => bureaux(s).listeJour.lignes.map((l) => l.texte);
const liste = (s: Partial<SourcesListeJour> = {}) => listeDuJour({ rappel: null, prospection: null, artisansAValider: 0, artisansEnRetard: 0, avisAValider: 0, journal: null, routineCochee: [], maintenant: MAINTENANT, ...s });
const ps = (...xs: Prospect[]) => resumerProspection(xs, MAINTENANT);

describe("1. automatique, depuis les données du site", () => {
  it("rien à faire : seule la routine reste ; cochée, la liste est vide (la scène dit « Rien ne t'attend »)", () => {
    expect(textes()).toEqual([ROUTINE]);
    expect(textes({ routine: ["reseaux-15min"] })).toEqual([]);
  });
  it("le go Prospection : la même règle et le même texte que la bulle « ❗ » ; 0 sans tournée du jour ou limite atteinte", () => {
    const d = bureaux({ prospection: ps(...prets(28)), journal: tournee() });
    expect(d.rappelProspection?.lignes[0]).toBe("Pense à valider les e-mails de prospection (20 à envoyer aujourd'hui)");
    expect(d.listeJour.lignes[0]).toEqual({ texte: d.rappelProspection!.lignes[0], agent: null, lien: "/admin/marketing/prospection", piece: "marketing", poste: "prospection", etat: "attention", routine: null });
    // pas de tournée du jour : pas de bulle, pas de ligne
    expect(textes({ prospection: ps(...prets(28)), journal: journal() })).toEqual([ROUTINE]);
    // limite atteinte (20 premiers envois aujourd'hui)
    const partis = Array.from({ length: 20 }, () => prospect({ envoyeLe: "2026-11-28T09:10:00Z" }));
    expect(textes({ prospection: ps(...partis, ...prets(28)), journal: tournee() })).toEqual([ROUTINE]);
    // Instagram seul dans la bulle : pas de ligne go (pas d'e-mail à valider)
    expect(textes({ prospection: ps(prospect({ statut: "a_envoyer", envoyeLe: null, canal: "instagram", email: null, instagram: "@x", cible: "createur" })), journal: tournee() })).toEqual([ROUTINE]);
  });
  it("prospects intéressés : 0 / 1 / N ; un rendez-vous (« rdv ») n'est pas à rappeler ; « a répondu » = une ligne à part", () => {
    expect(textes({ prospection: ps(prospect()) })).toEqual([ROUTINE]);
    expect(textes({ prospection: ps(prospect({ statut: "interesse" })) })[0]).toBe("Rappeler 1 prospect intéressé");
    expect(textes({ prospection: ps(prospect({ statut: "interesse" }), prospect({ statut: "interesse" }), prospect({ statut: "rdv" })) })[0]).toBe("Rappeler 2 prospects intéressés");
    expect(textes({ prospection: ps(prospect({ statut: "rdv" }), prospect({ statut: "inscrit" })) })).toEqual([ROUTINE]);
    expect(textes({ prospection: ps(prospect({ statut: "repondu" })) })[0]).toBe("Répondre à 1 prospect qui t'a écrit");
    expect(textes({ prospection: ps(prospect({ statut: "repondu" }), prospect({ statut: "repondu" })) })[0]).toBe("Répondre à 2 prospects qui t'ont écrit");
    // table illisible : pas de ligne
    expect(textes({ prospection: null, sansTableProspection: true })).toEqual([ROUTINE]);
  });
  it("artisans à valider : les candidatures « en attente » (salle d'attente), en retard = critique ; illisible = rien", () => {
    expect(textes({ artisans: [artisan({ statut: "valide" }), artisan({ statut: "a_completer" })] })).toEqual([ROUTINE]);
    const un = bureaux({ artisans: [artisan()] }).listeJour.lignes[0];
    expect(un).toMatchObject({ texte: "1 artisan à valider", lien: "/admin/artisans", piece: "attente", etat: "attention" });
    expect(bureaux({ artisans: [artisan(), artisan({ soumiseLe: "2026-11-20T10:00:00Z" })] }).listeJour.lignes[0]).toMatchObject({ texte: "2 artisans à valider", etat: "critique" });
    expect(textes({ artisans: null })).toEqual([ROUTINE]);
  });
  it("avis clients à valider : le compte de la modération (compteAModerer) ; 0 ou illisible = rien", () => {
    expect(textes({ avisAModerer: 0 })).toEqual([ROUTINE]);
    expect(bureaux({ avisAModerer: 1 }).listeJour.lignes[0]).toMatchObject({ texte: "1 avis client à valider", lien: "/admin/avis", piece: "devis" });
    expect(textes({ avisAModerer: 3 })[0]).toBe("3 avis clients à valider");
    expect(textes({ avisAModerer: null })).toEqual([ROUTINE]);
  });
  it("l'ordre : go, intéressés, réponses, artisans, avis, puis les agents, puis la routine", () => {
    const d = bureaux({
      prospection: ps(...prets(3), prospect({ statut: "interesse" }), prospect({ statut: "repondu" })), artisans: [artisan()], avisAModerer: 2,
      journal: journal(entree({ attend: [["5 messages Instagram à envoyer toi-même", "attention"]] }), entree({ agent: "seo", attend: [["Lire le rapport SEO et dire go", "attention"]] })),
    });
    expect(d.listeJour.lignes.map((l) => [l.agent, l.texte])).toEqual([
      [null, "Pense à valider les e-mails de prospection (3 à envoyer aujourd'hui)"],
      [null, "Rappeler 1 prospect intéressé"],
      [null, "Répondre à 1 prospect qui t'a écrit"],
      [null, "1 artisan à valider"],
      [null, "2 avis clients à valider"],
      ["Prospection", "5 messages Instagram à envoyer toi-même"],
      ["SEO", "Lire le rapport SEO et dire go"],
      [null, ROUTINE],
    ]);
    // dans le panneau du bureau, « Ailleurs dans les pièces » ne répète pas ces lignes
    expect(d.pieces.bureau.titre).toBe("Ailleurs dans les pièces, triée par ce qui rapporte");
    for (const t of ["Rappeler 2 prospects intéressés", "Examiner 1 candidature d'artisan", "Modérer 2 avis en attente"]) expect(d.pieces.bureau.liste.map((l) => l[0])).not.toContain(t);
  });
  it("les fonctions déjà là sont réutilisées : même compte d'artisans que la salle d'attente, même compte d'avis que la salle des devis", () => {
    const d = bureaux({ artisans: [artisan(), artisan(), artisan({ statut: "valide" })], avisAModerer: 4 });
    expect(d.pieces.attente.kpis[0]).toEqual(["À examiner", "2"]);
    expect(d.pieces.devis.kpis[2]).toEqual(["Avis à modérer", "4"]);
    expect(textes({ artisans: [artisan(), artisan(), artisan({ statut: "valide" })], avisAModerer: 4 }).slice(0, 2)).toEqual(["2 artisans à valider", "4 avis clients à valider"]);
  });
});

describe("2. ce que les agents attendent de toi (journal du jour)", () => {
  it("les lignes « attend » de la dernière tournée DU JOUR de chaque agent, préfixées par l'agent ; les lignes calmes n'y vont pas", () => {
    const l = liste({ journal: journal(
      entree({ agent: "seo", attend: [["Lire le rapport SEO et dire go", "attention"], ["Tout va bien", "vide"]] }),
      entree({ agent: "reseaux", attend: [["Valider les 3 Reels de la semaine", "critique"]] }),
    ) }).lignes;
    expect(l.slice(0, 2)).toEqual([
      { texte: "Lire le rapport SEO et dire go", agent: "SEO", lien: "/admin/marketing/seo", piece: "marketing", poste: "seo", etat: "attention", routine: null },
      { texte: "Valider les 3 Reels de la semaine", agent: "Réseaux", lien: "/admin/marketing/reseaux", piece: "marketing", poste: "reseaux", etat: "critique", routine: null },
    ]);
  });
  it("une entrée d'un jour passé ne compte pas (heure de Paris)", () => {
    const hier = journal(entree({ le: "2026-11-27T07:00:00Z", jour: "2026-11-27", attend: [["Go pour le lot du 27 novembre", "attention"], ["Répondre à Archi Studio", "attention"]] }), entree({ agent: "seo", le: "2026-11-27T22:30:00Z", jour: "2026-11-27", attend: [["Lire le rapport", "attention"]] }));
    expect(liste({ journal: hier }).lignes.map((x) => x.texte)).toEqual([ROUTINE]);
    // 23 h 30 UTC le 27 = 0 h 30 le 28 à Paris : c'est aujourd'hui
    expect(liste({ journal: journal(entree({ agent: "seo", le: "2026-11-27T23:30:00Z", jour: "2026-11-28", attend: [["Lire le rapport", "attention"]] })) }).lignes[0].texte).toBe("Lire le rapport");
  });
  it("dédoublonnage : la ligne go calculée remplace les lignes de l'Agent Prospection qui parlent du go ou du lot d'e-mails", () => {
    const attend: LigneJournal[] = [["Go pour le lot du 28 novembre", "attention"], ["20 e-mails préparés : ils attendent ton go", "attention"], ["Rappeler Plomberie Garonne, intéressé", "attention"],
      ["3 relances préparées, à valider", "attention"], ["5 messages Instagram à envoyer toi-même", "attention"], ["Répondre à Archi Studio", "attention"]];
    const d = bureaux({ prospection: ps(...prets(20), prospect({ statut: "interesse" })), journal: tournee(attend) });
    expect(d.listeJour.lignes.map((x) => x.texte)).toEqual([
      "Pense à valider les e-mails de prospection (20 à envoyer aujourd'hui)", "Rappeler 1 prospect intéressé",
      "3 relances préparées, à valider", "5 messages Instagram à envoyer toi-même", "Répondre à Archi Studio", ROUTINE,
    ]);
    // la base fait foi même quand la bulle ne s'affiche pas (limite atteinte) : le vieux « Go pour le lot » ne revient pas
    const partis = Array.from({ length: 20 }, () => prospect({ envoyeLe: "2026-11-28T09:10:00Z" }));
    expect(textes({ prospection: ps(...partis, ...prets(5)), journal: tournee([["Go pour le lot du 28 novembre", "attention"]]) })).toEqual([ROUTINE]);
    // table des prospects illisible : les lignes de l'agent restent telles quelles (c'est tout ce qu'on sait)
    expect(textes({ prospection: null, journal: tournee([["Go pour le lot du 28 novembre", "attention"]]) })).toEqual(["Go pour le lot du 28 novembre", ROUTINE]);
    // un autre agent qui dit « go » n'est pas touché
    expect(textes({ prospection: ps(), journal: journal(entree({ agent: "seo", attend: [["Lire le rapport SEO et dire go", "attention"]] })) })[0]).toBe("Lire le rapport SEO et dire go");
  });
  it("l'heuristique du go, cas par cas", () => {
    for (const t of ["Go pour le lot du 28 novembre", "go", "Dire GO pour envoyer", "20 e-mails préparés : ils attendent ton go", "Valider les e-mails du jour", "Lot du 28/11 à valider", "12 e-mails prêts", "8 emails à envoyer aujourd'hui"]) expect(parleDuGo(t), t).toBe(true);
    for (const t of ["Rappeler Plomberie Garonne, intéressé", "5 messages Instagram à envoyer toi-même", "Répondre à Archi Studio", "Mettre à jour le logo", "Vérifier Google", "3 relances préparées, à valider", "Go pour les 3 relances"]) expect(parleDuGo(t), t).toBe(false);
    expect(parleDUnInteresse("Rappeler Plomberie Garonne, intéressé")).toBe(true);
    expect(parleDUnInteresse("Rappeler X (interesse)")).toBe(true);
    expect(parleDUnInteresse("Plomberie Garonne intéressée par une démo")).toBe(false);
  });
  it("une même ligne n'apparaît qu'une fois", () => {
    expect(textes({ prospection: ps(), journal: journal(entree({ attend: [["Répondre à Archi Studio", "attention"], ["Répondre à Archi Studio", "attention"]] })) })).toEqual(["Répondre à Archi Studio", ROUTINE]);
  });
});

describe("3. la routine, à cocher (migration 0022)", () => {
  it("non cochée : la ligne avec sa case ; cochée aujourd'hui : elle disparaît", () => {
    expect(ROUTINE_CEO).toEqual([{ cle: "reseaux-15min", texte: ROUTINE }]);
    expect(liste({ routineCochee: [] }).lignes).toEqual([{ texte: ROUTINE, agent: null, lien: null, piece: "bureau", poste: null, etat: "bon", routine: { cle: "reseaux-15min", cochable: true } }]);
    expect(liste({ routineCochee: ["reseaux-15min"] }).lignes).toEqual([]);
    expect(liste({ routineCochee: ["autre-cle"] }).lignes).toHaveLength(1);
  });
  it("migration absente ou lecture en échec (null) : la ligne s'affiche SANS case, sans planter", () => {
    expect(liste({ routineCochee: null }).lignes[0].routine).toEqual({ cle: "reseaux-15min", cochable: false });
    // la route ne passe pas encore la routine : pareil
    expect(construireBureaux({ ...sources(), routine: undefined }).listeJour.lignes[0].routine).toEqual({ cle: "reseaux-15min", cochable: false });
  });
  it("la lecture : seulement les cases d'AUJOURD'HUI (heure de Paris) ; table absente = ErreurRoutine migrationAbsente", async () => {
    filtres.length = 0; reponse = { data: [{ cle: "reseaux-15min" }, { cle: 3 }], error: null };
    expect(await lireRoutine(new Date("2026-11-28T23:30:00Z"))).toEqual(["reseaux-15min"]);
    expect(filtres).toContainEqual(["jour", "2026-11-29"]);
    reponse = { data: null, error: { code: "42P01", message: 'relation "public.admin_routine_ceo" does not exist' } };
    const e = await lireRoutine(MAINTENANT).catch((x) => x);
    expect(e).toBeInstanceOf(ErreurRoutine);
    expect(e.migrationAbsente).toBe(true);
    reponse = { data: null, error: { code: "57014", message: "délai dépassé" } };
    expect((await lireRoutine(MAINTENANT).catch((x) => x)).migrationAbsente).toBe(false);
    reponse = { data: [], error: null };
  });
  describe("l'action admin cocherRoutine", () => {
    const form = (cle: string) => { const f = new FormData(); f.set("cle", cle); return f; };
    beforeEach(() => { ecrits.length = 0; journalises.length = 0; reponseEcriture = { data: null, error: null }; admin = { id: "admin-1" }; });
    it("réservée à l'admin : rien n'est écrit sinon", async () => {
      admin = null;
      expect(await cocherRoutine(null, form("reseaux-15min"))).toEqual({ ok: false, message: "Réservé à l'admin." });
      expect(ecrits).toEqual([]);
    });
    it("une clé inconnue est refusée", async () => {
      expect((await cocherRoutine(null, form("<script>"))).ok).toBe(false);
      expect((await cocherRoutine(null, form("autre"))).message).toBe("Ligne de routine inconnue.");
      expect(ecrits).toEqual([]);
    });
    it("cochée : une ligne (clé, jour de Paris calculé par le serveur), sans doublon, et journalisée", async () => {
      vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-28T23:30:00Z"));
      try {
        expect(await cocherRoutine(null, form("reseaux-15min"))).toEqual({ ok: true, message: "C'est fait pour aujourd'hui." });
      } finally { vi.useRealTimers(); }
      expect(ecrits).toEqual([{ table: "admin_routine_ceo", ligne: { cle: "reseaux-15min", jour: "2026-11-29" }, options: { onConflict: "cle,jour", ignoreDuplicates: true } }]);
      expect(journalises).toEqual([["action_admin", { userId: "admin-1", payload: { action: "routine_cochee", cle: "reseaux-15min", jour: "2026-11-29" } }]]);
    });
    it("migration absente : le dit, sans planter", async () => {
      reponseEcriture = { data: null, error: { code: "PGRST205", message: "Could not find the table 'public.admin_routine_ceo'" } };
      expect(await cocherRoutine(null, form("reseaux-15min"))).toEqual({ ok: false, message: "Pas enregistré : la migration 0022 est-elle appliquée ?" });
      expect(journalises).toEqual([]);
    });
  });
});

describe("plafond d'affichage et quota", () => {
  it("12 lignes : toutes dans la liste (le panneau du bureau les montre), le bloc en montre 8, puis « + 4 autres »", () => {
    const attend = Array.from({ length: 11 }, (_, i): LigneJournal => [`Tâche SEO ${i + 1}`, "attention"]);
    const l = bureaux({ journal: journal(entree({ agent: "seo", attend })) }).listeJour;
    expect(PLAFOND_LISTE_JOUR).toBe(8);
    expect(l.lignes).toHaveLength(12);
    expect(l.plafond).toBe(8);
    expect(l.autres).toBe(4);
    expect(l.lignes.at(-1)?.texte).toBe(ROUTINE);
    expect(bureaux().listeJour.autres).toBe(0);
  });
  it("le quota de la bulle ne compte que les premiers envois du jour : les relances viennent en plus", () => {
    const relances = Array.from({ length: 10 }, () => prospect({ statut: "relance", envoyeLe: "2026-11-20T08:00:00Z", relanceLe: "2026-11-28T09:00:00Z" }));
    expect(partisAujourdhui(relances, MAINTENANT)).toBe(0);
    expect(partisAujourdhui([...relances, prospect({ envoyeLe: "2026-11-28T09:00:00Z" })], MAINTENANT)).toBe(1);
    const d = bureaux({ prospection: ps(...relances, ...prets(28)), journal: tournee() });
    expect(d.rappelProspection?.emails).toBe(20);
    expect(d.listeJour.lignes[0].texte).toBe("Pense à valider les e-mails de prospection (20 à envoyer aujourd'hui)");
    const premiers = Array.from({ length: 15 }, () => prospect({ envoyeLe: "2026-11-28T09:00:00Z" }));
    expect(bureaux({ prospection: ps(...premiers, ...relances, ...prets(28)), journal: tournee() }).rappelProspection?.emails).toBe(5);
  });
});

describe("la migration 0022 et la scène", () => {
  it("la routine : une table fermée à tous sauf au serveur, une case par clé et par jour, et son retour", () => {
    const sql = readFileSync("supabase/migrations/0022_routine_ceo.sql", "utf8");
    expect(sql).toMatch(/create table if not exists public\.admin_routine_ceo/);
    expect(sql).toMatch(/primary key \(cle, jour\)/);
    expect(sql).toMatch(/alter table public\.admin_routine_ceo enable row level security/);
    expect(sql).not.toMatch(/create policy/i);
    expect(readFileSync("supabase/migrations/0022_routine_ceo_retour.sql", "utf8")).toMatch(/drop table if exists public\.admin_routine_ceo/);
  });
  it("la scène : la liste du jour lue par net(), liens de l'admin seulement, la case postée à l'action ; la syntaxe tient", () => {
    const r = assembler() as { scene: string; coquille: string; artefact: string };
    expect(() => new Function(r.scene)).not.toThrow();
    expect(r.scene).toContain("d.listeJour.lignes");
    expect(r.scene).toContain("texte: net(l.texte), agent: l.agent ? net(l.agent) : null");
    expect(r.scene).toContain("/^\\/admin(\\/[a-z-]+)*$/.test(l)");
    expect(r.scene).toContain("Rien ne t\\'attend : regarde les estimations de la semaine");
    expect(r.scene).toContain("ls.slice(0, n).map(ligneListeJour)");
    expect(r.scene).toContain('<h3>Ta liste du jour</h3>');
    expect(r.scene).toMatch(/fetch\(ROUTINE, \{ method: "POST", credentials: "same-origin"/);
    expect(r.coquille).toContain('data-routine="/api/admin/bureaux/routine"');
    expect(r.artefact).not.toContain('data-routine="/api');
  });
});
