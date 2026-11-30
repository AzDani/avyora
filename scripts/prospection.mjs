/**
 * L'Agent Prospection (28/11/2026) : la base des prospects, lue et écrite depuis le Mac de Daniel.
 *
 * Les e-mails de prospection partent de contact@getavyora.fr par une tâche Claude Code sur le Mac, JAMAIS par le site.
 * Cette tâche se sert de ce script pour savoir à qui elle a déjà écrit, qui a dit STOP, qui relancer, et pour noter
 * chaque envoi. Table admin_prospects (migration 0019), clé service_role lue dans .env.local et jamais affichée.
 *
 *   node scripts/prospection.mjs importer <fichier.json>   ajoute les NOUVEAUX prospects (un e-mail ou un @compte connu n'est jamais écrasé)
 *   node scripts/prospection.mjs connus                    [{ email, statut, canal, instagram }] de tous les prospects (doublons, STOP)
 *   node scripts/prospection.mjs marquer <email|@compte> <statut> [note]
 *   node scripts/prospection.mjs a-relancer                envoyés sans réponse depuis au moins 7 jours (une seule relance)
 *   node scripts/prospection.mjs stats                     comptes par statut, par cible, envois du jour et de la semaine
 *
 * Deux canaux (migration 0021) : « email » (par défaut ; les e-mails partent du Mac) et « instagram » (l'agent prépare le
 * message, Daniel l'envoie lui-même à la main). Une ligne d'import Instagram : { "canal": "instagram", "instagram": "@compte",
 * "entreprise": "...", "cible": "...", ... } ; l'e-mail y est facultatif. La cible « createur » n'existe que sur Instagram.
 * Un STOP vaut pour TOUS les canaux : une ligne Instagram qui porte un e-mail déjà en STOP est refusée.
 *
 * Les sorties sont du JSON sur stdout. « stop » = la personne a répondu STOP : on ne lui écrit PLUS JAMAIS (obligation
 * légale) ; marquer refuse de la repasser en « envoye » ou « relance ».
 *
 * Les petites règles (statuts, cibles, canaux, transitions, e-mail, @compte, délai de relance) sont la copie de lib/prospection/statuts.ts : Node ne
 * peut pas importer ce fichier TypeScript. tests/prospection.test.ts vérifie que les deux copies restent identiques.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const TABLE = "admin_prospects";

export const STATUTS = ["a_envoyer", "envoye", "relance", "repondu", "interesse", "rdv", "inscrit", "refus", "stop", "erreur"];
export const CIBLES = ["artisan", "agence", "architecte", "societe", "createur", "courtier", "chasseur"];   // courtier, chasseur : migration 0024
export const CANAUX = ["email", "instagram"];
export const STATUTS_REPONSE = ["repondu", "interesse", "rdv", "inscrit", "refus", "stop"];
export const INTERDITS_APRES_STOP = ["a_envoyer", "envoye", "relance"];
export const RELANCE_JOURS = 7;

/** « Jean.Dupont@Exemple.FR  » → « jean.dupont@exemple.fr » ; null si ce n'est pas une adresse e-mail. */
export function normaliserEmail(brut) {
  if (typeof brut !== "string") return null;
  const e = brut.trim().toLowerCase();
  if (e.length > 254 || !/^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/.test(e)) return null;
  return e;
}

/** « @Reno.Chez_Moi », « reno.chez_moi », « https://www.instagram.com/reno.chez_moi/ » → « @reno.chez_moi » ; null sinon. */
export function normaliserInstagram(brut) {
  if (typeof brut !== "string") return null;
  let c = brut.trim().toLowerCase();
  const m = c.match(/^(?:https?:\/\/)?(?:www\.)?instagram\.com\/([^/?#]+)\/?(?:[?#].*)?$/);
  if (m) c = m[1];
  if (c.startsWith("@")) c = c.slice(1);
  return /^[a-z0-9._]{1,30}$/.test(c) ? "@" + c : null;
}

/** La cible « createur » (particuliers qui racontent leur rénovation) ne se prospecte que sur Instagram, jamais par e-mail. */
export function cibleAutorisee(cible, canal) {
  if (cible === "createur" && canal !== "instagram") return { ok: false, raison: "La cible « createur » ne se prospecte que sur Instagram, jamais par e-mail." };
  return { ok: true };
}

/** Peut-on passer de `de` à `vers` ? Un statut inconnu est refusé ; après un STOP, plus rien qui mène à un envoi. */
export function transition(de, vers) {
  if (!STATUTS.includes(vers)) return { ok: false, raison: `Statut inconnu : ${String(vers)}` };
  if (!STATUTS.includes(de)) return { ok: false, raison: `Statut actuel inconnu : ${String(de)}` };
  if (de === "stop" && INTERDITS_APRES_STOP.includes(vers)) return { ok: false, raison: "Cette personne a répondu STOP : on ne lui écrit plus jamais." };
  return { ok: true };
}

/** Les dates à poser en passant à `statut`, seulement si elles sont encore vides. Repasser en `a_envoyer` efface les dates
 * d'envoi (renvoi d'un e-mail refusé : il repartira comme un premier envoi). Même règle que lib/prospection/statuts.ts. */
export function datesAPoser(statut, existant, maintenant) {
  const iso = maintenant.toISOString(), d = {};
  if (statut === "a_envoyer") {
    if (existant.envoye_le) d.envoye_le = null;
    if (existant.relance_le) d.relance_le = null;
    return d;
  }
  if (statut === "envoye" && !existant.envoye_le) d.envoye_le = iso;
  if (statut === "relance" && !existant.relance_le) d.relance_le = iso;
  if (STATUTS_REPONSE.includes(statut) && !existant.reponse_le) d.reponse_le = iso;
  return d;
}

const fmtJour = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" });
function jourParis(t) {
  const [y, m, d] = fmtJour.format(t).split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

/** Combien de jours (heure de Paris) après le jour de `debut`, jusqu'au jour de `fin` compris, week-end compris. */
export function joursEcoules(debut, fin) {
  return Math.max(0, Math.round((jourParis(fin) - jourParis(debut)) / 864e5));
}

/** Les prospects (lignes de la base) à relancer : envoyés, jamais relancés, depuis au moins 7 jours (week-end compris). */
export function aRelancer(lignes, maintenant) {
  return lignes.filter((l) => l.statut === "envoye" && !l.relance_le && l.envoye_le && joursEcoules(new Date(l.envoye_le), maintenant) >= RELANCE_JOURS);
}

const LONGUEURS = { contact: 120, metier: 80, commune: 80, ville: 80, source: 120, objet: 250, lot: 20 };
const propre = (v) => (v == null ? "" : String(v).trim().replace(/\s+/g, " "));

/** Un objet du fichier d'import → { ligne } prête pour la base, ou { raison } s'il est refusé. */
export function validerProspect(o, maintenant = new Date()) {
  if (!o || typeof o !== "object") return { raison: "pas un objet" };
  const canal = o.canal == null || o.canal === "" ? "email" : o.canal;
  if (!CANAUX.includes(canal)) return { raison: `canal inconnu (${CANAUX.join(", ")})` };
  const vide = (v) => v == null || propre(v) === "";
  const email = vide(o.email) ? null : normaliserEmail(o.email);
  if (!vide(o.email) && !email) return { raison: "adresse e-mail illisible" };
  if (canal === "email" && !email) return { raison: "adresse e-mail illisible" };
  const instagram = vide(o.instagram) ? null : normaliserInstagram(o.instagram);
  if (!vide(o.instagram) && !instagram) return { raison: "@compte Instagram illisible (lettres, chiffres, point, tiret bas ; 30 caractères)" };
  if (canal === "instagram" && !instagram) return { raison: "@compte Instagram manquant (obligatoire sur le canal instagram)" };
  const entreprise = propre(o.entreprise);
  if (!entreprise || entreprise.length > 200) return { raison: "nom d'entreprise manquant ou trop long (200 caractères)" };
  if (!CIBLES.includes(o.cible)) return { raison: `cible inconnue (${CIBLES.join(", ")})` };
  const autorisee = cibleAutorisee(o.cible, canal);
  if (!autorisee.ok) return { raison: autorisee.raison };
  const ligne = { canal, entreprise, cible: o.cible };
  if (email) ligne.email = email;
  if (instagram) ligne.instagram = instagram;
  for (const [k, max] of Object.entries(LONGUEURS)) {
    const v = propre(o[k]);
    if (v.length > max) return { raison: `${k} trop long (${max} caractères)` };
    if (v) ligne[k] = v;
  }
  if (o.siren != null && propre(o.siren) !== "") {
    const siren = String(o.siren).replace(/\s/g, "");
    if (!/^\d{9}$/.test(siren)) return { raison: "SIREN illisible (9 chiffres)" };
    ligne.siren = siren;
  }
  const statut = o.statut == null || o.statut === "" ? "a_envoyer" : o.statut;
  if (!STATUTS.includes(statut)) return { raison: `statut inconnu : ${String(statut)}` };
  ligne.statut = statut;
  if (o.envoye_le != null && o.envoye_le !== "") {
    if (Number.isNaN(Date.parse(o.envoye_le))) return { raison: "envoye_le illisible" };
    ligne.envoye_le = new Date(o.envoye_le).toISOString();
  }
  Object.assign(ligne, datesAPoser(statut, ligne, maintenant));
  return { ligne };
}

/** L'identifiant lisible d'une ligne d'import, pour les refus : l'e-mail, sinon le @compte. */
function nomLigne(o) {
  const email = normaliserEmail(o && o.email), insta = normaliserInstagram(o && o.instagram);
  return email ?? insta ?? String((o && (o.email || o.instagram)) ?? "");
}

/** Le fichier d'import → les lignes valides (sans doublon d'e-mail ni de @compte dans le fichier) et les refusées. */
export function preparerImport(tableau, maintenant = new Date()) {
  if (!Array.isArray(tableau)) throw new Error("Le fichier doit contenir un tableau JSON de prospects.");
  const lignes = [], rejetes = [], emails = new Set(), comptes = new Set();
  for (const o of tableau) {
    const r = validerProspect(o, maintenant);
    const email = nomLigne(o);
    if (r.raison) { rejetes.push({ email, raison: r.raison }); continue; }
    const l = r.ligne;
    if ((l.email && emails.has(l.email)) || (l.instagram && comptes.has(l.instagram))) { rejetes.push({ email, raison: "en double dans le fichier" }); continue; }
    if (l.email) emails.add(l.email);
    if (l.instagram) comptes.add(l.instagram);
    lignes.push(l);
  }
  return { lignes, rejetes };
}

/**
 * Les lignes prêtes face aux prospects déjà en base ({ email, instagram, statut }) : un e-mail ou un @compte connu n'est JAMAIS
 * réimporté ni écrasé (« deja_connus ») ; une ligne Instagram qui porte un e-mail déjà en STOP est REFUSÉE (un STOP vaut
 * pour tous les canaux).
 */
export function filtrerConnus(lignes, connus) {
  const parEmail = new Map(), parCompte = new Map();
  for (const c of connus) { if (c.email) parEmail.set(c.email, c); if (c.instagram) parCompte.set(c.instagram, c); }
  const nouvelles = [], deja_connus = [], rejetes = [];
  for (const l of lignes) {
    const nom = l.email ?? l.instagram, parE = l.email ? parEmail.get(l.email) : null, parC = l.instagram ? parCompte.get(l.instagram) : null;
    if ((parE && parE.statut === "stop") || (parC && parC.statut === "stop")) {
      if (l.canal === "instagram") { rejetes.push({ email: nom, raison: "cette personne a répondu STOP : on ne la contacte plus, sur aucun canal" }); continue; }
    }
    if (parE || parC) { deja_connus.push(nom); continue; }
    nouvelles.push(l);
  }
  return { nouvelles, deja_connus, rejetes };
}

/** « marquer » : un e-mail ou un @compte → la colonne et la valeur à chercher ; null si ce n'est ni l'un ni l'autre. */
export function identifiant(brut) {
  const email = normaliserEmail(brut);
  if (email) return { colonne: "email", valeur: email };
  const insta = normaliserInstagram(brut);
  return insta ? { colonne: "instagram", valeur: insta } : null;
}

/** La semaine en cours commence le lundi (heure de Paris). */
function lundiParis(t) {
  const j = jourParis(t), jour = new Date(j).getUTCDay();
  return j - ((jour + 6) % 7) * 864e5;
}

/** Les comptes : par statut, par cible, premiers envois d'aujourd'hui et de cette semaine (heure de Paris), et par canal. */
export function stats(lignes, maintenant) {
  const parStatut = Object.fromEntries(STATUTS.map((k) => [k, 0])), parCible = Object.fromEntries(CIBLES.map((k) => [k, 0]));
  const parCanal = Object.fromEntries(CANAUX.map((k) => [k, { total: 0, a_envoyer: 0, envoyes_aujourdhui: 0, envoyes_semaine: 0 }]));
  const auj = jourParis(maintenant), lundi = lundiParis(maintenant);
  let aujourdhui = 0, semaine = 0;
  for (const l of lignes) {
    const c = parCanal[l.canal ?? "email"];
    if (l.statut in parStatut) parStatut[l.statut]++;
    if (l.cible in parCible) parCible[l.cible]++;
    if (c) { c.total++; if (l.statut === "a_envoyer") c.a_envoyer++; }
    if (l.envoye_le) {
      const j = jourParis(new Date(l.envoye_le));
      if (j === auj) { aujourdhui++; if (c) c.envoyes_aujourdhui++; }
      if (j >= lundi && j <= auj) { semaine++; if (c) c.envoyes_semaine++; }
    }
  }
  return { total: lignes.length, par_statut: parStatut, par_cible: parCible, par_canal: parCanal, envoyes_aujourdhui: aujourdhui, envoyes_semaine: semaine, a_relancer: aRelancer(lignes, maintenant).length };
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

/** Toutes les lignes (par pages de 1 000). */
async function tout(sb, colonnes, filtre = (q) => q) {
  const res = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await filtre(sb.from(TABLE).select(colonnes)).order("cree_le", { ascending: true }).range(de, de + 999);
    if (error) throw new Error(error.message + (/canal|instagram/.test(error.message) ? " (la migration 0021 est-elle appliquée ?)" : ""));
    res.push(...data);
    if (data.length < 1000) return res;
  }
}

const sortir = (o) => console.log(JSON.stringify(o, null, 2));

async function principal(args) {
  const [cmd, ...reste] = args;
  const maintenant = new Date();
  if (cmd === "importer") {
    if (!reste[0]) throw new Error("Usage : node scripts/prospection.mjs importer <fichier.json>");
    const { lignes, rejetes } = preparerImport(JSON.parse(readFileSync(reste[0], "utf8")), maintenant);
    const sb = await client();
    // Les prospects déjà connus (e-mail, @compte, STOP) : rien de connu n'est réécrit, et un STOP bloque tous les canaux.
    const f = filtrerConnus(lignes, await tout(sb, "email, instagram, statut"));
    let ajoutes = 0;
    const deja = [...f.deja_connus];
    for (const l of f.nouvelles) {
      // Une par une, en simple insertion : si la ligne est apparue entre-temps (doublon d'e-mail ou de @compte), Postgres la
      // refuse (23505) et elle compte comme déjà connue ; une ligne existante n'est JAMAIS modifiée.
      const { error } = await sb.from(TABLE).insert(l);
      if (error && error.code === "23505") { deja.push(l.email ?? l.instagram); continue; }
      if (error) throw new Error(error.message + (/column|canal|instagram/i.test(error.message) ? " (la migration 0021 est-elle appliquée ?)" : ""));
      ajoutes++;
    }
    return sortir({ ajoutes, deja_connus: deja.length, deja_connus_liste: deja, rejetes: [...rejetes, ...f.rejetes] });
  }
  if (cmd === "connus") return sortir(await tout(await client(), "email, statut, canal, instagram"));
  if (cmd === "marquer") {
    const [brut, statut, ...note] = reste, id = identifiant(brut);
    if (!id || !statut) throw new Error("Usage : node scripts/prospection.mjs marquer <email|@compte> <statut> [note]");
    if (!STATUTS.includes(statut)) throw new Error(`Statut inconnu : ${statut} (${STATUTS.join(", ")})`);
    const sb = await client();
    const { data, error } = await sb.from(TABLE).select("statut, envoye_le, relance_le, reponse_le").eq(id.colonne, id.valeur).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error(`Prospect inconnu : ${id.valeur}`);
    const t = transition(data.statut, statut);
    if (!t.ok) throw new Error(t.raison);
    const maj = { statut, maj_le: maintenant.toISOString(), ...datesAPoser(statut, data, maintenant) };
    const texte = note.join(" ").trim();
    if (texte) maj.note = texte.slice(0, 1000);
    const { error: e2 } = await sb.from(TABLE).update(maj).eq(id.colonne, id.valeur);
    if (e2) throw new Error(e2.message);
    return sortir({ [id.colonne]: id.valeur, avant: data.statut, statut, ...maj });
  }
  if (cmd === "a-relancer") {
    const lignes = await tout(await client(), "email, canal, instagram, entreprise, contact, cible, metier, commune, ville, objet, lot, statut, envoye_le, relance_le", (q) => q.eq("statut", "envoye").is("relance_le", null));
    return sortir(aRelancer(lignes, maintenant));
  }
  if (cmd === "stats") return sortir(stats(await tout(await client(), "statut, cible, canal, envoye_le, relance_le"), maintenant));
  throw new Error("Sous-commandes : importer <fichier.json> · connus · marquer <email|@compte> <statut> [note] · a-relancer · stats");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  principal(process.argv.slice(2)).catch((e) => {
    console.error(JSON.stringify({ erreur: e instanceof Error ? e.message : String(e) }));
    process.exit(1);
  });
}
