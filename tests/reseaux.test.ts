import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
/* Les pages admin ont leur propre garde (03/12/2026) : l'admin est connecté ici. */
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/auth")>()), getAdmin: async () => ({ id: "admin-1", email: "a@x.fr" }) }));
/** Une fausse base : chaque table rend ce qu'on a posé dans `tables` (sinon « table absente »). Rien ne touche à Supabase. */
type Rep = { data: unknown; error: { code?: string; message: string } | null };
const ABSENTE: Rep = { data: null, error: { code: "42P01", message: 'relation "x" does not exist' } };
let tables: Record<string, Rep> = {};
vi.mock("@/lib/supabase/admin", () => ({
  supabaseAdmin: () => ({
    from: (t: string) => {
      const c: Record<string, unknown> = {};
      for (const m of ["select", "eq", "gte", "in", "order", "limit", "maybeSingle", "single"]) c[m] = () => c;
      c.then = (ok: (v: Rep) => unknown) => Promise.resolve(tables[t] ?? ABSENTE).then(ok);
      return c;
    },
  }),
}));
import { existsSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  STATUTS, clesParentes, fusionnerStats, ligneImport, lireContenu, lireStats, marquage, organiser, peutMarquerPublie, statutParDefaut, validerContenu, validerImport, validerStats,
  type Contenu,
} from "@/lib/reseaux/regles.mjs";
import * as Script from "../scripts/reseaux.mjs";
/** Les résultats du script (JavaScript sans types), lus d'une seule forme. */
type Resultat = { ecritures?: unknown[]; erreurs?: string[]; stats?: unknown; contenus?: unknown[]; parentsHorsFichier?: string[] };
const preparerImport = (...a: Parameters<typeof Script.preparerImport>) => Script.preparerImport(...a) as Resultat;
const preparerStats = (...a: Parameters<typeof Script.preparerStats>) => Script.preparerStats(...a) as Resultat;
const verifierFichier = (t: string) => Script.verifierFichier(t) as Resultat;
import { construireBureaux, type SourcesBureaux } from "@/lib/bureaux/donnees";
import { LIENS_AGENTS } from "@/lib/bureaux/liste-du-jour";
import { assembler } from "../maquettes/bureaux/assembler.mjs";

/** L'Agent Réseaux en base (migration 0023) et le découpage de Marketing en Prospection · SEO · Réseaux (28/11/2026). */
const MAINTENANT = new Date("2026-11-30T09:00:00Z"); // lundi 30 novembre 2026, 10 h à Paris
const AMORCE = "/Users/dani/Desktop/CLAUDE CODE/avyora-marketing/reseaux/amorce-episodes.json";
const contenu = (c: Partial<Contenu> = {}): Contenu => ({
  cle: "pub-1", type: "publication", titre: "Une publication", episode: null, corps: null, plateformes: ["tiktok"], prevu_le: null, heure: null, fichier: null,
  legende: null, hashtags: null, commentaire_epingle: null, titres_youtube: [], statut: "pret", publie_le: null, stats: {}, ordre: null, lien: null, ...c,
});

describe("valider un contenu (lib/reseaux/regles.mjs, partagé par le script et le site)", () => {
  it("un contenu complet passe, nettoyé ; seuls les champs donnés sont rendus", () => {
    const r = validerContenu({
      cle: "pub-2026-12-01-forfait", type: "extrait", titre: "  Extrait ·   le forfait ", episode: "episode-L3", corps: "Ligne 1  \r\nLigne 2\n", plateformes: ["tiktok", "instagram_reel"],
      prevu_le: "2026-12-01", heure: " 18 h ", fichier: "2026-12-01 · extrait le forfait.mp4", legende: "Si tu lis ce mot…\nne signe pas.", hashtags: "#devis   #travaux",
      commentaire_epingle: "Le mot, c'est « forfait ».", titres_youtube: ["Le forfait"], statut: "pret", ordre: 2,
    });
    expect(r.contenu).toEqual({
      cle: "pub-2026-12-01-forfait", type: "extrait", titre: "Extrait · le forfait", episode: "episode-L3", corps: "Ligne 1\nLigne 2", plateformes: ["tiktok", "instagram_reel"],
      prevu_le: "2026-12-01", heure: "18 h", fichier: "2026-12-01 · extrait le forfait.mp4", legende: "Si tu lis ce mot…\nne signe pas.", hashtags: "#devis #travaux",
      commentaire_epingle: "Le mot, c'est « forfait ».", titres_youtube: ["Le forfait"], statut: "pret", ordre: 2,
    });
    expect(validerContenu({ cle: "episode-L1", type: "episode", titre: "L1" }).contenu).toEqual({ cle: "episode-L1", type: "episode", titre: "L1" });
    expect(validerContenu({ cle: "x", type: "publication", titre: "t", fichier: null, plateformes: null }).contenu).toEqual({ cle: "x", type: "publication", titre: "t", fichier: null, plateformes: [] });
  });
  it("refuse strictement, avec toutes les raisons", () => {
    const erreurs = (o: unknown) => validerContenu(o).erreurs ?? [];
    expect(erreurs([])).toEqual(["un contenu doit être un objet JSON"]);
    expect(erreurs({ cle: "a b", type: "story", titre: "" })).toHaveLength(3);
    expect(erreurs({ cle: "x", type: "episode", titre: "t", legend: "faute" })[0]).toMatch(/^clé inconnue : legend/);
    expect(erreurs({ cle: "x", type: "episode", titre: "t", stats: {} })[0]).toMatch(/^stats ne s'importe pas/);
    expect(erreurs({ cle: "x", type: "episode", titre: "t", publie_le: "2026-12-01" })[0]).toMatch(/^publie_le ne s'importe pas/);
    expect(erreurs({ cle: "x".repeat(81), type: "episode", titre: "t" })[0]).toMatch(/^cle illisible/);
    expect(erreurs({ cle: "x", type: "episode", titre: "t".repeat(161) })).toEqual(["titre trop long (160 caractères)"]);
    expect(erreurs({ cle: "x", type: "episode", titre: "t", episode: "episode-L1" })).toEqual(["un épisode n'a pas d'épisode parent"]);
    expect(erreurs({ cle: "x", type: "extrait", titre: "t", episode: "x" })).toEqual(["un contenu ne peut pas être son propre épisode"]);
    expect(erreurs({ cle: "x", type: "extrait", titre: "t", plateformes: ["instagram_story"] })[0]).toMatch(/^plateforme inconnue : instagram_story/);
    expect(erreurs({ cle: "x", type: "extrait", titre: "t", plateformes: ["tiktok", "tiktok"] })).toEqual(["plateformes : une plateforme en double"]);
    expect(erreurs({ cle: "x", type: "extrait", titre: "t", prevu_le: "2026-02-30" })).toEqual(["prevu_le illisible (AAAA-MM-JJ)"]);
    expect(erreurs({ cle: "x", type: "extrait", titre: "t", statut: "en_ligne" })[0]).toMatch(/^statut inconnu/);
    expect(erreurs({ cle: "x", type: "extrait", titre: "t", ordre: 1.5 })).toEqual(["ordre : un entier de 0 à 10000"]);
    expect(erreurs({ cle: "x", type: "extrait", titre: "t", legende: "l".repeat(2201) })).toEqual(["legende trop long (2200 caractères)"]);
    expect(erreurs({ cle: "x", type: "extrait", titre: "t", legende: "l".repeat(2200) })).toEqual([]);
    expect(erreurs({ cle: "x", type: "extrait", titre: "t", hashtags: 3 })).toEqual(["hashtags doit être un texte"]);
    expect(erreurs({ cle: "x", type: "episode", titre: "t", titres_youtube: ["a", "b", "c", "d", "e", "f"] })).toEqual(["titres_youtube : 5 titres au plus (6 reçus)"]);
    expect(erreurs({ cle: "x", type: "episode", titre: "t", titres_youtube: ["t".repeat(101)] })[0]).toMatch(/limite de YouTube/);
  });
  it("un fichier d'import : un tableau, des clés uniques, des épisodes parents connus ; les épisodes d'abord", () => {
    expect(validerImport({}).erreurs).toEqual(["le fichier doit contenir un tableau JSON de contenus [ {...}, {...} ]"]);
    expect(validerImport([]).erreurs).toEqual(["le fichier est vide"]);
    expect(validerImport(Array.from({ length: 301 }, (_, i) => ({ cle: `c${i}`, type: "publication", titre: "t" }))).erreurs?.[0]).toMatch(/^300 contenus au plus/);
    const doublon = validerImport([{ cle: "a", type: "publication", titre: "t" }, { cle: "a", type: "publication", titre: "t" }]);
    expect(doublon.erreurs).toEqual(["[1] a : cle en double dans le fichier"]);
    const fichier = [{ cle: "extrait-L1-1", type: "extrait", titre: "x", episode: "episode-L1" }, { cle: "episode-L1", type: "episode", titre: "L1" }, { cle: "pub", type: "publication", titre: "p", episode: "episode-L9" }];
    // sans base : le parent hors du fichier est seulement signalé
    const r = validerImport(fichier, null);
    expect(r.contenus?.map((c) => c.cle)).toEqual(["episode-L1", "extrait-L1-1", "pub"]);
    expect(r.parentsHorsFichier).toEqual(["episode-L9"]);
    expect(clesParentes(fichier)).toEqual(["episode-L1", "episode-L9"]);
    // avec la base : un parent inconnu est refusé, un parent qui n'est pas un épisode aussi
    expect(validerImport(fichier, {}).erreurs).toEqual(["pub : épisode parent inconnu « episode-L9 » (ni dans le fichier ni en base)"]);
    expect(validerImport(fichier, { "episode-L9": "publication" }).erreurs).toEqual(["pub : « episode-L9 » n'est pas un épisode (publication)"]);
    expect(validerImport(fichier, { "episode-L9": "episode" }).contenus).toHaveLength(3);
  });
  it("l'import ne fait jamais reculer un contenu, ne touche pas un publié ou un abandonné, ne change pas le type", () => {
    const c = (x: Record<string, unknown>) => validerContenu({ cle: "e", type: "episode", titre: "t", ...x }).contenu!;
    expect(statutParDefaut("episode")).toBe("a_tourner");
    expect(statutParDefaut("carrousel")).toBe("pret");
    const neuf = ligneImport(null, c({}), MAINTENANT);
    expect(neuf).toEqual({ action: "creer", ligne: { cle: "e", type: "episode", titre: "t", statut: "a_tourner", publie_le: null, maj_le: MAINTENANT.toISOString() } });
    expect(ligneImport(null, c({ statut: "publie" }), MAINTENANT).ligne?.publie_le).toBe(MAINTENANT.toISOString());
    const existant = (statut: string, publie_le: string | null = null) => ({ type: "episode" as const, statut: statut as Contenu["statut"], publie_le });
    expect(ligneImport(existant("a_monter"), c({ statut: "a_tourner" }), MAINTENANT).ligne?.statut).toBe("a_monter");   // pas de recul
    expect(ligneImport(existant("a_monter"), c({ statut: "pret" }), MAINTENANT).ligne?.statut).toBe("pret");            // avance
    expect(ligneImport(existant("a_monter"), c({}), MAINTENANT).ligne?.statut).toBe("a_monter");                         // pas de statut donné
    expect(ligneImport(existant("pret"), c({ statut: "abandonne" }), MAINTENANT).ligne?.statut).toBe("abandonne");
    expect(ligneImport(existant("publie", "2026-11-29T10:00:00Z"), c({ statut: "pret" }), MAINTENANT).ligne).toEqual({ cle: "e", type: "episode", titre: "t", statut: "publie", maj_le: MAINTENANT.toISOString() });
    expect(ligneImport(existant("abandonne"), c({ statut: "pret" }), MAINTENANT).ligne?.statut).toBe("abandonne");
    expect(ligneImport(existant("pret"), c({ statut: "publie" }), MAINTENANT).ligne?.publie_le).toBe(MAINTENANT.toISOString());
    expect(ligneImport({ type: "extrait", statut: "pret", publie_le: null }, c({}), MAINTENANT).erreur).toBe("e : déjà en base comme « extrait », le type ne change pas");
  });
  it("marquer : publie pose la date (une seule fois), la quitter l'efface ; « Marquer publié » seulement avant publication", () => {
    expect(marquage({ statut: "pret", publie_le: null }, "publie", MAINTENANT).maj).toEqual({ statut: "publie", publie_le: MAINTENANT.toISOString(), maj_le: MAINTENANT.toISOString() });
    expect(marquage({ statut: "publie", publie_le: "2026-11-29T10:00:00Z" }, "publie", MAINTENANT).maj?.publie_le).toBe("2026-11-29T10:00:00Z");
    expect(marquage({ statut: "publie", publie_le: "2026-11-29T10:00:00Z" }, "pret", MAINTENANT).maj).toEqual({ statut: "pret", publie_le: null, maj_le: MAINTENANT.toISOString() });
    expect(marquage({ statut: "pret", publie_le: null }, "en_ligne").erreur).toMatch(/^statut inconnu/);
    expect(marquage(null, "publie").erreur).toBe("contenu introuvable");
    expect(STATUTS.filter(peutMarquerPublie)).toEqual(["a_tourner", "a_monter", "pret"]);
  });
  it("les chiffres des captures : stricts, par plateforme, fusionnés (un chiffre relu remplace l'ancien)", () => {
    const r = validerStats({ tiktok: { vues: 1200, partages: 30, retention_pct: 41.5 }, instagram_reel: { vues: 800, releve_le: "2026-12-03" } }, MAINTENANT);
    expect(r.stats).toEqual({ tiktok: { releve_le: "2026-11-30", vues: 1200, partages: 30, retention_pct: 41.5 }, instagram_reel: { releve_le: "2026-12-03", vues: 800 } });
    const erreurs = (o: unknown) => validerStats(o, MAINTENANT).erreurs ?? [];
    expect(erreurs([])).toHaveLength(1);
    expect(erreurs({})).toEqual(["aucun chiffre"]);
    expect(erreurs({ facebook: { vues: 1 } })[0]).toMatch(/^plateforme inconnue : facebook/);
    expect(erreurs({ tiktok: { vue: 1 } })[0]).toMatch(/^tiktok : chiffre inconnu vue/);
    expect(erreurs({ tiktok: { vues: -1 } })).toEqual(["tiktok.vues : un nombre entier positif"]);
    expect(erreurs({ tiktok: { vues: 1.5 } })).toEqual(["tiktok.vues : un nombre entier positif"]);
    expect(erreurs({ tiktok: { retention_pct: 120 } })).toEqual(["tiktok.retention_pct : un nombre positif de 0 à 100"]);
    expect(erreurs({ tiktok: { releve_le: "2026-12-03" } })).toEqual(["tiktok : aucun chiffre"]);
    expect(fusionnerStats({ tiktok: { vues: 100, likes: 5 }, inconnu: { vues: 1 } }, { tiktok: { vues: 1200 }, youtube_shorts: { vues: 50 } })).toEqual({ tiktok: { vues: 1200, likes: 5 }, youtube_shorts: { vues: 50 } });
    expect(lireStats({ tiktok: { vues: 3, bidon: "x", releve_le: "pas une date" }, facebook: { vues: 1 } })).toEqual({ tiktok: { vues: 3 } });
  });
  it("une ligne lue en base est nettoyée ; une ligne inutilisable est ignorée", () => {
    expect(lireContenu({ cle: "x", type: "story", statut: "pret", titre: "t" })).toBeNull();
    expect(lireContenu({ cle: "x", type: "publication", statut: "pret", titre: "t", plateformes: ["tiktok", "myspace"], titres_youtube: ["a", 3], stats: null, ordre: "2" }))
      .toMatchObject({ plateformes: ["tiktok"], titres_youtube: ["a"], stats: {}, ordre: null, legende: null });
  });
  it("la page s'organise : le prochain épisode à tourner, la semaine (retards compris), le prêt sans date, le publié", () => {
    const cs = [
      contenu({ cle: "episode-L1", type: "episode", statut: "a_monter", ordre: 1 }),
      contenu({ cle: "episode-L3", type: "episode", statut: "a_tourner", ordre: 2 }),
      contenu({ cle: "episode-L2", type: "episode", statut: "a_tourner", ordre: 3 }),
      contenu({ cle: "extrait-L3-2", type: "extrait", episode: "episode-L3", statut: "a_tourner", ordre: 2 }),
      contenu({ cle: "extrait-L3-1", type: "extrait", episode: "episode-L3", statut: "a_tourner", ordre: 1 }),
      contenu({ cle: "retard", prevu_le: "2026-11-29" }),
      contenu({ cle: "jeudi", prevu_le: "2026-12-03", heure: "18 h" }),
      contenu({ cle: "jeudi-midi", prevu_le: "2026-12-03", heure: "12 h" }),
      contenu({ cle: "trop-loin", prevu_le: "2026-12-07" }),
      contenu({ cle: "deja", prevu_le: "2026-12-01", statut: "publie", publie_le: "2026-11-30T08:00:00Z" }),
      contenu({ cle: "sans-date" }),
      contenu({ cle: "abandon", statut: "abandonne", prevu_le: "2026-12-01" }),
    ];
    const o = organiser(cs, MAINTENANT);
    expect(o.aTourner?.episode.cle).toBe("episode-L3");
    expect(o.aTourner?.extraits.map((x) => x.cle)).toEqual(["extrait-L3-1", "extrait-L3-2"]);
    expect(o.suivants.map((x) => x.cle)).toEqual(["episode-L2"]);
    expect(o.auMontage.map((x) => x.episode.cle)).toEqual(["episode-L1"]);
    expect(o.semaine.map((x) => [x.cle, x.enRetard])).toEqual([["retard", true], ["jeudi-midi", false], ["jeudi", false]]);
    expect(o.prets.map((x) => x.cle)).toEqual(["sans-date"]);
    expect(o.publies.map((x) => x.cle)).toEqual(["deja"]);
  });

  it("les réponses aux communautés (0024) : leur propre liste, les 14 derniers jours, jamais dans la semaine ni le prêt", () => {
    const r = (x: Partial<Contenu>) => contenu({ type: "reponse", plateformes: [], ...x });
    const o = organiser([
      r({ cle: "rep-recente", prevu_le: "2026-11-30", lien: "https://www.reddit.com/r/vosfinances/comments/abc" }),
      r({ cle: "rep-semaine-passee", prevu_le: "2026-11-23" }),
      r({ cle: "rep-trop-vieille", prevu_le: "2026-11-10" }),
      r({ cle: "rep-sans-date" }),
      r({ cle: "rep-publiee", prevu_le: "2026-11-30", statut: "publie", publie_le: "2026-11-30T08:00:00Z" }),
      contenu({ cle: "sans-date" }),
    ], MAINTENANT);
    expect(o.reponses.map((x) => x.cle)).toEqual(["rep-recente", "rep-semaine-passee", "rep-sans-date"]);
    expect(o.prets.map((x) => x.cle)).toEqual(["sans-date"]);
    expect(o.semaine).toEqual([]);
    expect(o.publies.map((x) => x.cle)).toEqual(["rep-publiee"]);
  });

  it("le lien d'une question : https seulement, borné, vidable", () => {
    const base = { cle: "rep-1", type: "reponse", titre: "Devis salle de bain correct ?" };
    expect(validerContenu({ ...base, lien: " https://forum.exemple.fr/q/12 " }).contenu?.lien).toBe("https://forum.exemple.fr/q/12");
    expect(validerContenu({ ...base, lien: null }).contenu?.lien).toBeNull();
    for (const mauvais of ["http://forum.exemple.fr", "javascript:alert(1)", "https://a b", "https://" + "x".repeat(500), 12])
      expect(validerContenu({ ...base, lien: mauvais }).erreurs?.[0]).toMatch(/lien illisible/);
    expect(lireContenu({ ...base, statut: "pret", plateformes: [], titres_youtube: [], stats: {}, lien: "javascript:alert(1)" })?.lien).toBeNull();
    expect(statutParDefaut("reponse")).toBe("pret");
  });
});

describe("la migration 0025 : LinkedIn", () => {
  it("ajoute la plateforme linkedin, acceptée par les règles et les chiffres", () => {
    const sql = readFileSync("supabase/migrations/0025_reseaux_linkedin.sql", "utf8");
    expect(sql).toMatch(/array\['youtube', 'youtube_shorts', 'tiktok', 'instagram_reel', 'instagram_post', 'linkedin'\]::text\[\] and cardinality\(plateformes\) <= 6/);
    expect(readFileSync("supabase/migrations/0025_reseaux_linkedin_retour.sql", "utf8")).toMatch(/array_remove\(plateformes, 'linkedin'\)/);
    expect(validerContenu({ cle: "pub-2026-12-02-linkedin", type: "publication", titre: "Post LinkedIn", plateformes: ["linkedin"] }).contenu?.plateformes).toEqual(["linkedin"]);
    expect(validerStats({ linkedin: { vues: 1200, commentaires: 14 } }, new Date("2026-12-04T09:00:00Z")).stats?.linkedin).toMatchObject({ vues: 1200, commentaires: 14 });
  });
});

describe("la migration 0024", () => {
  it("ajoute courtier et chasseur aux cibles, le type « reponse » et la colonne lien, avec son retour", () => {
    const sql = readFileSync("supabase/migrations/0024_cibles_courtier_reponses.sql", "utf8");
    expect(sql).toMatch(/check \(cible in \('artisan', 'agence', 'architecte', 'societe', 'createur', 'courtier', 'chasseur'\)\)/);
    expect(sql).toMatch(/check \(type in \('episode', 'extrait', 'publication', 'carrousel', 'reponse'\)\)/);
    expect(sql).toMatch(/add column if not exists lien text/);
    expect(sql).not.toMatch(/create policy/i);
    const retour = readFileSync("supabase/migrations/0024_cibles_courtier_reponses_retour.sql", "utf8");
    expect(retour).toMatch(/drop column if exists lien/);
    expect(retour).toMatch(/cible = 'societe'/);
  });
});

describe("le script du Mac (scripts/reseaux.mjs) suit les mêmes règles que le site", () => {
  it("une seule copie des règles : le script et l'action du site importent lib/reseaux/regles.mjs", () => {
    expect(readFileSync("scripts/reseaux.mjs", "utf8")).toMatch(/from "\.\.\/lib\/reseaux\/regles\.mjs"/);
    expect(readFileSync("lib/actions/reseaux.ts", "utf8")).toMatch(/from "@\/lib\/reseaux\/regles\.mjs"/);
    expect(readFileSync("lib/data/reseaux.ts", "utf8")).toMatch(/from "@\/lib\/reseaux\/regles\.mjs"/);
  });
  it("verifier et importer : JSON illisible refusé, sinon exactement validerImport puis ligneImport", () => {
    expect(verifierFichier("{pas du json").erreurs?.[0]).toMatch(/^JSON illisible/);
    const fichier = [{ cle: "episode-L1", type: "episode", titre: "L1" }, { cle: "extrait-L1-1", type: "extrait", titre: "x", episode: "episode-L1", statut: "pret" }];
    expect(verifierFichier(JSON.stringify(fichier))).toEqual(validerImport(fichier, null));
    const r = preparerImport(JSON.stringify(fichier), { "episode-L1": { type: "episode", statut: "a_monter", publie_le: null } }, MAINTENANT);
    expect(r.ecritures).toEqual([
      { cle: "episode-L1", action: "maj", ligne: { cle: "episode-L1", type: "episode", titre: "L1", statut: "a_monter", maj_le: MAINTENANT.toISOString() } },
      { cle: "extrait-L1-1", action: "creer", ligne: { cle: "extrait-L1-1", type: "extrait", titre: "x", episode: "episode-L1", statut: "pret", publie_le: null, maj_le: MAINTENANT.toISOString() } },
    ]);
    expect(preparerImport(JSON.stringify([{ cle: "e", type: "extrait", titre: "t", episode: "absent" }]), {}).erreurs?.[0]).toMatch(/épisode parent inconnu/);
    expect(preparerImport(JSON.stringify([{ cle: "e", type: "extrait", titre: "t" }]), { e: { type: "episode", statut: "pret", publie_le: null } }).erreurs).toEqual(["e : déjà en base comme « episode », le type ne change pas"]);
  });
  it("stats : les mêmes règles, fusionnées dans les anciens chiffres", () => {
    expect(preparerStats(JSON.stringify({ tiktok: { vues: 10 } }), { tiktok: { likes: 2 } }, MAINTENANT)).toEqual({ stats: { tiktok: { likes: 2, releve_le: "2026-11-30", vues: 10 } } });
    expect(preparerStats(JSON.stringify({ tiktok: { vue: 10 } }), {}).erreurs?.[0]).toMatch(/chiffre inconnu/);
  });
  it("la clé service_role n'est jamais affichée ; aucune publication sur un réseau, ni dans le script ni sur le site", () => {
    const script = readFileSync("scripts/reseaux.mjs", "utf8"), action = readFileSync("lib/actions/reseaux.ts", "utf8");
    expect(script).not.toMatch(/console\.(log|error)\([^)]*SERVICE_ROLE/);
    for (const src of [script, action]) expect(src).not.toMatch(/graph\.instagram|graph\.facebook|open\.tiktokapis|googleapis\.com\/upload|fetch\(/);
    expect(action).toMatch(/const admin = await getAdmin\(\);\n  if \(!admin\)/);
    expect(action).toMatch(/revalidatePath\("\/admin\/marketing\/reseaux"\)/);
  });
});

describe.skipIf(!existsSync(AMORCE))("l'amorce des épisodes (avyora-marketing/reseaux/amorce-episodes.json)", () => {
  const amorce = () => JSON.parse(readFileSync(AMORCE, "utf8"));
  it("passe la validation stricte, sans base : 7 épisodes dans l'ordre conseillé et leurs extraits, clés uniques", () => {
    const a = amorce(), r = verifierFichier(readFileSync(AMORCE, "utf8"));
    expect(r.erreurs).toBeUndefined();
    expect(r.parentsHorsFichier).toEqual([]);
    const episodes = a.filter((c: Contenu) => c.type === "episode");
    expect(episodes.map((c: Contenu) => [c.cle, c.ordre])).toEqual([["episode-L1", 1], ["episode-L3", 2], ["episode-L2", 3], ["episode-L5", 4], ["episode-L4", 5], ["episode-L7", 6], ["episode-L6", 7]]);
    for (const e of episodes) {
      expect(e.statut).toBe("a_tourner");
      expect(e.titres_youtube.length).toBeGreaterThan(0);
      expect(e.corps).toMatch(/0:00 accroche/);
    }
    const extraits = a.filter((c: Contenu) => c.type === "extrait");
    expect(extraits.length).toBeGreaterThanOrEqual(7);
    for (const x of extraits) { expect(x.statut).toBe("a_tourner"); expect(episodes.some((e: Contenu) => e.cle === x.episode)).toBe(true); }
    expect(new Set(a.map((c: Contenu) => c.cle)).size).toBe(a.length);
    expect(Object.fromEntries(episodes.map((e: Contenu) => [e.cle, extraits.filter((x: Contenu) => x.episode === e.cle).length]))).toEqual({
      "episode-L1": 3, "episode-L3": 4, "episode-L2": 4, "episode-L5": 3, "episode-L4": 4, "episode-L7": 2, "episode-L6": 5,
    });
  });
  it("fidèle au fichier : rien sur Miami ni les États-Unis, les [crochets] restent des crochets", () => {
    const texte = readFileSync(AMORCE, "utf8");
    expect(texte).not.toMatch(/Miami|États-Unis|visa/i);
    expect(texte).toContain("[montant A]");
  });
});

describe("la migration 0023", () => {
  it("une table fermée à tous sauf au serveur, bornée, et son retour", () => {
    const sql = readFileSync("supabase/migrations/0023_reseaux_contenus.sql", "utf8");
    expect(sql).toMatch(/create table if not exists public\.admin_reseaux_contenus/);
    expect(sql).toMatch(/cle text not null unique/);
    expect(sql).toMatch(/type text not null check \(type in \('episode', 'extrait', 'publication', 'carrousel'\)\)/);
    expect(sql).toMatch(/statut text not null default 'a_tourner' check \(statut in \('a_tourner', 'a_monter', 'pret', 'publie', 'abandonne'\)\)/);
    for (const col of ["titre", "corps", "plateformes", "prevu_le", "heure", "fichier", "legende", "hashtags", "commentaire_epingle", "titres_youtube", "publie_le", "stats", "ordre", "cree_le", "maj_le"]) expect(sql).toMatch(new RegExp(`\\n  ${col} `));
    expect(sql).toMatch(/alter table public\.admin_reseaux_contenus enable row level security/);
    expect(sql).not.toMatch(/create policy/i);
    expect(readFileSync("supabase/migrations/0023_reseaux_contenus_retour.sql", "utf8")).toMatch(/drop table if exists public\.admin_reseaux_contenus/);
  });
});

const rendre = async (chemin: string) => {
  const { default: Page } = await import(chemin);
  return renderToStaticMarkup(await Page({ searchParams: Promise.resolve({}) }));
};

describe("les pages Marketing", () => {
  it("Réseaux sans la migration 0023 (ni 0021) : un message calme, pas de plantage", async () => {
    tables = {};
    const html = await rendre("@/app/admin/marketing/reseaux/page");
    expect(html).toContain("Migration 0023 à appliquer");
    expect(html).toContain("Migration 0021 à appliquer");
  });
  it("Réseaux avec des contenus : l'épisode à tourner, la semaine avec ses boutons « Copier » et « Marquer publié », les chiffres", async () => {
    const auj = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
    tables = {
      admin_reseaux_contenus: { error: null, data: [
        { cle: "episode-L1", type: "episode", titre: "L1. « J'étais de l'autre côté du devis »", corps: "- **0:00 accroche** : <script>x</script>", plateformes: ["youtube"], titres_youtube: ["J'ai écrit des devis"], statut: "a_tourner", ordre: 1 },
        { cle: "pub-forfait", type: "extrait", titre: "Extrait · le forfait", episode: "episode-L1", plateformes: ["tiktok"], prevu_le: auj, heure: "18 h", legende: "Si tu lis ce mot…", hashtags: "#devis", commentaire_epingle: "Le mot : forfait.", statut: "pret" },
        { cle: "vieux", type: "carrousel", titre: "Carrousel publié", statut: "publie", publie_le: "2026-11-20T10:00:00Z", stats: { instagram_post: { vues: 1234, enregistrements: 12 } } },
      ] },
      admin_agents_journal: { error: null, data: [{ le: "2026-11-28T08:00:00Z", agent: "reseaux", jour: "2026-11-28", resume: "Agent Réseaux mis en service", faits: [], chiffres: {}, attend: [], prochaine: "lundi 9 h" }] },
    };
    const html = await rendre("@/app/admin/marketing/reseaux/page");
    expect(html).toContain("Le prochain épisode");
    expect(html).toContain("Le script");
    expect(html).not.toContain("<script>x");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toMatch(/aria-label="Copier : la légende"/);
    expect(html).toMatch(/aria-label="Copier : le commentaire"/);
    expect(html).toMatch(/Marquer publié/);
    expect(html).toMatch(/1\s234 vues · 12 enregistrements/);
    expect(html).toContain("Agent Réseaux mis en service");
    tables = {};
  });
  it("SEO : relevé, rapport et journal ; sans tables, les messages de migration", async () => {
    tables = {};
    const html = await rendre("@/app/admin/marketing/seo/page");
    expect(html).toContain("applique la migration 0020");
    expect(html).toContain("Migration 0021 à appliquer");
  });
  it("/admin/marketing : la vue d'ensemble, une carte par agent vers SA sous-page (sans tables, sans plantage)", async () => {
    tables = {};
    const html = await rendre("@/app/admin/marketing/page");
    for (const l of ["/admin/marketing/prospection", "/admin/marketing/seo", "/admin/marketing/reseaux"]) expect(html).toContain(`href="${l}"`);
    expect(html).toContain("Migration 0021 à appliquer");
  });
  it("Prospection a déménagé sous /admin/marketing/prospection, telle quelle (ses filtres pointent sur sa nouvelle adresse)", async () => {
    const src = readFileSync("app/admin/marketing/prospection/page.tsx", "utf8");
    expect(src).toContain("<ChangerStatut");
    expect(src).toContain("<MarquerEnvoye");
    expect(src).toContain('`/admin/marketing/prospection?${t}` : "/admin/marketing/prospection"');
    tables = {};
    expect(await rendre("@/app/admin/marketing/prospection/page")).toContain("applique la migration 0019");
    for (const f of ["lib/actions/prospection.ts", "lib/actions/seo.ts"]) expect(readFileSync(f, "utf8")).toMatch(/revalidatePath\("\/admin\/marketing\/(prospection|seo)"\)/);
  });
});

describe("le menu de l'admin : Marketing et ses trois sous-pages", () => {
  const menu = async (chemin: string) => {
    const { default: AdminNav } = await import("@/components/admin/AdminNav");
    return renderToStaticMarkup(createElement(AdminNav, { email: "a@x.fr", badges: {}, chemin }));
  };
  it("dans Marketing : les sous-liens (ordinateur et mobile), la sous-page courante marquée", async () => {
    const html = await menu("/admin/marketing/seo");
    for (const l of ["/admin/marketing/prospection", "/admin/marketing/seo", "/admin/marketing/reseaux"]) expect(html.split(`href="${l}"`).length - 1).toBe(2);
    const courants = (h: string) => [...h.matchAll(/<a [^>]*aria-current="page"[^>]*>/g)].map((m) => m[0].match(/href="([^"]+)"/)![1]);
    expect(courants(html)).toEqual(["/admin/marketing/seo", "/admin/marketing/seo"]);   // la rubrique est surlignée, mais la page courante, c'est la sous-page
    expect(courants(await menu("/admin/marketing"))).toEqual(["/admin/marketing", "/admin/marketing"]);
  });
  it("hors de Marketing : pas de sous-liens", async () => {
    expect(await menu("/admin/inscrits")).not.toContain("/admin/marketing/seo");
  });
});

describe("les bureaux 3D mènent chaque agent à SA sous-page", () => {
  const sources = (s: Partial<SourcesBureaux> = {}): SourcesBureaux => ({ inscrits: [], plans: [], demandes: [], artisans: [], devis: [], avisAModerer: 0, enLigne: null, journee: null, maintenant: MAINTENANT, ...s });
  it("les données : un lien par bureau d'agent ; la salle Marketing mène à la vue d'ensemble", () => {
    const d = construireBureaux(sources({ journal: { derniers: {}, semaine: [] } }));
    expect(d.agentsMarketing.prospection.lien).toBe("/admin/marketing/prospection");
    expect(d.agentsMarketing.seo.lien).toBe("/admin/marketing/seo");
    expect(d.agentsMarketing.reseaux.lien).toBe("/admin/marketing/reseaux");
    expect(LIENS_AGENTS).toEqual({ prospection: "/admin/marketing/prospection", seo: "/admin/marketing/seo", reseaux: "/admin/marketing/reseaux" });
    expect(d.pieces.marketing.lien).toBe("/admin/marketing");
  });
  it("la scène : « Ouvrir dans l'admin » du bureau d'un agent prend son lien (données du site, sinon sa fiche), filtré", () => {
    const r = assembler() as { scene: string };
    expect(() => new Function(r.scene)).not.toThrow();
    expect(r.scene).toContain("href=\"' + (v.lien || def.lien) + '\">Ouvrir dans l\\'admin</a>");
    for (const l of ["/admin/marketing/prospection", "/admin/marketing/seo", "/admin/marketing/reseaux"]) expect(r.scene).toContain(`lien: "${l}"`);
    expect(r.scene).toContain('lien: typeof v.lien === "string" && /^\\/admin(\\/[a-z-]+)*$/.test(v.lien) ? v.lien : null');
    expect(r.scene).not.toMatch(/"\/admin\/marketing", \{/);
  });
});
