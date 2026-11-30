/**
 * L'Agent Réseaux (28/11/2026) : les règles PURES des contenus (épisodes YouTube, extraits verticaux, publications,
 * carrousels), en JavaScript pour être lues À LA FOIS par le site (/admin/marketing/reseaux, lib/data/reseaux.ts) et par le
 * script du Mac (scripts/reseaux.mjs). Une seule copie : rien à garder synchronisé. Rien ici ne lit la base.
 *
 * Table admin_reseaux_contenus (migration 0023). Un contenu = une ligne, reconnue par sa `cle` (stable : « episode-L1 »,
 * « extrait-L1-1 », « pub-2026-12-01-forfait »). L'agent importe ; Daniel publie lui-même et coche « Marquer publié ».
 */
import { jourParis } from "../journal/regles.mjs";

/** « reponse » (migration 0024) : une réponse préparée pour un forum ou un groupe ; Daniel la publie lui-même depuis son compte. */
export const TYPES = ["episode", "extrait", "publication", "carrousel", "reponse"];
/** « linkedin » : migration 0025 (30/11/2026). */
export const PLATEFORMES = ["youtube", "youtube_shorts", "tiktok", "instagram_reel", "instagram_post", "linkedin"];
export const STATUTS = ["a_tourner", "a_monter", "pret", "publie", "abandonne"];
/** Les chiffres lus sur les captures de Daniel (les mêmes noms que stats.csv de l'outil de l'agent). */
export const STATS = ["vues", "duree_moyenne_s", "retention_pct", "likes", "commentaires", "partages", "enregistrements", "abonnes_gagnes", "clics_lien"];

export const NOMS_TYPES = { episode: "Épisode", extrait: "Extrait", publication: "Publication", carrousel: "Carrousel", reponse: "Réponse à publier" };
export const NOMS_PLATEFORMES = { youtube: "YouTube", youtube_shorts: "YouTube Shorts", tiktok: "TikTok", instagram_reel: "Reel Instagram", instagram_post: "Post Instagram", linkedin: "LinkedIn" };
export const NOMS_STATUTS = { a_tourner: "À tourner", a_monter: "Au montage", pret: "Prêt", publie: "Publié", abandonne: "Abandonné" };
export const NOMS_STATS = {
  vues: "vues", duree_moyenne_s: "s regardées en moyenne", retention_pct: "% de rétention", likes: "j'aime", commentaires: "commentaires",
  partages: "partages", enregistrements: "enregistrements", abonnes_gagnes: "abonnés gagnés", clics_lien: "clics sur le lien",
};

export const LIMITES = {
  cle: 80, titre: 160, corps: 20000, legende: 2200, hashtags: 500, commentaire: 1000, titreYoutube: 100, titresYoutube: 5,
  fichier: 200, heure: 20, ordre: 10000, import: 300, lien: 500,
};
const CLE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
/** Les champs qu'un fichier d'import peut porter. */
export const CHAMPS = ["cle", "type", "titre", "episode", "corps", "plateformes", "prevu_le", "heure", "fichier", "legende", "hashtags", "commentaire_epingle", "titres_youtube", "statut", "ordre", "lien"];
/** Des colonnes de la table qui ne s'importent pas : elles ont leur propre commande. */
const HORS_IMPORT = {
  stats: "les chiffres passent par « node scripts/reseaux.mjs stats <cle> <fichier.json> »",
  publie_le: "la date de publication se pose avec « marquer <cle> publie » (ou le bouton « Marquer publié » du site)",
  id: "posée par la base", cree_le: "posée par la base", maj_le: "posée par la base",
};
/** L'ordre d'avancement : un import ne fait jamais reculer un contenu (pour reculer : « marquer »). */
const RANG = { a_tourner: 0, a_monter: 1, pret: 2, publie: 3 };

const estObjet = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const uneLigne = (v) => String(v).trim().replace(/\s+/g, " ");
const paragraphe = (v) => String(v).replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "").trim();

export const estCle = (v) => typeof v === "string" && CLE.test(v);
export const estStatut = (v) => typeof v === "string" && STATUTS.includes(v);
export const estType = (v) => typeof v === "string" && TYPES.includes(v);
export const estPlateforme = (v) => typeof v === "string" && PLATEFORMES.includes(v);
/** L'adresse d'une question (réponse aux communautés) : https seulement, sans espace ni guillemet. */
export const estLien = (v) => typeof v === "string" && v.length <= LIMITES.lien && /^https:\/\/[^\s"'<>]+$/.test(v);

/** « 2026-12-01 » valide (le 30 février ne passe pas). */
export function estJour(v) {
  const m = typeof v === "string" && v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

/** Le statut par défaut d'un nouveau contenu : une vidéo est à tourner ; une publication ou un carrousel, prêt. */
export const statutParDefaut = (type) => (type === "episode" || type === "extrait" ? "a_tourner" : "pret");

/**
 * Valide STRICTEMENT un contenu à importer. Rend { contenu } (seulement les champs donnés, nettoyés) ou { erreurs } (toutes
 * d'un coup). cle, type et titre sont obligatoires ; une clé inconnue est refusée (une faute de frappe ne passe pas).
 * Un champ absent n'est pas touché en base ; un champ à null est vidé.
 */
export function validerContenu(o) {
  if (!estObjet(o)) return { erreurs: ["un contenu doit être un objet JSON"] };
  const erreurs = [], c = {};
  for (const k of Object.keys(o)) {
    if (HORS_IMPORT[k]) erreurs.push(`${k} ne s'importe pas : ${HORS_IMPORT[k]}`);
    else if (!CHAMPS.includes(k)) erreurs.push(`clé inconnue : ${k} (${CHAMPS.join(", ")})`);
  }
  if (!estCle(o.cle)) erreurs.push(`cle illisible : ${String(o.cle)} (lettres, chiffres, - et _, ${LIMITES.cle} caractères au plus, ex. « episode-L1 »)`);
  else c.cle = o.cle;
  if (!estType(o.type)) erreurs.push(`type inconnu : ${String(o.type)} (${TYPES.join(", ")})`);
  else c.type = o.type;
  const titre = typeof o.titre === "string" ? uneLigne(o.titre) : "";
  if (!titre) erreurs.push("titre vide");
  else if (titre.length > LIMITES.titre) erreurs.push(`titre trop long (${LIMITES.titre} caractères)`);
  else c.titre = titre;

  const texte = (k, max, propre) => {
    if (!(k in o)) return;
    if (o[k] === null) { c[k] = null; return; }
    if (typeof o[k] !== "string") { erreurs.push(`${k} doit être un texte`); return; }
    const t = propre(o[k]);
    if (t.length > max) erreurs.push(`${k} trop long (${max} caractères)`);
    else c[k] = t || null;
  };
  texte("corps", LIMITES.corps, paragraphe);
  texte("legende", LIMITES.legende, paragraphe);
  texte("commentaire_epingle", LIMITES.commentaire, paragraphe);
  texte("hashtags", LIMITES.hashtags, uneLigne);
  texte("heure", LIMITES.heure, uneLigne);
  texte("fichier", LIMITES.fichier, uneLigne);

  if ("lien" in o) {
    if (o.lien === null) c.lien = null;
    else if (typeof o.lien !== "string" || !estLien(o.lien.trim())) erreurs.push(`lien illisible (une adresse https://, ${LIMITES.lien} caractères au plus)`);
    else c.lien = o.lien.trim();
  }

  if ("episode" in o && o.episode !== null) {
    if (!estCle(o.episode)) erreurs.push(`episode illisible : ${String(o.episode)} (la cle de l'épisode parent)`);
    else if (o.type === "episode") erreurs.push("un épisode n'a pas d'épisode parent");
    else if (o.episode === o.cle) erreurs.push("un contenu ne peut pas être son propre épisode");
    else c.episode = o.episode;
  } else if ("episode" in o) c.episode = null;

  if ("plateformes" in o) {
    if (o.plateformes === null) c.plateformes = [];
    else if (!Array.isArray(o.plateformes)) erreurs.push(`plateformes doit être un tableau (${PLATEFORMES.join(", ")})`);
    else {
      const inconnues = o.plateformes.filter((p) => !estPlateforme(p));
      if (inconnues.length) erreurs.push(`plateforme inconnue : ${inconnues.map(String).join(", ")} (${PLATEFORMES.join(", ")})`);
      else if (new Set(o.plateformes).size !== o.plateformes.length) erreurs.push("plateformes : une plateforme en double");
      else c.plateformes = [...o.plateformes];
    }
  }
  if ("titres_youtube" in o) {
    if (o.titres_youtube === null) c.titres_youtube = [];
    else if (!Array.isArray(o.titres_youtube)) erreurs.push("titres_youtube doit être un tableau de textes");
    else if (o.titres_youtube.length > LIMITES.titresYoutube) erreurs.push(`titres_youtube : ${LIMITES.titresYoutube} titres au plus (${o.titres_youtube.length} reçus)`);
    else {
      const ts = [];
      o.titres_youtube.forEach((t, i) => {
        const v = typeof t === "string" ? uneLigne(t) : "";
        if (!v) erreurs.push(`titres_youtube[${i}] vide`);
        else if (v.length > LIMITES.titreYoutube) erreurs.push(`titres_youtube[${i}] trop long (${LIMITES.titreYoutube} caractères, la limite de YouTube)`);
        else ts.push(v);
      });
      c.titres_youtube = ts;
    }
  }
  if ("prevu_le" in o) {
    if (o.prevu_le === null) c.prevu_le = null;
    else if (!estJour(o.prevu_le)) erreurs.push("prevu_le illisible (AAAA-MM-JJ)");
    else c.prevu_le = o.prevu_le;
  }
  if ("statut" in o) {
    if (!estStatut(o.statut)) erreurs.push(`statut inconnu : ${String(o.statut)} (${STATUTS.join(", ")})`);
    else c.statut = o.statut;
  }
  if ("ordre" in o) {
    if (o.ordre === null) c.ordre = null;
    else if (!Number.isInteger(o.ordre) || o.ordre < 0 || o.ordre > LIMITES.ordre) erreurs.push(`ordre : un entier de 0 à ${LIMITES.ordre}`);
    else c.ordre = o.ordre;
  }
  return erreurs.length ? { erreurs } : { contenu: c };
}

/** Les clés d'épisode citées par un fichier d'import (même abîmé) : le script cherche en base celles qui n'y sont pas. */
export function clesParentes(donnees) {
  const liste = Array.isArray(donnees) ? donnees : [];
  return [...new Set(liste.filter(estObjet).map((o) => o.episode).filter(estCle))];
}

/**
 * Valide un fichier d'import entier : un tableau de contenus (1 à 300), clés uniques, épisodes parents connus.
 * `connus` : { cle: type } des contenus déjà en base (le script les lit) ; null = ne pas vérifier les parents hors du fichier
 * (vérification sans base) : ils sont alors rendus dans `parentsHorsFichier`.
 */
export function validerImport(donnees, connus = null) {
  if (!Array.isArray(donnees)) return { erreurs: ["le fichier doit contenir un tableau JSON de contenus [ {...}, {...} ]"] };
  if (!donnees.length) return { erreurs: ["le fichier est vide"] };
  if (donnees.length > LIMITES.import) return { erreurs: [`${LIMITES.import} contenus au plus par fichier (${donnees.length} reçus)`] };
  const erreurs = [], contenus = [], vus = new Set();
  donnees.forEach((o, i) => {
    const r = validerContenu(o), nom = `[${i}]${estObjet(o) && typeof o.cle === "string" ? " " + o.cle : ""}`;
    if (r.erreurs) { for (const e of r.erreurs) erreurs.push(`${nom} : ${e}`); return; }
    if (vus.has(r.contenu.cle)) { erreurs.push(`${nom} : cle en double dans le fichier`); return; }
    vus.add(r.contenu.cle);
    contenus.push(r.contenu);
  });
  const dansFichier = new Map(contenus.map((c) => [c.cle, c.type])), horsFichier = new Set();
  for (const c of contenus) {
    if (!c.episode) continue;
    const type = dansFichier.get(c.episode) ?? (connus ? connus[c.episode] : undefined);
    if (type === undefined) {
      if (connus) erreurs.push(`${c.cle} : épisode parent inconnu « ${c.episode} » (ni dans le fichier ni en base)`);
      else horsFichier.add(c.episode);
    } else if (type !== "episode") erreurs.push(`${c.cle} : « ${c.episode} » n'est pas un épisode (${type})`);
  }
  if (erreurs.length) return { erreurs };
  // les épisodes d'abord : un extrait ne s'écrit qu'une fois son épisode en base
  contenus.sort((a, b) => (a.type === "episode" ? 0 : 1) - (b.type === "episode" ? 0 : 1));
  return { contenus, parentsHorsFichier: [...horsFichier] };
}

/**
 * La ligne à écrire pour un contenu importé, face à ce qui est déjà en base (`existant` : { type, statut, publie_le } ou null).
 * Un import ne fait jamais reculer un contenu, ne touche jamais un contenu publié ou abandonné (son statut reste), et ne
 * change jamais le type d'une clé. Rend { action: "creer" | "maj", ligne } ou { erreur }.
 */
export function ligneImport(existant, c, maintenant = new Date()) {
  const iso = maintenant.toISOString();
  if (!existant) {
    const statut = c.statut ?? statutParDefaut(c.type);
    return { action: "creer", ligne: { ...c, statut, publie_le: statut === "publie" ? iso : null, maj_le: iso } };
  }
  if (existant.type !== c.type) return { erreur: `${c.cle} : déjà en base comme « ${existant.type} », le type ne change pas` };
  let statut = existant.statut;
  if (c.statut && existant.statut !== "publie" && existant.statut !== "abandonne" && (c.statut === "abandonne" || RANG[c.statut] > RANG[existant.statut])) statut = c.statut;
  const ligne = { ...c, statut, maj_le: iso };
  if (statut === "publie" && !existant.publie_le) ligne.publie_le = iso;
  return { action: "maj", ligne };
}

/**
 * Le changement de statut demandé par « marquer » (script) ou « Marquer publié » (site). Passer à « publie » pose publie_le
 * (s'il est vide) ; quitter « publie » l'efface. Rend { maj } ou { erreur }.
 */
export function marquage(existant, statut, maintenant = new Date()) {
  if (!estStatut(statut)) return { erreur: `statut inconnu : ${String(statut)} (${STATUTS.join(", ")})` };
  if (!existant || !estStatut(existant.statut)) return { erreur: "contenu introuvable" };
  const maj = { statut, maj_le: maintenant.toISOString() };
  if (statut === "publie") maj.publie_le = existant.publie_le || maintenant.toISOString();
  else if (existant.publie_le) maj.publie_le = null;
  return { maj };
}

/** Le bouton « Marquer publié » du site : pour un contenu pas encore publié et pas abandonné. */
export const peutMarquerPublie = (statut) => statut === "a_tourner" || statut === "a_monter" || statut === "pret";

/**
 * Valide STRICTEMENT les chiffres d'une capture : { plateforme: { chiffre: nombre, releve_le?: "AAAA-MM-JJ" } }.
 * Rend { stats } (releve_le posé à aujourd'hui, heure de Paris, s'il manque) ou { erreurs }.
 */
export function validerStats(o, maintenant = new Date()) {
  if (!estObjet(o)) return { erreurs: ['le fichier doit contenir un objet JSON { "tiktok": { "vues": 1200 }, ... }'] };
  const erreurs = [], stats = {};
  if (!Object.keys(o).length) return { erreurs: ["aucun chiffre"] };
  for (const [p, v] of Object.entries(o)) {
    if (!estPlateforme(p)) { erreurs.push(`plateforme inconnue : ${p} (${PLATEFORMES.join(", ")})`); continue; }
    if (!estObjet(v)) { erreurs.push(`${p} doit être un objet { vues: 1200, partages: 30 }`); continue; }
    const s = {};
    for (const [k, n] of Object.entries(v)) {
      if (k === "releve_le") { if (estJour(n)) s.releve_le = n; else erreurs.push(`${p}.releve_le illisible (AAAA-MM-JJ)`); continue; }
      if (!STATS.includes(k)) { erreurs.push(`${p} : chiffre inconnu ${k} (${STATS.join(", ")})`); continue; }
      const decimal = k === "retention_pct" || k === "duree_moyenne_s";
      if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || (!decimal && !Number.isInteger(n)) || (k === "retention_pct" && n > 100)) {
        erreurs.push(`${p}.${k} : ${decimal ? "un nombre positif" : "un nombre entier positif"}${k === "retention_pct" ? " de 0 à 100" : ""}`);
        continue;
      }
      s[k] = n;
    }
    if (!Object.keys(s).some((k) => k !== "releve_le")) { if (!erreurs.some((e) => e.startsWith(p))) erreurs.push(`${p} : aucun chiffre`); continue; }
    stats[p] = { releve_le: s.releve_le ?? jourParis(maintenant), ...s };
  }
  return erreurs.length ? { erreurs } : { stats };
}

/** Les nouveaux chiffres fusionnés dans les anciens, plateforme par plateforme (un chiffre relu remplace l'ancien). */
export function fusionnerStats(ancien, nouveau) {
  const res = {};
  for (const [p, v] of Object.entries(estObjet(ancien) ? ancien : {})) if (estPlateforme(p) && estObjet(v)) res[p] = { ...v };
  for (const [p, v] of Object.entries(nouveau)) res[p] = { ...(res[p] ?? {}), ...v };
  return res;
}

/** Des stats lues en base → propres (plateformes et chiffres connus seulement), dans l'ordre des plateformes. */
export function lireStats(v) {
  if (!estObjet(v)) return {};
  const res = {};
  for (const p of PLATEFORMES) {
    const s = v[p];
    if (!estObjet(s)) continue;
    const propre = {};
    for (const k of STATS) if (typeof s[k] === "number" && Number.isFinite(s[k])) propre[k] = s[k];
    if (!Object.keys(propre).length) continue;
    res[p] = { ...(estJour(s.releve_le) ? { releve_le: s.releve_le } : {}), ...propre };
  }
  return res;
}

/** Une ligne lue en base → un contenu propre ; null si elle est inutilisable. */
export function lireContenu(l) {
  if (!estObjet(l) || !estCle(l.cle) || !estType(l.type) || !estStatut(l.statut) || typeof l.titre !== "string") return null;
  const texte = (v) => (typeof v === "string" && v ? v : null);
  const liste = (v, ok) => (Array.isArray(v) ? v.filter(ok) : []);
  return {
    cle: l.cle, type: l.type, titre: l.titre, episode: estCle(l.episode) ? l.episode : null, corps: texte(l.corps),
    plateformes: liste(l.plateformes, estPlateforme), prevu_le: estJour(l.prevu_le) ? l.prevu_le : null, heure: texte(l.heure),
    fichier: texte(l.fichier), legende: texte(l.legende), hashtags: texte(l.hashtags), commentaire_epingle: texte(l.commentaire_epingle),
    titres_youtube: liste(l.titres_youtube, (t) => typeof t === "string" && !!t), statut: l.statut, publie_le: texte(l.publie_le),
    stats: lireStats(l.stats), ordre: Number.isInteger(l.ordre) ? l.ordre : null, lien: estLien(l.lien) ? l.lien : null,
  };
}

const parOrdre = (a, b) => (a.ordre ?? 1e9) - (b.ordre ?? 1e9) || a.cle.localeCompare(b.cle);
/** Un jour AAAA-MM-JJ décalé de n jours. */
const plus = (jour, n) => new Date(Date.parse(jour + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);

/**
 * Ce que la page /admin/marketing/reseaux affiche :
 *  - aTourner : le prochain épisode « à tourner » dans l'ordre conseillé, avec ses extraits ; suivants : les autres, dans l'ordre ;
 *  - auMontage : les épisodes tournés, en attente de montage ;
 *  - semaine : ce qui est prévu jusqu'à J+6 (heure de Paris) et pas encore publié, en retard compris ;
 *  - prets : prêt à publier, sans date ; publies : les derniers publiés (20) ;
 *  - reponses : les réponses aux communautés prêtes, des 14 derniers jours (une question plus vieille ne vaut plus la peine). Elles ne
 *    passent ni dans « semaine » ni dans « prets ».
 */
export function organiser(contenus, maintenant = new Date()) {
  const auj = jourParis(maintenant), fin = plus(auj, 6);
  const episodes = contenus.filter((c) => c.type === "episode").sort(parOrdre);
  const aTournerTous = episodes.filter((c) => c.statut === "a_tourner");
  const extraitsDe = (cle) => contenus.filter((c) => c.type === "extrait" && c.episode === cle).sort(parOrdre);
  const enCours = (c) => c.statut !== "publie" && c.statut !== "abandonne";
  const reponse = (c) => c.type === "reponse", debut = plus(auj, -13);
  const semaine = contenus.filter((c) => !reponse(c) && enCours(c) && c.prevu_le && c.prevu_le <= fin)
    .sort((a, b) => a.prevu_le.localeCompare(b.prevu_le) || (a.heure ?? "").localeCompare(b.heure ?? "") || parOrdre(a, b))
    .map((c) => ({ ...c, enRetard: c.prevu_le < auj }));
  return {
    aTourner: aTournerTous[0] ? { episode: aTournerTous[0], extraits: extraitsDe(aTournerTous[0].cle) } : null,
    suivants: aTournerTous.slice(1),
    auMontage: episodes.filter((c) => c.statut === "a_monter").map((episode) => ({ episode, extraits: extraitsDe(episode.cle) })),
    semaine,
    prets: contenus.filter((c) => !reponse(c) && c.statut === "pret" && !c.prevu_le).sort(parOrdre),
    reponses: contenus.filter((c) => reponse(c) && c.statut === "pret" && (!c.prevu_le || c.prevu_le >= debut))
      .sort((a, b) => (b.prevu_le ?? "").localeCompare(a.prevu_le ?? "") || parOrdre(a, b)),
    publies: contenus.filter((c) => c.statut === "publie").sort((a, b) => (b.publie_le ?? "").localeCompare(a.publie_le ?? "")).slice(0, 20),
  };
}
