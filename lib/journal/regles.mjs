/**
 * Le journal des agents de la salle Marketing (28/11/2026) : les règles PURES, en JavaScript pour être lues À LA FOIS par le
 * site (bureaux 3D, lib/data/journal.ts) et par le script du Mac (scripts/journal-agent.mjs). Une seule copie : rien à garder
 * synchronisé. Rien ici ne lit la base.
 *
 * Une entrée = une tournée d'un agent : un résumé, ce qu'il a fait (faits), ses chiffres, ce qui attend Daniel (attend) et sa
 * prochaine tournée. Table admin_agents_journal (migration 0021).
 */

export const AGENTS_JOURNAL = ["prospection", "seo", "reseaux"];
export const ETATS_LIGNE = ["critique", "attention", "bon", "vide"];
export const LIMITES = { resume: 300, texte: 160, lignes: 12, chiffres: 8, libelle: 40, valeur: 40, prochaine: 80 };
const CLES = ["agent", "jour", "resume", "faits", "chiffres", "attend", "prochaine"];

const fmtJour = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" });
/** Le jour de Paris d'un instant : « 2026-11-28 ». */
export const jourParis = (t = new Date()) => fmtJour.format(t);

const propre = (v) => String(v).trim().replace(/\s+/g, " ");
const estObjet = (v) => !!v && typeof v === "object" && !Array.isArray(v);

/** Une liste de lignes [texte, état] : les erreurs trouvées sont ajoutées à `erreurs`. */
function lignes(v, nom, erreurs) {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) { erreurs.push(`${nom} doit être un tableau de lignes [texte, état]`); return []; }
  if (v.length > LIMITES.lignes) erreurs.push(`${nom} : ${LIMITES.lignes} lignes au plus (${v.length} reçues)`);
  const res = [];
  v.slice(0, LIMITES.lignes).forEach((l, i) => {
    if (!Array.isArray(l) || l.length !== 2) { erreurs.push(`${nom}[${i}] doit être [texte, état]`); return; }
    const [texte, etat] = l;
    if (typeof texte !== "string" || !propre(texte)) { erreurs.push(`${nom}[${i}] : texte vide`); return; }
    if (propre(texte).length > LIMITES.texte) { erreurs.push(`${nom}[${i}] : texte trop long (${LIMITES.texte} caractères)`); return; }
    if (!ETATS_LIGNE.includes(etat)) { erreurs.push(`${nom}[${i}] : état inconnu « ${String(etat)} » (${ETATS_LIGNE.join(", ")})`); return; }
    res.push([propre(texte), etat]);
  });
  return res;
}

/**
 * Valide STRICTEMENT une tournée à écrire. Rend { entree } prête pour la base, ou { erreurs } (toutes les erreurs d'un coup).
 * `jour` absent = aujourd'hui à Paris. Une clé inconnue est refusée (une faute de frappe ne passe pas en silence).
 */
export function validerEntree(o, maintenant = new Date()) {
  if (!estObjet(o)) return { erreurs: ["le fichier doit contenir un objet JSON"] };
  const erreurs = [];
  for (const k of Object.keys(o)) if (!CLES.includes(k)) erreurs.push(`clé inconnue : ${k} (${CLES.join(", ")})`);
  if (!AGENTS_JOURNAL.includes(o.agent)) erreurs.push(`agent inconnu : ${String(o.agent)} (${AGENTS_JOURNAL.join(", ")})`);
  let jour = jourParis(maintenant);
  if (o.jour !== undefined && o.jour !== null) {
    const m = typeof o.jour === "string" && o.jour.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const d = m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    if (!m || !d || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) erreurs.push("jour illisible (AAAA-MM-JJ)");
    else jour = o.jour;
  }
  const resume = typeof o.resume === "string" ? propre(o.resume) : "";
  if (!resume) erreurs.push("resume vide");
  else if (resume.length > LIMITES.resume) erreurs.push(`resume trop long (${LIMITES.resume} caractères)`);
  const faits = lignes(o.faits, "faits", erreurs), attend = lignes(o.attend, "attend", erreurs);
  const chiffres = {};
  if (o.chiffres !== undefined && o.chiffres !== null) {
    if (!estObjet(o.chiffres)) erreurs.push("chiffres doit être un objet { libellé: valeur }");
    else {
      const paires = Object.entries(o.chiffres);
      if (paires.length > LIMITES.chiffres) erreurs.push(`chiffres : ${LIMITES.chiffres} paires au plus (${paires.length} reçues)`);
      for (const [k, v] of paires.slice(0, LIMITES.chiffres)) {
        const cle = propre(k);
        if (!cle || cle.length > LIMITES.libelle) { erreurs.push(`chiffres : libellé vide ou trop long (${LIMITES.libelle} caractères)`); continue; }
        if (typeof v === "number" && Number.isFinite(v)) chiffres[cle] = v;
        else if (typeof v === "string" && propre(v) && propre(v).length <= LIMITES.valeur) chiffres[cle] = propre(v);
        else erreurs.push(`chiffres « ${cle} » : un nombre ou un texte court (${LIMITES.valeur} caractères)`);
      }
    }
  }
  let prochaine = null;
  if (o.prochaine !== undefined && o.prochaine !== null) {
    if (typeof o.prochaine !== "string") erreurs.push("prochaine doit être un texte (ex. « demain 8 h »)");
    else if (propre(o.prochaine).length > LIMITES.prochaine) erreurs.push(`prochaine trop long (${LIMITES.prochaine} caractères)`);
    else prochaine = propre(o.prochaine) || null;
  }
  if (erreurs.length) return { erreurs };
  return { entree: { agent: o.agent, jour, resume, faits, chiffres, attend, prochaine } };
}

/** Une ligne lue en base → une entrée propre (les lignes abîmées sont ignorées) ; null si elle est inutilisable. */
export function lireEntree(l) {
  if (!estObjet(l) || !AGENTS_JOURNAL.includes(l.agent) || typeof l.resume !== "string" || typeof l.le !== "string") return null;
  const garde = (v) => (Array.isArray(v) ? v : []).filter((x) => Array.isArray(x) && typeof x[0] === "string" && ETATS_LIGNE.includes(x[1])).slice(0, LIMITES.lignes).map((x) => [x[0].slice(0, LIMITES.texte), x[1]]);
  const chiffres = {};
  if (estObjet(l.chiffres)) for (const [k, v] of Object.entries(l.chiffres).slice(0, LIMITES.chiffres)) if ((typeof v === "number" && Number.isFinite(v)) || typeof v === "string") chiffres[k] = v;
  return {
    le: l.le, agent: l.agent, jour: typeof l.jour === "string" ? l.jour : jourParis(new Date(l.le)), resume: l.resume.slice(0, LIMITES.resume),
    faits: garde(l.faits), chiffres, attend: garde(l.attend), prochaine: typeof l.prochaine === "string" && l.prochaine ? l.prochaine.slice(0, LIMITES.prochaine) : null,
  };
}

/**
 * Le bilan de la semaine d'un agent, tiré de ses tournées : le nombre de tournées, puis la SOMME de chaque chiffre numérique
 * (même libellé), dans l'ordre où ils apparaissent. Les chiffres en texte ne s'additionnent pas : ils sont laissés de côté.
 */
export function bilanSemaine(entrees, agent) {
  const siennes = entrees.filter((e) => e.agent === agent), totaux = new Map();
  for (const e of [...siennes].reverse()) for (const [k, v] of Object.entries(e.chiffres || {})) if (typeof v === "number") totaux.set(k, (totaux.get(k) ?? 0) + v);
  const nombre = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(".", ","));
  return [["Tournées", String(siennes.length)], ...[...totaux].slice(0, 5).map(([k, v]) => [k, nombre(v)])];
}
