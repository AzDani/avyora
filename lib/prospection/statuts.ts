/**
 * L'Agent Prospection (28/11/2026) : les règles PURES, partagées par le site (page /admin/marketing, salle Marketing des
 * bureaux 3D, action qui change un statut). Rien ici ne lit la base. Les e-mails partent du Mac de Daniel
 * (scripts/prospection.mjs), jamais du site.
 *
 * scripts/prospection.mjs recopie les petites règles (statuts, cibles, canaux, transitions, e-mail, @compte, délai de relance)
 * car Node ne peut pas importer ce fichier TypeScript : tests/prospection.test.ts vérifie que les deux copies restent identiques.
 *
 * Deux canaux (migration 0021) : « email » (les e-mails partent du Mac) et « instagram » (l'agent prépare le message, Daniel
 * l'envoie lui-même à la main puis coche « envoyé » dans /admin/marketing). Un STOP vaut pour tous les canaux.
 */

export const STATUTS = ["a_envoyer", "envoye", "relance", "repondu", "interesse", "rdv", "inscrit", "refus", "stop", "erreur"] as const;
export type Statut = (typeof STATUTS)[number];
export const CIBLES = ["artisan", "agence", "architecte", "societe", "createur", "courtier", "chasseur"] as const;
export type Cible = (typeof CIBLES)[number];
export const CANAUX = ["email", "instagram"] as const;
export type Canal = (typeof CANAUX)[number];

/** Les mots affichés dans l'admin. */
export const NOMS_STATUTS: Record<Statut, string> = {
  a_envoyer: "À envoyer", envoye: "Envoyé", relance: "Relancé", repondu: "A répondu", interesse: "Intéressé",
  rdv: "Rendez-vous", inscrit: "Inscrit", refus: "Pas intéressé", stop: "STOP", erreur: "Erreur d'envoi",
};
export const NOMS_CIBLES: Record<Cible, string> = { artisan: "Artisan", agence: "Agence", architecte: "Architecte", societe: "Société", createur: "Créateur", courtier: "Courtier", chasseur: "Chasseur immo" };
export const NOMS_CANAUX: Record<Canal, string> = { email: "E-mail", instagram: "Instagram" };

/** Les statuts qui veulent dire « la personne a répondu » : ils posent reponse_le. */
export const STATUTS_REPONSE: readonly Statut[] = ["repondu", "interesse", "rdv", "inscrit", "refus", "stop"];
/** Ceux qui attendent Daniel : quelqu'un a répondu, il faut le rappeler. */
export const STATUTS_A_TRAITER: readonly Statut[] = ["repondu", "interesse"];
/** Après un STOP, plus jamais d'e-mail : ces statuts (qui mènent à un envoi) sont interdits. */
export const INTERDITS_APRES_STOP: readonly Statut[] = ["a_envoyer", "envoye", "relance"];
/** Délai avant l'UNIQUE relance : 7 jours, week-end compris (heure de Paris). Sans réponse après elle, plus rien. */
export const RELANCE_JOURS = 7;

export const estStatut = (v: unknown): v is Statut => typeof v === "string" && (STATUTS as readonly string[]).includes(v);
export const estCible = (v: unknown): v is Cible => typeof v === "string" && (CIBLES as readonly string[]).includes(v);
export const estCanal = (v: unknown): v is Canal => typeof v === "string" && (CANAUX as readonly string[]).includes(v);

/** « @Reno.Chez_Moi », « reno.chez_moi », « https://www.instagram.com/reno.chez_moi/ » → « @reno.chez_moi » ; null sinon. */
export function normaliserInstagram(brut: unknown): string | null {
  if (typeof brut !== "string") return null;
  let c = brut.trim().toLowerCase();
  const m = c.match(/^(?:https?:\/\/)?(?:www\.)?instagram\.com\/([^/?#]+)\/?(?:[?#].*)?$/);
  if (m) c = m[1];
  if (c.startsWith("@")) c = c.slice(1);
  return /^[a-z0-9._]{1,30}$/.test(c) ? "@" + c : null;
}

/** La cible « createur » (particuliers qui racontent leur rénovation) ne se prospecte que sur Instagram, jamais par e-mail. */
export function cibleAutorisee(cible: unknown, canal: unknown): { ok: true } | { ok: false; raison: string } {
  if (cible === "createur" && canal !== "instagram") return { ok: false, raison: "La cible « createur » ne se prospecte que sur Instagram, jamais par e-mail." };
  return { ok: true };
}

/** « Jean.Dupont@Exemple.FR  » → « jean.dupont@exemple.fr » ; null si ce n'est pas une adresse e-mail. */
export function normaliserEmail(brut: unknown): string | null {
  if (typeof brut !== "string") return null;
  const e = brut.trim().toLowerCase();
  if (e.length > 254 || !/^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/.test(e)) return null;
  return e;
}

/** Peut-on passer de `de` à `vers` ? Un statut inconnu est refusé ; après un STOP, plus rien qui mène à un envoi. */
export function transition(de: unknown, vers: unknown): { ok: true } | { ok: false; raison: string } {
  if (!estStatut(vers)) return { ok: false, raison: `Statut inconnu : ${String(vers)}` };
  if (!estStatut(de)) return { ok: false, raison: `Statut actuel inconnu : ${String(de)}` };
  if (de === "stop" && INTERDITS_APRES_STOP.includes(vers)) return { ok: false, raison: "Cette personne a répondu STOP : on ne lui écrit plus jamais." };
  return { ok: true };
}

/** Les dates à poser en passant à `statut`, seulement si elles sont encore vides. Repasser en `a_envoyer` (renvoi d'un e-mail
 * refusé, par exemple) efface les dates d'envoi : l'e-mail repartira comme un premier envoi, compté le jour où il part. */
export function datesAPoser(statut: Statut, existant: { envoye_le?: string | null; relance_le?: string | null; reponse_le?: string | null }, maintenant: Date): Record<string, string | null> {
  const iso = maintenant.toISOString(), d: Record<string, string | null> = {};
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
/** Le jour (heure de Paris) d'un instant, en millisecondes UTC à minuit de ce jour. */
function jourParis(t: Date): number {
  const [y, m, d] = fmtJour.format(t).split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

/** Combien de jours (heure de Paris) après le jour de `debut`, jusqu'au jour de `fin` compris : tous les jours comptent,
 *  week-end compris (décision de Dani du 28/11/2026 : des pros lisent leurs e-mails le dimanche). */
export function joursEcoules(debut: Date, fin: Date): number {
  return Math.max(0, Math.round((jourParis(fin) - jourParis(debut)) / 864e5));
}

/** Un prospect tel que l'admin le lit. */
export type Prospect = {
  id: string; email: string | null; canal: Canal; instagram: string | null; entreprise: string; contact: string | null; cible: Cible; metier: string | null; commune: string | null; ville: string | null;
  lot: string | null; envoyeLe: string | null; relanceLe: string | null; reponseLe: string | null; statut: Statut; note: string | null; majLe: string;
};

/** Faut-il le relancer ? Envoyé, jamais relancé, et le premier e-mail date d'au moins 7 jours. Une seule relance :
 *  relancé et toujours sans réponse, on n'écrit plus (« faut pas harceler », Dani, 28/11/2026). */
export const estARelancer = (p: Pick<Prospect, "statut" | "envoyeLe" | "relanceLe">, maintenant: Date) =>
  p.statut === "envoye" && !p.relanceLe && !!p.envoyeLe && joursEcoules(new Date(p.envoyeLe), maintenant) >= RELANCE_JOURS;

/** Ce qui attend le go de Daniel (28/11/2026, la bulle au-dessus de l'Agent Prospection dans les bureaux 3D). La base fait foi,
 *  pas une date : un e-mail attend tant que le prospect est « à envoyer », par e-mail (canal email, ou absent avant la
 *  migration 0021) et avec une adresse ; un message Instagram, tant qu'il est « à envoyer » sur Instagram. Dès que le Mac a
 *  envoyé (statut « envoyé ») ou que Daniel a cliqué « Marquer envoyé », il ne compte plus. */
export type AttenteEnvoi = { emails: number; instagram: number };
export function attenteEnvoi(prospects: readonly { statut: string; canal?: string | null; email: string | null }[]): AttenteEnvoi {
  let emails = 0, instagram = 0;
  for (const p of prospects) {
    if (p.statut !== "a_envoyer") continue;
    if (p.canal === "instagram") instagram++;
    else if ((p.canal == null || p.canal === "email") && !!p.email) emails++;
  }
  return { emails, instagram };
}

/** La limite des PREMIERS e-mails par jour (heure de Paris) : 20 jusqu'au 5 décembre 2026 inclus, puis 30 à partir du 6 décembre
 *  (CONSIGNES.md de l'agent, « Volume »). Les relances viennent EN PLUS (10 au plus par jour) : elles ne comptent pas ici. */
export const LIMITE_ENVOIS_DEBUT = 20;
export const LIMITE_ENVOIS_ENSUITE = 30;
export const BASCULE_LIMITE_ENVOIS = "2026-12-06";
/** Le jour de Paris d'un instant, « AAAA-MM-JJ ». */
export const jourParisIso = (t: Date) => fmtJour.format(t);
/** La limite du jour `jour` (« AAAA-MM-JJ », heure de Paris). */
export const limiteEnvoisDuJour = (jour: string) => (jour >= BASCULE_LIMITE_ENVOIS ? LIMITE_ENVOIS_ENSUITE : LIMITE_ENVOIS_DEBUT);
/** Les PREMIERS e-mails partis aujourd'hui (heure de Paris, envoye_le du jour) : ce qui compte dans la limite du jour. Les relances
 *  (relance_le) n'y comptent pas : elles viennent en plus (CONSIGNES.md, « Volume », aligné le 28/11/2026). */
export function partisAujourdhui(prospects: readonly { envoyeLe: string | null }[], maintenant: Date): number {
  const auj = jourParisIso(maintenant), du = (iso: string | null) => !!iso && !isNaN(Date.parse(iso)) && jourParisIso(new Date(iso)) === auj;
  let n = 0;
  for (const p of prospects) if (du(p.envoyeLe)) n++;
  return n;
}

export type ResumeProspection = {
  total: number;
  parStatut: Record<Statut, number>;
  parCible: Record<Cible, number>;
  parCanal: Record<Canal, number>;
  /** Premiers messages envoyés, par canal. */
  envoyesParCanal: Record<Canal, number>;
  /** Prêts à partir (statut « à envoyer ») : par e-mail, ils attendent ton go ; sur Instagram, que tu les envoies à la main. */
  aEnvoyerParCanal: Record<Canal, number>;
  /** Les personnes qui ont répondu (STOP compris), par canal. */
  reponsesParCanal: Record<Canal, number>;
  /** E-mails envoyés en tout (un premier envoi par prospect), sans ceux refusés par le serveur du destinataire (statut erreur). */
  envoyes: number;
  /** Premiers e-mails envoyés ces 7 derniers jours. */
  envoyes7: number;
  /** Les personnes qui ont répondu (tous statuts de réponse, STOP compris). */
  reponses: number;
  aTraiter: number;
  aRelancer: number;
  dernierLot: { lot: string; nb: number } | null;
  /** Les prospects, les derniers envoyés d'abord (la page admin et les noms de l'agent). */
  prospects: Prospect[];
};

const zero = <K extends string>(cles: readonly K[]) => Object.fromEntries(cles.map((k) => [k, 0])) as Record<K, number>;

/** Le résumé de la prospection, à partir de la liste des prospects. */
export function resumerProspection(prospects: Prospect[], maintenant: Date): ResumeProspection {
  const parStatut = zero(STATUTS), parCible = zero(CIBLES), parCanal = zero(CANAUX), envoyesParCanal = zero(CANAUX), aEnvoyerParCanal = zero(CANAUX), reponsesParCanal = zero(CANAUX), lots = new Map<string, number>();
  let envoyes = 0, envoyes7 = 0, aRelancer = 0;
  for (const p of prospects) {
    parStatut[p.statut]++; parCible[p.cible]++; parCanal[p.canal]++;
    if (p.statut === "a_envoyer") aEnvoyerParCanal[p.canal]++;
    if (STATUTS_REPONSE.includes(p.statut)) reponsesParCanal[p.canal]++;
    if (p.envoyeLe && p.statut !== "erreur") { envoyes++; envoyesParCanal[p.canal]++; if (maintenant.getTime() - new Date(p.envoyeLe).getTime() <= 7 * 864e5) envoyes7++; }
    if (estARelancer(p, maintenant)) aRelancer++;
    if (p.lot) lots.set(p.lot, (lots.get(p.lot) ?? 0) + 1);
  }
  // Le dernier lot : les lots sont datés (« 2026-11-28 »), le plus grand est le plus récent.
  const lot = [...lots.keys()].sort().at(-1);
  return {
    total: prospects.length, parStatut, parCible, parCanal, envoyesParCanal, aEnvoyerParCanal, reponsesParCanal, envoyes, envoyes7,
    reponses: STATUTS_REPONSE.reduce((t, k) => t + parStatut[k], 0),
    aTraiter: STATUTS_A_TRAITER.reduce((t, k) => t + parStatut[k], 0),
    aRelancer,
    dernierLot: lot ? { lot, nb: lots.get(lot) ?? 0 } : null,
    prospects,
  };
}

/** « 2026-11-28 » → « 28 novembre » ; un autre nom de lot reste tel quel. */
export function nomLot(lot: string): string {
  const m = lot.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12)).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" }) : lot;
}
