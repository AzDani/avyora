/**
 * L'Agent Sentinelle (03/12/2026, demande de Dani : « vérifier que personne tente d'attaquer / voler des données »).
 *
 * Calcul PUR : il lit les événements de sécurité que le site écrit déjà dans activity_log (lib/audit.ts, type « secu:* »)
 * et dit s'il se passe quelque chose d'anormal. Rien ici ne lit la base ni n'envoie quoi que ce soit (lib/data/securite.ts
 * lit, la salle Sécurité des bureaux affiche, la tournée quotidienne prévient Daniel par e-mail en cas d'alerte).
 *
 * Ce qu'il sait voir : les mots de passe devinés en série, les comptes visés, les tentatives sur l'admin, la copie du barème,
 * les inscriptions en rafale (robots), une connexion à un compte admin depuis une adresse jamais vue, un « ce n'est pas moi ».
 * Ce qu'il ne voit PAS (dit dans la salle) : les appels faits directement au service de connexion de Supabase sans passer
 * par le site, et le trafic bloqué par Vercel avant d'arriver au site.
 */

export type NiveauSentinelle = "calme" | "attention" | "alerte";
export type EtatConstat = "critique" | "attention" | "bon";

/** Un événement lu dans activity_log : `type` sans le préfixe « secu: ». */
export type EvenementSecu = { le: string; type: string; ip: string | null; email: string | null; userId: string | null; refus?: string | null };

export type Constat = { etat: EtatConstat; titre: string; detail: string };

export type BilanSentinelle = {
  niveau: NiveauSentinelle;
  /** Les constats, les plus graves d'abord ; vide = rien d'anormal. */
  constats: Constat[];
  /** Les comptes des dernières 24 h. */
  chiffres: { evenements: number; connexionsRatees: number; connexionsReussies: number; inscriptions: number; accesRefuses: number; baremes: number };
  /** Le dernier événement vu (pour savoir si le journal tourne encore). */
  dernier: string | null;
};

/** Les seuils, réglés pour un site qui démarre (une quinzaine de comptes) : mieux vaut une alerte de trop qu'une de moins. */
export const SEUILS = {
  /** Connexions ratées depuis une même adresse en 1 heure. */
  rateesIpAttention: 5, rateesIpAlerte: 10,
  /** Connexions ratées sur un même compte en 24 heures, toutes adresses confondues. */
  rateesCompte: 5,
  /** Inscriptions ou liens d'accès demandés depuis une même adresse en 1 heure. */
  inscriptionsIpAttention: 5, inscriptionsIpAlerte: 15,
  /** Chargements du barème par un même compte en 24 heures (un usage normal en fait quelques-uns). */
  baremeCompte: 40,
  /** Accès refusés à l'admin en 24 heures. */
  accesRefusesAlerte: 5,
  /** Fenêtre d'historique pour décider qu'une adresse de connexion admin est « nouvelle ». */
  joursHistoriqueAdmin: 30,
};

const H = 3600e3, J = 24 * H;
const ip = (e: EvenementSecu) => e.ip && e.ip !== "unknown" ? e.ip : null;

/** « 81.250.12.34 » → « 81.250.x.x » : assez pour reconnaître une adresse, sans l'écrire en entier sur l'écran. */
export function masquerIp(v: string): string {
  if (v.includes(":")) return v.split(":").slice(0, 3).join(":") + ":…";
  const p = v.split(".");
  return p.length === 4 ? `${p[0]}.${p[1]}.x.x` : v;
}

/** Le plus grand nombre d'événements tombant dans une même fenêtre glissante de `duree` ms. */
export function pic(dates: number[], duree: number): number {
  const t = [...dates].sort((a, b) => a - b);
  let max = 0;
  for (let i = 0, j = 0; i < t.length; i++) { while (t[i] - t[j] >= duree) j++; max = Math.max(max, i - j + 1); }
  return max;
}

function grouper<T>(liste: T[], cle: (x: T) => string | null): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const x of liste) { const k = cle(x); if (!k) continue; const l = m.get(k); if (l) l.push(x); else m.set(k, [x]); }
  return m;
}

const s = (n: number) => (n > 1 ? "s" : "");

/**
 * Le bilan de la Sentinelle. `evenements` : ceux des `SEUILS.joursHistoriqueAdmin` derniers jours au moins (l'historique
 * sert à reconnaître les adresses habituelles des admins) ; `admins` : leurs adresses e-mail (ADMIN_EMAILS).
 */
export function analyser(evenements: EvenementSecu[], admins: string[], maintenant: Date): BilanSentinelle {
  const now = maintenant.getTime();
  const t = (e: EvenementSecu) => Date.parse(e.le);
  const jour = evenements.filter((e) => now - t(e) < J && t(e) <= now + 60e3);
  const de = (type: string) => jour.filter((e) => e.type === type);
  const constats: Constat[] = [];

  // 1. Des mots de passe devinés en série depuis une même adresse.
  const ratees = de("connexion_echouee");
  for (const [adr, l] of grouper(ratees, ip)) {
    const n = pic(l.map(t), H);
    if (n >= SEUILS.rateesIpAttention) constats.push({
      etat: n >= SEUILS.rateesIpAlerte ? "critique" : "attention",
      titre: `${n} mots de passe ratés en 1 h depuis la même adresse`,
      detail: `Adresse ${masquerIp(adr)} · ${new Set(l.map((e) => e.email).filter(Boolean)).size} compte${s(new Set(l.map((e) => e.email).filter(Boolean)).size)} essayé${s(new Set(l.map((e) => e.email).filter(Boolean)).size)} : quelqu'un essaie de deviner des mots de passe.`,
    });
  }
  // 2. Un compte visé depuis plusieurs adresses.
  for (const [email, l] of grouper(ratees, (e) => e.email?.toLowerCase() ?? null)) {
    if (l.length < SEUILS.rateesCompte) continue;
    const adresses = new Set(l.map(ip).filter(Boolean)).size;
    if (adresses < 2) continue;                                   // une seule adresse : déjà couvert au point 1 (ou un oubli de mot de passe)
    const admin = admins.includes(email);
    constats.push({ etat: admin ? "critique" : "attention", titre: `${admin ? "Ton compte admin" : "Un compte"} visé : ${l.length} mots de passe ratés`, detail: `${admin ? email : email.replace(/^(.).*@/, "$1…@")} · depuis ${adresses} adresses différentes en 24 h.` });
  }
  // 3. L'admin forcé par un compte qui n'y a pas droit.
  const refus = de("acces_refuse");
  if (refus.length) constats.push({
    etat: refus.length >= SEUILS.accesRefusesAlerte ? "critique" : "attention",
    titre: `${refus.length} tentative${s(refus.length)} d'entrer dans l'admin`,
    detail: `Par ${new Set(refus.map((e) => e.userId ?? e.email ?? ip(e)).filter(Boolean)).size} compte${s(new Set(refus.map((e) => e.userId ?? e.email ?? ip(e)).filter(Boolean)).size)} connecté${s(refus.length)} sans être admin. Ils ont été bloqués.`,
  });
  // 4. Le barème copié en série.
  const baremes = de("bareme_charge");
  for (const [qui, l] of grouper(baremes, (e) => e.userId ?? e.email)) {
    const bloques = l.filter((e) => e.refus === "limite").length;
    if (l.length < SEUILS.baremeCompte && !bloques) continue;
    const email = l.find((e) => e.email)?.email;
    constats.push({ etat: bloques ? "critique" : "attention", titre: bloques ? "Un compte a heurté la limite du barème" : `Barème chargé ${l.length} fois par le même compte`, detail: `${email ? email.replace(/^(.).*@/, "$1…@") : `compte ${qui.slice(0, 8)}`} · ${l.length} chargement${s(l.length)} en 24 h${bloques ? `, ${bloques} refusé${s(bloques)}` : ""} : quelqu'un copie peut-être tes prix.` });
  }
  // 5. Des inscriptions en rafale (robots).
  const inscr = jour.filter((e) => e.type === "inscription" || e.type === "inscription_echouee" || e.type === "lien_acces_demande");
  for (const [adr, l] of grouper(inscr, ip)) {
    const n = pic(l.map(t), H);
    if (n >= SEUILS.inscriptionsIpAttention) constats.push({ etat: n >= SEUILS.inscriptionsIpAlerte ? "critique" : "attention", titre: `${n} inscriptions en 1 h depuis la même adresse`, detail: `Adresse ${masquerIp(adr)} : sans doute un robot qui crée des comptes.` });
  }
  // 6. Une connexion à un compte admin depuis une adresse jamais vue sur 30 jours.
  const histo = evenements.filter((e) => now - t(e) < SEUILS.joursHistoriqueAdmin * J);
  for (const e of de("connexion_reussie")) {
    const email = e.email?.toLowerCase();
    const adr = ip(e);
    if (!email || !adr || !admins.includes(email)) continue;
    const vue = histo.some((x) => x !== e && x.type === "connexion_reussie" && x.email?.toLowerCase() === email && ip(x) === adr && t(x) < t(e));
    const premiere = !histo.some((x) => x !== e && x.type === "connexion_reussie" && x.email?.toLowerCase() === email && t(x) < t(e));
    if (!vue && !premiere) constats.push({ etat: "attention", titre: "Connexion à ton compte admin depuis une nouvelle adresse", detail: `Adresse ${masquerIp(adr)}, ${new Date(t(e)).toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}. Si ce n'était pas toi, change ton mot de passe tout de suite.` });
  }
  // 7. Quelqu'un a cliqué « Ce n'est pas moi » sur un lien de connexion.
  const nonMoi = de("arrivee_refusee");
  if (nonMoi.length) constats.push({ etat: "attention", titre: `${nonMoi.length} « Ce n'est pas moi » sur un lien de connexion`, detail: "Un lien d'accès a été ouvert ailleurs que là où il avait été demandé : la personne a refusé, rien n'est entré dans son compte." });
  // 8. Un mot de passe admin changé.
  for (const e of de("mot_de_passe_change")) if (e.email && admins.includes(e.email.toLowerCase())) constats.push({ etat: "attention", titre: "Le mot de passe de ton compte admin a changé", detail: "Si ce n'était pas toi, demande tout de suite un nouveau lien de connexion." });

  const ordre: Record<EtatConstat, number> = { critique: 0, attention: 1, bon: 2 };
  constats.sort((a, b) => ordre[a.etat] - ordre[b.etat]);
  const niveau: NiveauSentinelle = constats.some((c) => c.etat === "critique") ? "alerte" : constats.length ? "attention" : "calme";
  const dernier = evenements.reduce<string | null>((m, e) => (!m || e.le > m ? e.le : m), null);
  return {
    niveau, constats, dernier,
    chiffres: { evenements: jour.length, connexionsRatees: ratees.length, connexionsReussies: de("connexion_reussie").length, inscriptions: de("inscription").length, accesRefuses: refus.length, baremes: baremes.length },
  };
}

/** La ligne d'un événement brut d'activity_log → EvenementSecu (null si ce n'est pas un événement de sécurité). */
export function lireLigne(r: { created_at: string; type: string; user_id: string | null; payload: unknown }): EvenementSecu | null {
  if (!r.type?.startsWith("secu:")) return null;
  const p = (r.payload && typeof r.payload === "object" ? r.payload : {}) as Record<string, unknown>;
  const txt = (v: unknown) => (typeof v === "string" && v ? v : null);
  return { le: r.created_at, type: r.type.slice(5), ip: txt(p.ip), email: txt(p.email), userId: r.user_id, refus: txt(p.refus) };
}
