/**
 * L'Agent Réseaux (28/11/2026) : les contenus préparés (épisodes YouTube longs, extraits verticaux, publications, carrousels),
 * rangés en base depuis le Mac de Daniel pour qu'il les retrouve sur son téléphone (/admin/marketing/reseaux).
 * Table admin_reseaux_contenus (migration 0023), clé service_role lue dans .env.local et jamais affichée.
 *
 *   node scripts/reseaux.mjs verifier <fichier.json>        valide le fichier SANS toucher à la base
 *   node scripts/reseaux.mjs importer <fichier.json>        crée ou met à jour chaque contenu, par sa cle
 *   node scripts/reseaux.mjs lister [statut]                les contenus (a_tourner | a_monter | pret | publie | abandonne)
 *   node scripts/reseaux.mjs marquer <cle> <statut>         change le statut (publie pose la date de publication)
 *   node scripts/reseaux.mjs stats <cle> <fichier.json>     fusionne les chiffres lus sur les captures
 *
 * Le fichier d'« importer » est un TABLEAU de contenus :
 *   [{
 *     "cle": "pub-2026-12-01-forfait",          obligatoire, stable : lettres, chiffres, - et _ (80 caractères au plus)
 *     "type": "extrait",                         obligatoire : episode | extrait | publication | carrousel
 *     "titre": "Extrait · le forfait",           obligatoire, 160 caractères au plus
 *     "episode": "episode-L3",                   la cle de l'épisode parent (dans le fichier ou déjà en base)
 *     "corps": "…",                              le script ou le texte des slides, en markdown
 *     "plateformes": ["youtube_shorts", "tiktok", "instagram_reel"],   youtube | youtube_shorts | tiktok | instagram_reel | instagram_post | linkedin
 *     "prevu_le": "2026-12-01", "heure": "18 h", "fichier": "2026-12-01 · extrait le forfait.mp4",
 *     "legende": "…", "hashtags": "#renovation #travaux #devis", "commentaire_epingle": "…",
 *     "titres_youtube": ["…", "…"],              5 au plus, 100 caractères chacun
 *     "statut": "pret",                          facultatif : a_tourner (vidéo) ou pret (publication, carrousel) pour un nouveau
 *     "ordre": 1
 *   }]
 * Une clé inconnue est refusée. Un champ absent n'est pas touché en base ; à null, il est vidé. Un import ne fait jamais
 * reculer un contenu et ne touche pas au statut d'un contenu publié ou abandonné (pour cela : « marquer »).
 *
 * Le fichier de « stats » : { "tiktok": { "vues": 1200, "partages": 30, "releve_le": "2026-12-03" }, "instagram_reel": { … } }
 * chiffres : vues, duree_moyenne_s, retention_pct, likes, commentaires, partages, enregistrements, abonnes_gagnes, clics_lien.
 *
 * Les sorties sont du JSON sur stdout ; une erreur sort en JSON sur stderr avec le code 1. Les règles sont celles du site :
 * lib/reseaux/regles.mjs, une seule copie.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { STATUTS, clesParentes, estCle, fusionnerStats, ligneImport, lireContenu, marquage, validerImport, validerStats } from "../lib/reseaux/regles.mjs";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const TABLE = "admin_reseaux_contenus";
const COLONNES = "cle, type, titre, episode, corps, plateformes, prevu_le, heure, fichier, legende, hashtags, commentaire_epingle, titres_youtube, statut, publie_le, stats, ordre, lien";

const lireJson = (texte) => {
  try { return { o: JSON.parse(texte) }; } catch (e) { return { erreurs: ["JSON illisible : " + (e instanceof Error ? e.message : String(e))] }; }
};

/** Vérification sans base : { contenus, parentsHorsFichier } ou { erreurs }. */
export function verifierFichier(texte) {
  const j = lireJson(texte);
  return j.erreurs ? j : validerImport(j.o, null);
}

/**
 * Ce que l'import fera, face aux contenus déjà en base (`existants` : { cle: { type, statut, publie_le } }) : la liste des
 * écritures, dans l'ordre (épisodes d'abord), ou { erreurs }. Pur : ne touche pas à la base.
 */
export function preparerImport(texte, existants = {}, maintenant = new Date()) {
  const j = lireJson(texte);
  if (j.erreurs) return j;
  const connus = Object.fromEntries(Object.entries(existants).map(([cle, e]) => [cle, e.type]));
  const r = validerImport(j.o, connus);
  if (r.erreurs) return r;
  const ecritures = [], erreurs = [];
  for (const c of r.contenus) {
    const l = ligneImport(existants[c.cle] ?? null, c, maintenant);
    if (l.erreur) erreurs.push(l.erreur);
    else ecritures.push({ cle: c.cle, action: l.action, ligne: l.ligne });
  }
  return erreurs.length ? { erreurs } : { ecritures };
}

/** Les chiffres d'une capture fusionnés dans ceux du contenu : { stats } ou { erreurs }. Pur. */
export function preparerStats(texte, ancien, maintenant = new Date()) {
  const j = lireJson(texte);
  if (j.erreurs) return j;
  const r = validerStats(j.o, maintenant);
  return r.erreurs ? r : { stats: fusionnerStats(ancien, r.stats) };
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
const migration = (e) => (/does not exist|could not find the table/i.test(e.message ?? "") ? " (la migration 0023 est-elle appliquée ?)" : "");
const verifier = (r) => { if (r.error) throw new Error(r.error.message + migration(r.error)); return r.data; };

async function principal(args) {
  const [cmd, a, b] = args;
  if (cmd === "verifier") {
    if (!a) throw new Error("Usage : node scripts/reseaux.mjs verifier <fichier.json>");
    const r = verifierFichier(readFileSync(a, "utf8"));
    if (r.erreurs) throw new Error("Fichier refusé : " + r.erreurs.join(" · "));
    return sortir({ ok: true, contenus: r.contenus.length, parAType: compter(r.contenus.map((c) => c.type)), parentsAChercherEnBase: r.parentsHorsFichier });
  }
  if (cmd === "importer") {
    if (!a) throw new Error("Usage : node scripts/reseaux.mjs importer <fichier.json>");
    const texte = readFileSync(a, "utf8"), j = lireJson(texte);
    if (j.erreurs) throw new Error("Fichier refusé : " + j.erreurs.join(" · "));
    const cles = [...new Set([...(Array.isArray(j.o) ? j.o.map((o) => o && o.cle).filter(estCle) : []), ...clesParentes(j.o)])];
    const sb = await client();
    const existants = {};
    for (let i = 0; i < cles.length; i += 100) {
      for (const l of verifier(await sb.from(TABLE).select("cle, type, statut, publie_le").in("cle", cles.slice(i, i + 100))) ?? []) existants[l.cle] = l;
    }
    const r = preparerImport(texte, existants);
    if (r.erreurs) throw new Error("Import refusé : " + r.erreurs.join(" · "));
    const crees = [], misAJour = [];
    for (const e of r.ecritures) {
      if (e.action === "creer") { verifier(await sb.from(TABLE).insert(e.ligne).select("cle").single()); crees.push(e.cle); }
      else { verifier(await sb.from(TABLE).update(e.ligne).eq("cle", e.cle).select("cle").single()); misAJour.push(e.cle); }
    }
    return sortir({ ok: true, crees, misAJour });
  }
  if (cmd === "lister") {
    if (a && !STATUTS.includes(a)) throw new Error(`Statut inconnu : ${a} (${STATUTS.join(", ")})`);
    const sb = await client();
    // avant la migration 0024, la colonne `lien` n'existe pas : on relit sans elle
    const req = (cols) => { let q = sb.from(TABLE).select(cols).order("type").order("ordre", { ascending: true, nullsFirst: false }).order("prevu_le", { ascending: true, nullsFirst: false }).limit(1000); if (a) q = q.eq("statut", a); return q; };
    let r = await req(COLONNES);
    if (r.error && /lien/.test(r.error.message ?? "")) r = await req(COLONNES.replace(", lien", ""));
    const lignes = (verifier(r) ?? []).map(lireContenu).filter(Boolean);
    return sortir(lignes.map((c) => ({ cle: c.cle, type: c.type, titre: c.titre, statut: c.statut, episode: c.episode, prevu_le: c.prevu_le, heure: c.heure, publie_le: c.publie_le, stats: c.stats, ...(c.lien ? { lien: c.lien } : {}) })));
  }
  if (cmd === "marquer") {
    if (!estCle(a) || !b) throw new Error(`Usage : node scripts/reseaux.mjs marquer <cle> <${STATUTS.join(" | ")}>`);
    const sb = await client();
    const existant = verifier(await sb.from(TABLE).select("statut, publie_le").eq("cle", a).maybeSingle());
    const m = marquage(existant, b);
    if (m.erreur) throw new Error(`${a} : ${m.erreur}`);
    const l = verifier(await sb.from(TABLE).update(m.maj).eq("cle", a).select("cle, statut, publie_le").single());
    return sortir({ ok: true, ...l });
  }
  if (cmd === "stats") {
    if (!estCle(a) || !b) throw new Error("Usage : node scripts/reseaux.mjs stats <cle> <fichier.json>");
    const sb = await client();
    const existant = verifier(await sb.from(TABLE).select("stats").eq("cle", a).maybeSingle());
    if (!existant) throw new Error(`${a} : contenu introuvable`);
    const r = preparerStats(readFileSync(b, "utf8"), existant.stats);
    if (r.erreurs) throw new Error("Chiffres refusés : " + r.erreurs.join(" · "));
    const l = verifier(await sb.from(TABLE).update({ stats: r.stats, maj_le: new Date().toISOString() }).eq("cle", a).select("cle, stats").single());
    return sortir({ ok: true, ...l });
  }
  throw new Error("Sous-commandes : verifier <fichier.json> · importer <fichier.json> · lister [statut] · marquer <cle> <statut> · stats <cle> <fichier.json>");
}

const compter = (xs) => xs.reduce((o, x) => ({ ...o, [x]: (o[x] ?? 0) + 1 }), {});

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  principal(process.argv.slice(2)).catch((e) => {
    console.error(JSON.stringify({ erreur: e instanceof Error ? e.message : String(e) }));
    process.exit(1);
  });
}
