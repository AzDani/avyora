/**
 * CONSTRUCTION NEUVE — la maison à construire, et ce qu'on en déduit.
 *
 * Un projet de construction ne part pas d'un logement existant qu'on mesure : il part d'une
 * DESCRIPTION (surface, niveaux, forme, garage, plancher bas, murs, toiture, chauffage…). Ce
 * fichier en tire, de façon déterministe :
 *
 * 1. la GÉOMÉTRIE de la maison (`geometrieNeuf`) : emprise, périmètre, surfaces de murs, de
 *    toiture, de façade, longueur de fondations, nombre de menuiseries… ;
 * 2. la QUANTITÉ de chaque poste (`quantitesNeuf`) — c'est l'`autoQty` du neuf ;
 * 3. les postes que la description COCHE ou DÉCOCHE (`decisionsNeuf`) : un plancher bas en dalle
 *    coche la dalle et décoche le vide sanitaire, des murs en ossature bois décochent les linteaux.
 *
 * Les formules et leurs justifications sont dans le dossier de conception du neuf (ratios sourcés
 * ou raisonnés, marqués comme tels). Aucun prix ici : les prix sont au catalogue, lus par le moteur.
 *
 * La maison se décrit avec les MÊMES compteurs de pièces que la rénovation (séjour, cuisine,
 * chambres, suites, salles de bain, WC, couloir, buanderie, menuiseries : revue rénovation / neuf,
 * chantier N8). Les formules qu'elle partage avec la rénovation sont dans `quantites.ts`.
 *
 * Ce fichier n'importe RIEN du moteur à l'exécution (seulement des types) : le moteur l'appelle
 * depuis `autoQty`, et l'inverse créerait un cycle. `quantites.ts` et `bornes-neuf.ts` n'importent rien.
 */
import { POSTE_NEUF, surCatalogue } from "./catalogue-neuf";
import type { Ctx, LigneSel, Selection } from "./core";
import { BORNES_NEUF, dansBorne, type Borne } from "./bornes-neuf";
import { robinetsNeuf, specNeuf, spots, solCarrele, solSec, faienceSdb, plinthes } from "./quantites";

export { BORNES_NEUF, GARAGE_MAX, DISTANCE_RESEAUX_MAX, type Borne } from "./bornes-neuf";

export type Niveaux = "pp" | "etage" | "combles";
export interface MaisonNeuve {
  surface: number;                 // surface habitable (m²)
  niveaux: Niveaux;                // plain-pied, à étage, combles aménagés
  forme: "rect" | "L" | "complexe";
  garage: number;                  // surface intérieure du garage accolé (m²), 0 = sans garage
  chambres: number;                // chambres HORS suites parentales
  sdb: number;                     // salles de bain HORS suites (SDB + suites ≥ 1)
  wc: number;
  /* Les autres compteurs de la rénovation (N8). Une maison décrite avant eux se relit avec leurs
     valeurs par défaut (`maisonComplete`), qui chiffrent exactement comme avant. */
  sejour: number; cuisines: number; couloir: number; buanderie: number;
  suites: number;                  // suites parentales : une chambre ET sa salle de bain
  /** Menuiseries extérieures saisies (fenêtres + portes-fenêtres + baies). Absentes, ou égales au nombre
   *  déduit : déduites de la surface (≈ 18 % de surface vitrée), comme avant N8. */
  menuiseries?: number;
  /** Emprise extérieure de la maison, garage non compris (m²), mesurée sur un plan. Absente : déduite
   *  de la surface du rez-de-chaussée (murs et cloisons ≈ 14 %). */
  emprise?: number;
  /** Sols mesurés sur un plan (m² par revêtement, pièces habitables), dès qu'un sol y est choisi. Absents :
   *  60 % carrelés, 40 % de sol sec (`solCarrele`, `solSec`). Voir `SolsPlan`. */
  sols?: SolsPlan;
  /** Faïence mesurée sur un plan (m²) : les hauteurs choisies pièce par pièce, plus 12 m² par salle de bain
   *  restée sans choix. Absente : 12 m² par salle de bain (`faienceSdb`). */
  faience?: number;
  plancherBas: "terre-plein" | "vide-sanitaire" | "sous-sol";
  murs: "parpaing" | "brique" | "monomur" | "cellulaire" | "ossature";
  toiture: "2pans" | "4pans" | "plat";
  penteFaible: boolean;            // toit peu pentu (≈ 30 %, tuiles canal du Sud) au lieu de ≈ 70 %
  couverture: "terre-cuite" | "beton" | "ardoise" | "ardoise-fibro" | "bac-acier" | "zinc";
  gouttiere: "zinc" | "pvc" | "alu";
  facade: "enduit" | "bardage-bois" | "bardage-composite";
  chauffage: "pac-eau" | "pac-air" | "poele";
  vmc: "simple" | "double";
  escalier: "bois" | "beton";
  assainissement: "collectif" | "fosse" | "micro";
  eauxPluviales: "infiltration" | "reseau";
  terrain: "plat" | "pente";
  argile: "non" | "moyen" | "fort";   // aléa retrait-gonflement des argiles (Géorisques)
  sismique: 1 | 2 | 3 | 4 | 5;        // zone sismique de la commune (Géorisques)
  viabilise: boolean;              // les réseaux arrivent devant le terrain
  distanceReseaux: number;         // de la rue (réseaux) à la maison, en mètres
  lotissement: boolean;            // terrain de lotissement : plan topo et bornage fournis par le lotisseur
  borne: boolean;                  // terrain déjà borné (sinon : bornage par un géomètre-expert)
  evacTerreVegetale: boolean;      // évacuer la terre végétale décapée (sinon gardée en tas sur le terrain)
  cuisine: boolean;                // cuisine équipée comprise (aussi ouverte sur le séjour : `cuisines` peut valoir 0)
  pilotage: "moi" | "moe";         // je coordonne les artisans / je confie une mission complète
  codePostal?: string;
}

/** Chambres par défaut selon la surface (revue du 12/11/2026, n° 67) : une seule sous 45 m² (un T2), puis
 *  une pour 30 m² jusqu'à 150 m² (comme avant), puis une de plus par 100 m² au-delà de 150 m² (6 à 250 m²,
 *  7 à 350 m²) au lieu d'un plafond à 5. */
export function chambresParDefaut(s: number): number {
  if (s < 45) return 1;
  if (s <= 150) return Math.min(5, Math.max(2, Math.round(s / 30)));
  return 5 + Math.floor((s - 150) / 100);
}
/** Salles de bain (et WC) par défaut : une jusqu'à 110 m², deux jusqu'à 220 m², trois au-delà. */
export const sanitairesParDefaut = (s: number): number => (s <= 110 ? 1 : s <= 220 ? 2 : 3);

/** Description par défaut : la maison la plus courante (plain-pied, parpaing, dalle, tuiles, PAC).
 *  Chambres, salles de bain et WC suivent la surface ; un séjour, une cuisine, un couloir, ni suite ni
 *  buanderie : 3 + chambres pièces, comme `defaultCtx()` en rénovation. */
export function maisonParDefaut(surface = 100): MaisonNeuve {
  const s = Math.max(BORNES_NEUF.surface.min, surface || 100);
  return {
    surface: s, niveaux: s > 110 ? "etage" : "pp", forme: "rect", garage: 0,
    chambres: chambresParDefaut(s), sdb: sanitairesParDefaut(s), wc: sanitairesParDefaut(s),
    sejour: 1, cuisines: 1, couloir: 1, buanderie: 0, suites: 0,
    plancherBas: "terre-plein", murs: "parpaing", toiture: "2pans", penteFaible: false, couverture: "terre-cuite", gouttiere: "zinc",
    facade: "enduit", chauffage: "pac-eau", vmc: "simple", escalier: "bois", assainissement: "collectif", eauxPluviales: "infiltration",
    terrain: "plat", argile: "non", sismique: 1, viabilise: true, distanceReseaux: 15, lotissement: false, borne: true,
    evacTerreVegetale: false, cuisine: true, pilotage: "moi",
  };
}

/** Les compteurs de pièces, dans l'ordre de la rénovation (`Estimateur.tsx`). */
const COMPTEURS = ["sejour", "cuisines", "chambres", "suites", "sdb", "wc", "couloir", "buanderie"] as const;

/** Surface habitable du rez-de-chaussée (combles aménagés : ≈ 1/1,7 de la surface au rez-de-chaussée). */
const shRdcDe = (surface: number, niv: Niveaux): number => (niv === "pp" ? surface : niv === "etage" ? surface / 2 : surface / 1.7);
/** Emprise extérieure que la surface donne : le rez-de-chaussée + murs et cloisons (≈ 14 %). */
const empriseDeduite = (h: Pick<MaisonNeuve, "surface" | "niveaux">): number => shRdcDe(Math.max(1, h.surface), h.niveaux) / 0.86;

/** Réponses à choix : une valeur hors liste (brouillon trafiqué, ancienne version) garde le défaut. */
const CHOIX: Partial<Record<keyof MaisonNeuve, readonly unknown[]>> = {
  niveaux: ["pp", "etage", "combles"], forme: ["rect", "L", "complexe"],
  plancherBas: ["terre-plein", "vide-sanitaire", "sous-sol"], murs: ["parpaing", "brique", "monomur", "cellulaire", "ossature"],
  toiture: ["2pans", "4pans", "plat"], couverture: ["terre-cuite", "beton", "ardoise", "ardoise-fibro", "bac-acier", "zinc"],
  gouttiere: ["zinc", "pvc", "alu"], facade: ["enduit", "bardage-bois", "bardage-composite"], chauffage: ["pac-eau", "pac-air", "poele"],
  vmc: ["simple", "double"], escalier: ["bois", "beton"], assainissement: ["collectif", "fosse", "micro"],
  eauxPluviales: ["infiltration", "reseau"], terrain: ["plat", "pente"], argile: ["non", "moyen", "fort"], pilotage: ["moi", "moe"],
};

/**
 * Les sols d'un plan, en m² : ce que chaque pièce habitable a choisi (« le plan décide, tu valides »).
 * Une pièce restée sans choix va au carrelage si c'est une pièce d'eau, une cuisine, une entrée, une
 * buanderie ou un cellier (`carrelage`), sinon à `libre` : le sol sec que l'estimation choisit.
 * Les m² sont ceux du plan ; le chiffrage les ramène à la surface habitable chiffrée (`solsChiffres`) :
 * une autre surface garde la répartition du plan.
 */
export interface SolsPlan { carrelage: number; betonCire: number; stratifie: number; parquet: number; souple: number; moquette: number; libre: number }
export const CLES_SOLS_PLAN = ["carrelage", "betonCire", "stratifie", "parquet", "souple", "moquette", "libre"] as const satisfies readonly (keyof SolsPlan)[];
/** Les trois sols des pièces sèches qui s'excluent (un seul à la fois, sauf si le plan en pose plusieurs). */
export const SOLS_SECS_NEUF = { stratifie: "rev-sol-stratifie-imitation-bois", parquet: "rev-parquet-bois", souple: "rev-sol-souple-pvc-lino" } as const;
const CLES_SOLS_SECS = Object.keys(SOLS_SECS_NEUF) as (keyof typeof SOLS_SECS_NEUF)[];
const IDS_SOLS_SECS: string[] = Object.values(SOLS_SECS_NEUF);
/** Faïence mesurée : au plus 400 m² (une maison de 400 m² aux salles de bain carrelées du sol au plafond). */
const FAIENCE_MAX = 400;

/** Des sols lisibles : sept nombres finis, positifs ou nuls (absent = 0), dont la somme n'est pas nulle. */
function solsValides(v: unknown): SolsPlan | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const src = v as Record<string, unknown>;
  const s = {} as SolsPlan;
  let somme = 0;
  for (const k of CLES_SOLS_PLAN) {
    const x = src[k];
    if (x != null && (typeof x !== "number" || !Number.isFinite(x) || x < 0)) return null;
    s[k] = Math.min(2000, Math.round(((x as number | undefined) ?? 0) * 100) / 100);
    somme += s[k];
  }
  return somme > 0 ? s : null;
}

/** Les sols secs que le plan a choisis (identifiants des postes), dans l'ordre stratifié, parquet, sol souple. */
export function solsSecsDuPlan(h: Pick<MaisonNeuve, "sols"> | null | undefined): string[] {
  const s = h?.sols;
  return s ? CLES_SOLS_SECS.filter((k) => s[k] > 0).map((k) => SOLS_SECS_NEUF[k]) : [];
}

/** La finition ne choisit plus le sol des pièces sèches : le plan l'a choisi, ou n'en laisse aucun à choisir. */
export function solsSecsFiges(h: Pick<MaisonNeuve, "sols"> | null | undefined): boolean {
  return !!h?.sols && (solsSecsDuPlan(h).length > 0 || !(h.sols.libre > 0));
}

/**
 * Les m² de chaque poste de sol quand un plan a choisi les sols, ramenés à la surface habitable chiffrée.
 * - carrelage, béton ciré, moquette : leurs m² ; une option que le plan n'a pas posée garde la surface où
 *   elle se poserait (le béton ciré à la place du carrelage, la moquette à la place du sol sec), comme
 *   sans plan ;
 * - sols secs : au plus un choisi → les trois alternatives portent toute la surface sèche (en changer
 *   dans l'estimation garde la surface) ; deux ou trois choisis → chacun ses m², le plus grand prend en
 *   plus les pièces restées sans choix.
 */
function solsChiffres(h: MaisonNeuve, SH: number): Record<string, number> | null {
  const s = h.sols;
  if (!s) return null;
  const somme = CLES_SOLS_PLAN.reduce((t, k) => t + s[k], 0);
  if (!(somme > 0)) return null;
  const f = SH / somme;
  const sec = s.stratifie + s.parquet + s.souple + s.libre;
  const choisis = CLES_SOLS_SECS.filter((k) => s[k] > 0);
  const principal = choisis.reduce<keyof typeof SOLS_SECS_NEUF | null>((a, k) => (a == null || s[k] > s[a] ? k : a), null);
  const out: Record<string, number> = {
    "rev-carrelage-au-sol": s.carrelage * f,
    "rev-beton-cire-resine": (s.betonCire > 0 ? s.betonCire : s.carrelage) * f,
    "rev-moquette": (s.moquette > 0 ? s.moquette : sec) * f,
  };
  for (const k of CLES_SOLS_SECS) out[SOLS_SECS_NEUF[k]] = (choisis.length >= 2 ? s[k] + (k === principal ? s.libre : 0) : sec) * f;
  return out;
}

/**
 * Complète une description partielle (anciens projets, saisie en cours) avec les valeurs par défaut.
 * Une réponse vide (undefined, NaN — un champ effacé) ne remplace jamais une valeur par défaut :
 * sinon les quantités qui en dépendent passeraient à NaN et sortiraient du total sans rien dire.
 * Une réponse d'un autre type que le défaut (texte au lieu d'un nombre…), hors des choix possibles,
 * ou une clé inconnue est ignorée ; les nombres sont ramenés dans les bornes de `BORNES_NEUF`, les
 * mêmes que celles des questions et du plan. Pour toute saisie faite par les formulaires, le résultat
 * est le même qu'avant ces contrôles.
 *
 * Une maison enregistrée avant les compteurs de la rénovation (N8) n'a ni `sejour`, ni `cuisines`, ni
 * `couloir`, ni `suites`, ni `buanderie` : elle prend leurs valeurs par défaut et se chiffre au centime
 * comme avant. Son booléen `cuisine` (cuisine équipée) est gardé tel quel.
 */
export function maisonComplete(h: Partial<MaisonNeuve> | undefined | null): MaisonNeuve {
  const surfaceSaisie = h?.surface != null && Number.isFinite(h.surface) ? h.surface : undefined;
  const d = maisonParDefaut(surfaceSaisie);
  const m = { ...d } as MaisonNeuve & Record<string, unknown>;
  const src = h && typeof h === "object" ? h : {};
  for (const [k, v] of Object.entries(src)) {
    if (v === undefined || v === null || (typeof v === "number" && !Number.isFinite(v))) continue;
    if (k === "codePostal") { if (typeof v === "string") m.codePostal = v; continue; }
    // Réponses facultatives, absentes des défauts : un nombre seulement.
    if (k === "menuiseries" || k === "emprise" || k === "faience") { if (typeof v === "number") m[k] = v; continue; }
    // Sols mesurés sur un plan : sept nombres, ou rien.
    if (k === "sols") { const sols = solsValides(v); if (sols) m.sols = sols; continue; }
    if (!Object.hasOwn(d, k) || typeof v !== typeof (d as unknown as Record<string, unknown>)[k]) continue;
    const choix = CHOIX[k as keyof MaisonNeuve];
    if (choix && !choix.includes(v)) continue;
    m[k] = v;
  }
  const entier = (v: number, b: Borne) => dansBorne(Math.round(v), b);
  const B = BORNES_NEUF;
  m.surface = dansBorne(m.surface, B.surface);
  for (const k of COMPTEURS) m[k] = entier(m[k], B[k]);
  if (m.sdb + m.suites < 1) m.sdb = 1;               // au moins une salle de bain, suites comprises
  if (m.menuiseries != null) m.menuiseries = entier(m.menuiseries, B.menuiseries);
  if (m.faience != null) m.faience = dansBorne(Math.round(m.faience * 100) / 100, { min: 0, max: FAIENCE_MAX });
  m.garage = dansBorne(m.garage, B.garage);
  m.distanceReseaux = dansBorne(m.distanceReseaux, B.distanceReseaux);
  m.sismique = entier(m.sismique, { min: 1, max: 5 }) as MaisonNeuve["sismique"];
  if (m.murs === "ossature" && !(src as Partial<MaisonNeuve>).facade) m.facade = "bardage-bois";
  // Des combles aménagés supposent un toit en pente : sous un toit plat, l'étage est un vrai étage.
  if (m.toiture === "plat" && m.niveaux === "combles") m.niveaux = "etage";
  // Une emprise mesurée ne vaut que pour la maison mesurée : hors de 0,7 à 1,5 fois l'emprise que la
  // surface donne (une autre surface, d'autres niveaux), elle est oubliée et l'emprise se déduit.
  if (m.emprise != null) {
    const e = empriseDeduite(m);
    if (!(m.emprise >= 0.7 * e && m.emprise <= 1.5 * e)) delete m.emprise;
  }
  return m;
}

/**
 * Les pièces de la maison, comptées comme en rénovation : une suite parentale est une chambre ET une
 * salle de bain (`sdbEff` du moteur). `pieces` = séjour + cuisines + couloir + chambres (suites
 * comprises) + buanderie : avec les défauts, 3 + chambres, comme avant. Une maison décrite avant ces
 * compteurs (sans eux) prend leurs valeurs par défaut.
 */
export function piecesNeuf(h: Pick<MaisonNeuve, "chambres" | "sdb" | "wc"> & Partial<MaisonNeuve>): { chambres: number; sdb: number; wc: number; buanderie: number; pieces: number } {
  const suites = h.suites ?? 0, buanderie = h.buanderie ?? 0;
  const chambres = h.chambres + suites, sdb = h.sdb + suites;
  return { chambres, sdb, wc: h.wc, buanderie, pieces: (h.sejour ?? 1) + (h.cuisines ?? 1) + (h.couloir ?? 1) + chambres + buanderie };
}

/** Surfaces unitaires des menuiseries (m²), celles des quantités : porte d'entrée, baie vitrée,
 *  porte-fenêtre, fenêtre. */
const OUV = { entree: 2.2, baie: 5.16, pf: 2.58, fenetre: 1.25 } as const;

export interface GeometrieNeuf {
  SH: number; SP: number; shRdc: number; shHaut: number;
  E: number; L: number; l: number; P: number; angles: number;
  G: number; gw: number; gd: number; Lg3: number; Etot: number; Ptot: number;
  toiture: number; pente: number; proj: number; pignons: number; rampantsPignons: number; raccords: number;
  egout: number; hEgout: number; nDesc: number; mlDesc: number;
  nBaie: number; nPF: number; nFen: number; nVR: number; aOuv: number;
  mursExtNet: number; refends: number; Lref: number; mursGarage: number; Lsem: number; nNivMac: number;
  Pint: number; doublage: number; plafonds: number; rampants: number; shSousComblesPerdus: number;
  hydro: number; cloisons: number; faience: number; facadeBrute: number; facadeNette: number;
  piecesEff: number; nPortesInt: number; decapage: number; plancherEtage: number; dalleInt: number; moisChantier: number;
}

/**
 * Durée du chantier (mois), selon les murs, les niveaux ET la surface (revue du 12/11/2026, n° 68) :
 * la base d'une maison courante (ossature bois 7, plain-pied 9, à étage ou combles 10), un mois de moins
 * sous 60 m², un mois de plus par tranche de 80 m² au-delà de 150 m² (400 m² de plain-pied : 13 mois).
 * Elle chiffre aussi la location du WC de chantier.
 */
export function dureeChantier(surface: number, niv: Niveaux, murs: MaisonNeuve["murs"]): number {
  const base = murs === "ossature" ? 7 : niv === "pp" ? 9 : 10;
  return base + (surface > 150 ? Math.ceil((surface - 150) / 80) : 0) - (surface < 60 ? 1 : 0);
}

/** Géométrie de la maison (voir le modèle géométrique du dossier de conception). */
export function geometrieNeuf(h: MaisonNeuve): GeometrieNeuf {
  const SH = Math.max(1, h.surface);
  const niv = h.niveaux;
  const shRdc = shRdcDe(SH, niv);
  const shHaut = niv === "pp" ? 0 : SH - shRdc;
  // emprise extérieure : mesurée sur un plan, sinon le rez-de-chaussée + murs et cloisons (≈ 14 %)
  const E = h.emprise != null && h.emprise > 0 ? h.emprise : shRdc / 0.86;
  const kP = { rect: 1, L: 1.12, complexe: 1.25 }[h.forme];
  const l = Math.sqrt(E / 1.3), L = 1.3 * l;                // rectangle équivalent 1,3 : 1
  const P = kP * 2 * (L + l);
  const angles = { rect: 4, L: 6, complexe: 8 }[h.forme];
  const SP = (SH * 0.875) / 0.86;                           // surface de plancher ≈ 1,017 × surface habitable
  const G = Math.max(0, h.garage || 0);
  const Eg = G * 1.1, gw = 4.4, gd = G ? Eg / gw : 0, Lg3 = G ? 2 * gd + gw : 0; // 3 murs, le 4ᵉ est la maison
  const Etot = E + Eg, Ptot = P + 2 * gd;
  const plat = h.toiture === "plat";
  const pente = plat ? 0 : niv === "combles" ? 45 : h.penteFaible ? 17 : 35;
  const rad = (pente * Math.PI) / 180, tan = Math.tan(rad), cos = Math.cos(rad);
  const d = plat ? 0 : 0.4;                                 // débord de toit
  const proj = Etot + d * Ptot + 4 * d * d;
  const toiture = plat ? Etot : proj / cos;                 // m² de rampants, débords compris
  const pignons = h.toiture === "2pans" ? (2 * (l * l * tan)) / 4 : 0;
  const rampantsPignons = h.toiture === "2pans" ? (4 * (l / 2)) / cos : 0;
  const arete = Math.sqrt(2 * (l / 2) ** 2 + ((l / 2) * tan) ** 2);
  const noues = { rect: 0, L: 2, complexe: 4 }[h.forme];
  const solinGarage = G && niv !== "pp" && !plat ? gw : 0;  // garage d'un niveau en appentis contre une maison à étage
  const raccords = plat ? 0 : (h.toiture === "4pans" ? L - l + 4 * arete : 0) + noues * arete + solinGarage;
  const egout = plat ? 0 : h.toiture === "4pans" ? Ptot + 8 * d : 0.565 * Ptot + 4 * d;
  const hEgout = niv === "pp" ? 3.0 : niv === "etage" ? 5.7 : 4.0;
  const nDesc = plat ? 2 : Math.max(2, Math.ceil(egout / 11));
  const mlDesc = G && niv !== "pp" ? (nDesc - 1) * hEgout + 2.6 : nDesc * hEgout; // la descente du garage fait 2,6 m
  const pc = piecesNeuf(h);
  const ch = pc.chambres, sdb = pc.sdb, wc = pc.wc;          // suites comprises dans les chambres ET les salles de bain
  let nBaie = 1 + (SH >= 130 ? 1 : 0);
  let nPF = niv === "pp" ? Math.max(1, Math.round(ch / 2)) : 1;
  let aOuv = 0.18 * SH;                                      // surface vitrée ≈ 18 % de la surface habitable
  const nFenMin = sdb + wc + 1 + Math.max(0, ch - nPF);      // une fenêtre par pièce sans porte-fenêtre ni baie
  let nFen = Math.max(nFenMin, Math.round((aOuv - OUV.entree - OUV.baie * nBaie - OUV.pf * nPF) / OUV.fenetre));
  const n = h.menuiseries;
  if (n != null && n !== nFen + nPF + nBaie) {
    // Nombre saisi (autre que le nombre déduit, qui garde la formule) : les baies et les portes-fenêtres
    // déduites restent, dans la limite du nombre, les fenêtres font le reste ; la surface vitrée se
    // recalcule sur ces nombres, avec les surfaces unitaires des quantités (murs et façade cohérents).
    nBaie = Math.min(nBaie, n);
    nPF = Math.min(nPF, n - nBaie);
    nFen = n - nBaie - nPF;
    aOuv = OUV.entree + OUV.baie * nBaie + OUV.pf * nPF + OUV.fenetre * nFen;
  }
  const nVR = Math.max(0, nFen + nPF + nBaie - (sdb + wc));
  const hMur = niv === "pp" ? 2.7 : niv === "etage" ? 5.4 : 3.7;
  const acroteres = plat ? 0.6 * P : 0;
  const mursExtNet = P * hMur + pignons + acroteres - aOuv;
  const Lref = niv === "pp" ? 0 : L;                          // refend porteur sous le plancher d'étage
  const refends = Lref * 2.7;
  const mursGarage = G ? Lg3 * 2.6 - 4.8 : 0;
  const Lsem = P + Lref + Lg3;
  const nNivMac = niv === "etage" ? 2 : 1;
  const Pint = P - 8 * 0.33;                                  // périmètre intérieur : 8 épaisseurs de mur en moins
  const doublage = niv === "combles" ? Pint * 3.5 + 0.9 * pignons - aOuv : Pint * 2.5 * (niv === "etage" ? 2 : 1) - aOuv;
  const shCombles = niv === "combles" ? shHaut : 0;
  const plafonds = (SH - shCombles) * 1.03 + shCombles * 0.3;
  const rampants = niv === "combles" && !plat ? toiture * 0.75 : 0;
  const shSousComblesPerdus = plat || niv === "combles" ? 0 : niv === "etage" ? shHaut : SH;
  const hydro = faienceSdb(sdb);
  const cloisons = Math.max(0, 0.8 * SH - hydro);
  // faïence : mesurée sur un plan (hauteurs choisies pièce par pièce), sinon 12 m² par salle de bain
  const faience = h.faience != null ? h.faience : faienceSdb(sdb);
  const facadeBrute = P * hEgout + pignons + (G ? Lg3 * 2.8 : 0);
  const grandesOuv = OUV.baie * nBaie + OUV.pf * nPF + OUV.entree + (G ? 4.8 : 0);
  const facadeNette = facadeBrute - grandesOuv;
  const piecesEff = pc.pieces;                                // séjour + cuisines + couloir + chambres + suites + buanderie
  const nPortesInt = ch + sdb + wc + 1 + pc.buanderie;        // chambres + SDB + WC + 1 (conception) + la buanderie
  const decapage = Etot + 2 * Ptot + 16;                      // la maison + 2 m autour
  const plancherEtage = niv === "pp" ? 0 : niv === "etage" ? shHaut / 0.9 : shRdc / 0.9;
  const dalleInt = E - 0.2 * P;
  const moisChantier = dureeChantier(SH, niv, h.murs);
  return { SH, SP, shRdc, shHaut, E, L, l, P, angles, G, gw, gd, Lg3, Etot, Ptot, toiture, pente, proj, pignons, rampantsPignons, raccords,
    egout, hEgout, nDesc, mlDesc, nBaie, nPF, nFen, nVR, aOuv, mursExtNet, refends, Lref, mursGarage, Lsem, nNivMac, Pint, doublage, plafonds,
    rampants, shSousComblesPerdus, hydro, cloisons, faience, facadeBrute, facadeNette, piecesEff, nPortesInt, decapage, plancherEtage, dalleInt, moisChantier };
}

/**
 * Surface taxable de la taxe d'aménagement : toutes les surfaces closes et couvertes de plus de
 * 1,80 m sous plafond (art. L331-10 du code de l'urbanisme) — la maison, le garage clos, et un
 * sous-sol, même s'il n'est pas une surface de plancher pour le seuil de l'architecte.
 */
export function surfaceTaxable(h: MaisonNeuve, g: GeometrieNeuf): number {
  return g.SP + g.G + (h.plancherBas === "sous-sol" ? 0.875 * g.E : 0);
}

/** Ce que la description décide pour un poste : coché ou non, et ses variantes. */
export interface DecisionNeuf { on: boolean; vsel?: Record<string, string>; tai?: "petit" | "grand" }

const r2 = (x: number) => Math.max(0, Math.round(x * 100) / 100);
const maconnes = (h: MaisonNeuve) => h.murs !== "ossature";
const etageDe = (h: MaisonNeuve) => h.niveaux !== "pp";
const argileMF = (h: MaisonNeuve) => h.argile === "moyen" || h.argile === "fort";
const idMur = (h: MaisonNeuve) =>
  ({ parpaing: "mac-monter-un-mur-en-parpaings", brique: "mac-monter-un-mur-en-brique", monomur: "mac-mur-brique-monomur", cellulaire: "mac-mur-beton-cellulaire-20-cm", ossature: "" })[h.murs];
const COUVERTURES = { "terre-cuite": "cou-couverture-tuiles-terre-cuite", beton: "cou-couverture-tuiles-beton", ardoise: "cou-couverture-ardoise-naturelle",
  "ardoise-fibro": "cou-couverture-ardoise-fibres-ciment", "bac-acier": "cou-couverture-bac-acier", zinc: "cou-couverture-zinc-joint-debout" } as const;
const GOUTTIERES = { zinc: "cou-gouttiere-zinc", pvc: "cou-gouttiere-pvc", alu: "cou-gouttiere-alu-continu" } as const;
const FACADES = { enduit: "fac-enduit-monocouche-machine", "bardage-bois": "fac-bardage", "bardage-composite": "fac-bardage-composite" } as const;

/* Les autres réponses qui désignent UN poste d'un groupe exclusif (N10) : le plancher bas, les murs,
   l'escalier, les eaux usées, le chauffage et qui pilote. Les murs en parpaing aussi, bien que le
   parpaing reste hors du groupe des murs (il porte aussi le garage). Le radier n'a pas de réponse : le
   choisir ne touche que la sélection. */
const AUTRES_REPONSES: Partial<Record<keyof MaisonNeuve, Record<string, string>>> = {
  plancherBas: { "terre-plein": "fon-dalle-terre-plein-isolee", "vide-sanitaire": "fon-vide-sanitaire-complet", "sous-sol": "fon-sous-sol-enterre" },
  murs: { parpaing: "mac-monter-un-mur-en-parpaings", brique: "mac-monter-un-mur-en-brique", monomur: "mac-mur-brique-monomur",
    cellulaire: "mac-mur-beton-cellulaire-20-cm", ossature: "toi-mur-ossature-bois-isole" },
  escalier: { bois: "min-escalier-bois-quart-tournant", beton: "mac-escalier-en-beton" },
  assainissement: { collectif: "rac-raccordement-au-tout-a-l-egout", fosse: "rac-assainissement-fosse-toutes-eaux-5-eh", micro: "rac-assainissement-micro-station-5-eh" },
  chauffage: { "pac-eau": "cha-pompe-a-chaleur-air-eau", "pac-air": "cha-climatisation-gainable-reversible" },
  pilotage: { moe: "etu-maitrise-d-oeuvre-complete" },
};

/** Les réponses du questionnaire qui désignent chacune un poste d'un groupe exclusif. */
export type CleReponsePoste = "couverture" | "gouttiere" | "facade" | "plancherBas" | "murs" | "escalier" | "assainissement" | "chauffage" | "pilotage";

/**
 * Poste du catalogue → la réponse de la maison qui le choisit (couverture, gouttière, façade ; depuis
 * N10 aussi le plancher bas, les murs, l'escalier, les eaux usées, le chauffage, et « qui pilote » pour
 * la maîtrise d'œuvre, l'architecte et le dessinateur). Choisir ce poste dans le détaillé met la réponse
 * à jour : la description dit vrai.
 */
export function reponseDuPoste(id: string): { k: CleReponsePoste; v: string } | null {
  for (const [k, table] of [["couverture", COUVERTURES], ["gouttiere", GOUTTIERES], ["facade", FACADES]] as const) {
    for (const [v, pid] of Object.entries(table)) if (pid === id) return { k, v };
  }
  for (const [k, table] of Object.entries(AUTRES_REPONSES)) {
    for (const [v, pid] of Object.entries(table ?? {})) if (pid === id) return { k: k as CleReponsePoste, v };
  }
  // Les plans et le permis faits sans maître d'œuvre : c'est « Moi » qui pilote.
  if (id === "etu-architecte-mission-permis" || id === "etu-dossier-permis-dessinateur") return { k: "pilotage", v: "moi" };
  // Le béton cellulaire 30 cm est un mur en béton cellulaire comme le 20 cm : la maison sort du parpaing
  // (le parpaing ne garde que le garage), la question « Murs » dit « Béton cellulaire ».
  if (id === "mac-mur-beton-cellulaire-30-cm") return { k: "murs", v: "cellulaire" };
  return null;
}

/** Le mur en parpaing : hors du groupe exclusif des murs, car il porte aussi les murs du garage. */
export const ID_PARPAING = "mac-monter-un-mur-en-parpaings";

/** Le parpaing est-il un des choix des murs (la ligne de choix « Murs extérieurs ») ? Oui, sauf quand il
 *  ne porte que le garage d'une maison aux autres murs : il est alors une ligne à part. */
export const parpaingAuChoixDesMurs = (m: MaisonNeuve): boolean => m.murs === "parpaing" || !(m.garage > 0);

/** Au-delà de cette surface de plancher (m²), l'architecte est obligatoire pour le permis : le dossier
 *  par un dessinateur n'est plus possible (code de l'urbanisme, art. R431-2). */
export const SEUIL_ARCHITECTE_M2 = 150;
const idfCp = (cp?: string) => /^(75|77|78|91|92|93|94|95)/.test((cp || "").replace(/\D/g, ""));

/* Clé de sélection d'un poste du neuf (`key(lot, nom)` du moteur, qu'on n'importe pas à l'exécution). */
const clePoste = (id: string): string => { const p = POSTE_NEUF.get(id); return p ? p.c + "|" + p.n : ""; };

/** Postes dont la quantité suit AUSSI la sélection, comme en rénovation : la robinetterie double avec
 *  un meuble double vasque, l'étanchéité de douche ajoute la zone d'un bac 150×90. La sélection est lue
 *  comme le détaillé rouvert la lit (`selAvantN8`) : une douche à l'italienne cochée avant N8 compte
 *  pour sa quantité, sur la fiche comme au détaillé — un seul total. */
const SELON_SELECTION = new Set(["plo-robinetterie-lavabo", "rev-etancheite-sous-carrelage-spec-douche"]);
function quantitesSelonSelection(h: MaisonNeuve, sel: Selection): Record<string, number> {
  const { sdb } = piecesNeuf(h);
  const s = selAvantN8(sel);
  const ligne = (id: string) => s[clePoste(id)];
  return {
    "plo-robinetterie-lavabo": robinetsNeuf(ligne("plo-meuble-vasque"), sdb),
    "rev-etancheite-sous-carrelage-spec-douche": specNeuf([ligne("plo-bac-de-douche"), ligne("plo-douche-a-l-italienne")], sdb),
  };
}

/**
 * Bandes et enduit des plaques de plâtre : une ligne à part, comme en rénovation (décision D5 de Dani).
 * C'est le MÊME poste que la rénovation (« Finitions plâtrerie (bandes, enduit) », repris par `ref`, au même
 * prix), et sa quantité suit les plaques COCHÉES, à leur quantité effective (calculée, ou saisie à la main),
 * comme `derivedFinitions` en rénovation : décocher les faux plafonds retire leurs bandes, corriger la
 * surface d'une cloison corrige les siennes. Une cloison se ferme sur ses deux faces ; un doublage, un
 * plafond ou un parement sur une seule.
 *
 * Toutes les plaques que le neuf chiffre ont leurs bandes, là où la formule de la rénovation ne lit que
 * les cloisons, les faux plafonds et le plus grand de « Doubler un mur » et de l'isolation par l'intérieur
 * (la même façade) : le doublage collé (propre au neuf) et la cloison hydrofuge y entrent aussi, et « Doubler
 * un mur » S'AJOUTE au doublage des murs extérieurs, parce qu'en neuf il habille d'autres parois (les deux
 * faces du refend, le parement de l'ossature bois).
 */
export const ID_BANDES_PLATRE = "clo-finitions-platrerie-bandes-enduit";
const PLAQUES_NEUF: ReadonlyArray<readonly [id: string, faces: number]> = [
  ["clo-faux-plafond", 1], ["clo-monter-une-cloison", 2], ["clo-cloison-piece-humide-hydrofuge", 2], ["clo-doubler-un-mur", 1],
  ["iso-doublage-isolant-colle", 1], ["iso-isolation-des-murs-par-l-interieur", 1],
];

/** m² de plaques cochées dans `sel`, d'après les quantités `Q` de la maison (`quantitesNeuf`). */
function m2PlaquesCochees(Q: Record<string, number>, sel: Selection): number {
  let m2 = 0;
  for (const [id, faces] of PLAQUES_NEUF) {
    const s = sel[clePoste(id)];
    if (!s?.on) continue;
    m2 += faces * (s.manual ? (s.qty ?? 0) : (Q[id] ?? 0));
  }
  return m2;
}

/**
 * Options du neuf qui ont une quantité automatique depuis N8, comme en rénovation (spots, douche à
 * l'italienne, robinetterie de baignoire, moquette, béton ciré). Cochées avant, elles portent la
 * quantité saisie au cochage (1) ou à la main, sans drapeau `manual` : cette quantité reste celle de
 * l'utilisateur, un projet enregistré ne change pas (`autoQtyNeuf` pour la fiche et le PDF,
 * `selAvantN8` pour le détaillé rouvert). Repasser la ligne en « auto » prend la quantité calculée.
 */
export const AUTO_DEPUIS_N8 = new Set(["ele-spots-encastres-led", "plo-douche-a-l-italienne", "plo-robinetterie-baignoire", "rev-moquette", "rev-beton-cire-resine"]);

/** Une ligne d'avant N8 sur une de ces options : une quantité, sans drapeau `manual`. */
const quantiteAvantN8 = (s: LigneSel | undefined): boolean => !!s && s.manual === undefined && s.qty != null;

/** Le détaillé rouvert sur une sélection d'avant N8 : ses options devenues automatiques gardent leur
 *  quantité, marquée « manuelle » (ce qu'elle était), avec le bouton « auto » pour la calculer. Même
 *  montant qu'avant, et l'écran dit vrai. Sans ligne concernée, la sélection est rendue telle quelle. */
export function selAvantN8(sel: Selection): Selection {
  let out = sel;
  for (const id of AUTO_DEPUIS_N8) {
    const k = clePoste(id);
    if (!quantiteAvantN8(sel[k])) continue;
    if (out === sel) out = { ...sel };
    out[k] = { ...sel[k], manual: true };
  }
  return out;
}

/**
 * Quantité de chaque poste du neuf, par identifiant. Une quantité dépend de la maison et, pour deux
 * postes, de la variante choisie ailleurs (`SELON_SELECTION`) — jamais de ce qui est coché : un poste
 * que l'utilisateur coche lui-même (une gouttière PVC à la place du zinc, une isolation sous chape)
 * arrive avec la bonne quantité. Seule exception, hors de cette table : les bandes de plâtre
 * (`ID_BANDES_PLATRE`), qui suivent les plaques cochées et que calcule `autoQtyNeuf`, comme
 * `derivedFinitions` hors de la table de la rénovation.
 */
export function quantitesNeuf(h: MaisonNeuve, sel: Selection = {}): Record<string, number> {
  const g = geometrieNeuf(h);
  const Q: Record<string, number> = {};
  const q = (id: string, v: number) => { Q[id] = r2(v); };
  const pc = piecesNeuf(h);
  const SH = g.SH, sdb = pc.sdb, collectif = h.assainissement === "collectif", D = Math.max(0, h.distanceReseaux);
  const etage = etageDe(h), ssol = h.plancherBas === "sous-sol";
  // Études & permis
  q("etu-architecte-mission-permis", g.SP);
  // Terrain & terrassement
  q("anx-wc-de-chantier", g.moisChantier * 30);
  for (const id of ["ter-debroussaillage", "ter-decapage-terre-vegetale"]) q(id, g.decapage);
  q("ter-fouilles-en-rigole", g.Lsem);
  q("ter-fouilles-en-pleine-masse", 0.5 * g.Etot);                // décaissement d'un terrain en pente (le sous-sol comprend le sien)
  const vFouilles = 0.4 * (ssol ? g.Lg3 : g.Lsem);
  q("ter-evacuation-des-terres", 1.3 * 0.5 * vFouilles + (h.evacTerreVegetale ? 1.3 * 0.25 * g.decapage : 0));
  q("ter-remblai-peripherique", 0.25 * g.Ptot);
  q("ter-apport-remblai-grave", 0.3 * g.Etot);
  // Fondations & plancher bas
  q("mac-semelle-de-fondation-50-25-30-cm", ssol ? g.Lg3 : g.Lsem);
  for (const id of ["fon-beton-de-proprete", "fon-semelle-filante-beton-arme-seul", "fon-mur-de-soubassement", "fon-arase-etanche"]) q(id, g.Lsem);
  q("fon-drain-peripherique", g.Ptot);
  for (const id of ["fon-dalle-terre-plein-isolee", "fon-vide-sanitaire-complet"]) q(id, g.dalleInt);
  for (const id of ["fon-sous-sol-enterre", "fon-radier-general"]) q(id, g.E);
  q("fon-dalle-garage-non-isolee", g.G);
  // Murs & planchers
  const mursMaison = g.mursExtNet + g.refends;
  for (const id of ["mac-monter-un-mur-en-brique", "mac-mur-brique-monomur", "mac-mur-beton-cellulaire-20-cm", "mac-mur-beton-cellulaire-30-cm"]) q(id, mursMaison);
  q("mac-monter-un-mur-en-parpaings", (h.murs === "parpaing" ? mursMaison : 0) + g.mursGarage); // le garage est toujours en parpaing
  if (maconnes(h)) {
    q("mac-chainage-horizontal", g.P + g.rampantsPignons + g.Lg3 + g.Lref + (etage ? g.P : 0));     // + ceinture du plancher d'étage
    q("mac-raidisseur-chainage-vertical", g.angles * g.nNivMac + 2 * g.nBaie + (g.G ? 4 : 0) + (h.sismique >= 3 ? Math.ceil(g.P / 5) * g.nNivMac : 0));
    q("mac-linteau-beton-arme", g.nFen + g.nPF + 2 * g.nBaie + 1 + (g.G ? 2 : 0) + (etage ? 2 : 0)); // baie = 2 ; garage : porte + communication
  } else {
    // maison en ossature bois : seul le garage est maçonné — ses chaînages, ses angles, ses deux portes
    q("mac-chainage-horizontal", g.Lg3);
    q("mac-raidisseur-chainage-vertical", g.G ? 4 : 0);
    q("mac-linteau-beton-arme", g.G ? 2 : 0);
  }
  q("mac-appui-fenetre-seuil-prefabrique", g.nFen + g.nPF + 2 * g.nBaie + 1);
  q("mac-rupteurs-thermiques-plancher", g.P);
  q("mac-plancher-beton-etage-cree", (maconnes(h) && etage ? g.plancherEtage : 0) + (h.toiture === "plat" && maconnes(h) ? g.Etot : 0) + (ssol ? g.dalleInt : 0));
  q("toi-mur-ossature-bois-isole", g.mursExtNet);
  q("toi-mur-en-ossature-bois", g.refends);
  // plancher d'étage en bois ; en ossature bois sous un toit plat, il porte aussi la toiture-terrasse
  q("toi-creer-un-plancher-bois", g.plancherEtage + (!maconnes(h) && h.toiture === "plat" ? g.Etot : 0));
  q("toi-garde-corps", 3);
  // Clos & couvert
  for (const id of ["toi-charpente-en-fermettes-hors-couverture", "toi-charpente-traditionnelle-hors-couverture", ...Object.values(COUVERTURES)]) q(id, g.toiture);
  q("toi-fenetre-de-toit-velux", Math.ceil(g.shHaut / 15));
  q("toi-raccords-faitage-noues-solins", g.raccords);
  q("cou-toiture-terrasse-isolee", g.Etot);
  q("toi-toit-plat-etancheite", g.G * 1.1);                    // option : garage à toit plat, non chauffé, non isolé
  q("cou-couvertine-acrotere", g.Ptot);
  for (const id of Object.values(GOUTTIERES)) q(id, g.egout);
  q("cou-descente-eaux-pluviales", g.mlDesc);
  for (const id of ["cou-sous-face-pvc", "cou-sous-face-bois"]) q(id, g.egout * 0.45);
  q("mex-fenetres", g.nFen); q("mex-portes-fenetres", g.nPF); q("mex-baie-vitree", g.nBaie);
  q("mex-volets-roulants", g.nVR); q("mex-volets-battants", g.nVR);
  // Réseaux & façade
  const infiltration = h.eauxPluviales === "infiltration";
  const Deu = collectif ? D : 12;
  q("vrd-tranchee-reseaux", D + Deu + 0.5 * g.Ptot + (infiltration ? 10 : D));
  q("vrd-fourreaux-arrivees", D);
  q("vrd-tube-pehd-eau-potable", D);
  q("vrd-canalisation-pvc-enterree", Deu + 0.5 * g.Ptot + (infiltration ? 10 : D));
  q("vrd-regard-de-visite", g.nDesc + (collectif ? 2 : 3));     // en tout-à-l'égout, le regard en limite est dans le branchement
  q("vrd-puits-infiltration", g.proj > 160 ? 2 : 1);
  q("rac-extension-reseau-electrique-au-metre", Math.max(0, D - 15));
  q("fac-echafaudage-de-facade", h.niveaux === "pp" ? g.pignons : g.facadeBrute); // plain-pied : seuls les pignons
  for (const id of [...Object.values(FACADES), "fac-isolation-par-l-exterieur-ite"]) q(id, g.facadeNette);
  // Second œuvre
  q("ele-installation-electrique-maison-neuve", SH);
  q("plo-reseaux-plomberie-maison-neuve", SH);
  q("plo-chauffe-eau-thermodynamique", 1);
  q("cha-plancher-chauffant-eau-hors-chape", SH);
  for (const id of ["mac-chape-liquide", "mac-chape-traditionnelle"]) q(id, SH);
  q("cha-conduit-de-fumee-isole", etage ? 8.5 : 6);
  q("cha-radiateurs-electriques", pc.chambres);                  // un radiateur par chambre, suites comprises
  q("cha-ventilation-vmc", 1);
  q("cha-seche-serviette", sdb);
  for (const id of ["iso-doublage-isolant-colle", "iso-isolation-des-murs-par-l-interieur"]) q(id, g.doublage);
  q("clo-doubler-un-mur", (maconnes(h) ? 0 : g.doublage) + 2 * g.refends);     // parement de l'ossature bois + 2 faces du refend
  for (const id of ["iso-pose-d-un-pare-vapeur", "iso-isolation-des-combles-perdus-soufflage"]) q(id, g.shSousComblesPerdus * 1.03);
  q("iso-isolation-des-combles-amenages-rampants", g.rampants);
  q("iso-isolant-sous-chape", g.shRdc);
  q("clo-faux-plafond", g.plafonds);
  q("clo-monter-une-cloison", g.cloisons);
  q("clo-cloison-piece-humide-hydrofuge", g.hydro);
  q("clo-trappe-de-visite", 1);
  q("clo-cacher-tuyaux-gaines-coffrage", 2 * 2.7);               // gaine technique (chute, VMC) qui traverse l'étage
  // Finitions & équipements
  const sols = solsChiffres(h, SH);
  if (sols) for (const [id, m2] of Object.entries(sols)) q(id, m2);   // sols choisis sur un plan : leurs m²
  else {
    q("rev-carrelage-au-sol", solCarrele(SH));
    q("rev-beton-cire-resine", solCarrele(SH));
    for (const id of [...IDS_SOLS_SECS, "rev-moquette"]) q(id, solSec(SH));
  }
  q("rev-faience-carrelage-mural", g.faience);
  q("rev-plinthes", plinthes(SH, g.piecesEff));
  q("pei-peinture-murs-plaques-neuves", g.doublage + 2 * g.refends + 2 * (g.cloisons + g.hydro) - g.faience - 3.4 * g.nPortesInt);
  q("pei-peinture-plafonds-plaques-neuves", g.plafonds + g.rampants);
  q("min-porte-interieure-battante", g.nPortesInt);
  q("plo-wc", h.wc);
  for (const id of ["plo-meuble-vasque", "plo-bac-de-douche", "plo-paroi-de-douche", "plo-colonne-de-douche", "plo-miroir",
    "plo-douche-a-l-italienne", "plo-robinetterie-baignoire"]) q(id, sdb);
  for (const [id, v] of Object.entries(quantitesSelonSelection(h, sel))) q(id, v);
  q("ele-spots-encastres-led", spots(SH));
  q("cui-cuisine-complete-neuve-tout-compris", Math.max(2.5, Math.round((SH / 28) * 10) / 10));
  // Réception & taxes
  q("anx-nettoyage-de-fin-de-chantier", SH + g.G);
  const ST = surfaceTaxable(h, g);
  q("tax-taxe-amenagement-100-premiers-m2", Math.min(ST, 100));
  q("tax-taxe-amenagement-au-dela-100-m2", Math.max(0, ST - 100));
  q("tax-taxe-amenagement-stationnement", g.G ? 1 : 2);
  // Ouvrages à l'unité, un par maison
  for (const id of ["etu-panneau-affichage-permis", "mex-porte-d-entree", "mex-porte-de-garage", "mac-escalier-en-beton",
    "min-escalier-bois-quart-tournant", "toi-escalier-en-bois", "cha-poele-a-bois-granules", "min-porte-interieure-ame-pleine"]) q(id, 1);
  return Q;
}

/**
 * Ce que la description coche et décoche. Chaque poste « gouverné » par une réponse apparaît ici
 * avec `on` vrai ou faux : changer une réponse peut donc décocher ce qu'une autre avait coché
 * (passer du parpaing à l'ossature bois retire les linteaux). Les postes absents (options :
 * spots, placards, moquette…) ne sont jamais touchés par la description.
 */
export function decisionsNeuf(h: MaisonNeuve): Record<string, DecisionNeuf> {
  const D: Record<string, DecisionNeuf> = {};
  const regle = (id: string, on: boolean, extra: Omit<DecisionNeuf, "on"> = {}) => { D[id] = { on, ...extra }; };
  const tous = (ids: string[], on = true) => { for (const id of ids) regle(id, on); };
  const g = geometrieNeuf(h);
  const SH = g.SH, mac = maconnes(h), etage = etageDe(h), collectif = h.assainissement === "collectif";
  const moe = h.pilotage === "moe", toitPente = h.toiture !== "plat", ssol = h.plancherBas === "sous-sol";
  const zone = { zone: idfCp(h.codePostal) ? "idf" : "hors-idf" };
  // Études & permis
  regle("etu-plan-topographique", !h.lotissement);
  regle("etu-bornage-du-terrain", !h.lotissement && !h.borne);
  regle("etu-etude-de-sol-g2-avp", true);
  regle("etu-etude-de-sol-g2-pro", h.argile === "fort" || h.terrain === "pente" || ssol);
  regle("etu-maitrise-d-oeuvre-complete", moe);
  regle("etu-architecte-mission-permis", !moe && g.SP > SEUIL_ARCHITECTE_M2);
  regle("etu-dossier-permis-dessinateur", !moe && g.SP <= SEUIL_ARCHITECTE_M2);
  regle("etu-etude-beton-arme", etage || ssol || !toitPente || argileMF(h) || h.sismique >= 3);
  regle("etu-etude-assainissement-individuel-spanc", !collectif);
  tous(["etu-etude-thermique-re2020", "etu-depot-du-permis-de-construire", "etu-panneau-affichage-permis", "etu-demandes-de-raccordement",
    "ass-assurance-dommages-ouvrage", "ass-declaration-ouverture-de-chantier"]);
  // Terrain & terrassement
  tous(["anx-declaration-dt-reseaux", "anx-implantation-par-geometre", "anx-installation-de-chantier", "anx-wc-de-chantier",
    "anx-benne-evacuation-des-gravats", "anx-benne-second-oeuvre", "rac-coffret-tableau-de-chantier-provisoire",
    "rac-mise-en-service-provisoire-enedis", "rac-raccordement-eau-potable", "ter-decapage-terre-vegetale", "ter-remblai-peripherique"]);
  // le prix du sous-sol comprend l'évacuation de ses terres : il ne reste que celles des fondations du garage
  regle("ter-evacuation-des-terres", !ssol || g.G > 0 || h.evacTerreVegetale);
  regle("ter-apport-remblai-grave", h.terrain === "pente");
  regle("ter-fouilles-en-pleine-masse", h.terrain === "pente" && !ssol);
  // Fondations & plancher bas
  regle("mac-semelle-de-fondation-50-25-30-cm", !ssol || g.G > 0);
  tous(["ele-mise-a-la-terre", "fon-reseaux-sous-dallage-poses"]);
  regle("fon-mur-de-soubassement", h.plancherBas === "terre-plein");
  regle("fon-dalle-terre-plein-isolee", h.plancherBas === "terre-plein");
  regle("fon-vide-sanitaire-complet", h.plancherBas === "vide-sanitaire");
  regle("fon-sous-sol-enterre", ssol);
  regle("fon-dalle-garage-non-isolee", g.G > 0);
  regle("fon-drain-peripherique", !ssol && (h.terrain === "pente" || h.argile !== "non"));
  regle("fon-surcout-sol-argileux", argileMF(h), argileMF(h) ? { vsel: { alea: h.argile } } : {});
  // Murs & planchers
  for (const id of ["mac-monter-un-mur-en-brique", "mac-mur-brique-monomur", "mac-mur-beton-cellulaire-20-cm"]) regle(id, mac && idMur(h) === id);
  regle("mac-monter-un-mur-en-parpaings", h.murs === "parpaing" || g.G > 0);
  tous(["mac-chainage-horizontal", "mac-raidisseur-chainage-vertical", "mac-linteau-beton-arme"], mac || g.G > 0);
  regle("mac-appui-fenetre-seuil-prefabrique", mac);
  regle("mac-rupteurs-thermiques-plancher", mac && etage && ["parpaing", "brique", "cellulaire"].includes(h.murs));
  regle("mac-plancher-beton-etage-cree", (mac && etage) || (mac && !toitPente) || ssol);
  regle("toi-mur-ossature-bois-isole", !mac);
  regle("toi-mur-en-ossature-bois", !mac && g.Lref > 0);
  regle("toi-creer-un-plancher-bois", !mac && (etage || !toitPente));
  regle("mac-escalier-en-beton", etage && h.escalier === "beton");
  regle("min-escalier-bois-quart-tournant", etage && h.escalier !== "beton");
  regle("toi-garde-corps", etage);
  // Clos & couvert
  regle("toi-charpente-en-fermettes-hors-couverture", toitPente && h.niveaux !== "combles");
  regle("toi-charpente-traditionnelle-hors-couverture", toitPente && h.niveaux === "combles");
  for (const [k, id] of Object.entries(COUVERTURES)) regle(id, toitPente && k === h.couverture);
  regle("toi-raccords-faitage-noues-solins", toitPente && g.raccords > 0);
  for (const [k, id] of Object.entries(GOUTTIERES)) regle(id, toitPente && k === h.gouttiere);
  regle("cou-sous-face-pvc", toitPente);
  regle("toi-fenetre-de-toit-velux", toitPente && h.niveaux === "combles");
  regle("cou-toiture-terrasse-isolee", !toitPente);
  regle("cou-couvertine-acrotere", !toitPente);
  tous(["cou-descente-eaux-pluviales", "mex-fenetres", "mex-portes-fenetres", "mex-baie-vitree", "mex-porte-d-entree", "mex-volets-roulants"]);
  regle("mex-porte-de-garage", g.G > 0);
  // Réseaux & façade
  const infiltration = h.eauxPluviales === "infiltration";
  tous(["vrd-tranchee-reseaux", "vrd-fourreaux-arrivees", "vrd-tube-pehd-eau-potable", "vrd-canalisation-pvc-enterree", "vrd-regard-de-visite",
    "rac-raccordement-electrique-enedis"]);
  regle("vrd-puits-infiltration", infiltration);
  regle("rac-extension-reseau-electrique-part-fixe", !h.viabilise);
  regle("rac-extension-reseau-electrique-au-metre", !h.viabilise && h.distanceReseaux > 15);
  regle("rac-raccordement-au-tout-a-l-egout", collectif);
  regle("rac-assainissement-fosse-toutes-eaux-5-eh", h.assainissement === "fosse");
  regle("rac-assainissement-micro-station-5-eh", h.assainissement === "micro");
  regle("fac-echafaudage-de-facade", (h.niveaux === "pp" ? g.pignons : g.facadeBrute) > 0);
  for (const [k, id] of Object.entries(FACADES)) regle(id, k === h.facade);
  // Second œuvre
  tous(["ele-installation-electrique-maison-neuve", "plo-reseaux-plomberie-maison-neuve", "cha-seche-serviette", "rec-test-etancheite-intermediaire",
    "clo-faux-plafond", "clo-monter-une-cloison", "clo-cloison-piece-humide-hydrofuge"]);
  regle(ID_BANDES_PLATRE, true);                                 // cochée avec les plaques (D5) : les faux plafonds le sont toujours
  regle("plo-chauffe-eau-thermodynamique", true, { tai: piecesNeuf(h).chambres >= 4 ? "grand" : "petit" });
  const pacEau = h.chauffage === "pac-eau";
  tous(["cha-pompe-a-chaleur-air-eau", "cha-plancher-chauffant-eau-hors-chape", "mac-chape-liquide"], pacEau);
  regle("mac-chape-traditionnelle", !pacEau);
  regle("cha-climatisation-gainable-reversible", h.chauffage === "pac-air", { vsel: { maison: SH > 100 ? "grande" : "moy" } });
  tous(["cha-poele-a-bois-granules", "cha-conduit-de-fumee-isole", "cha-radiateurs-electriques"], h.chauffage === "poele");
  regle("cha-ventilation-vmc", true, { vsel: { flux: h.vmc === "double" ? "double" : "simple" } });
  regle("iso-doublage-isolant-colle", mac && h.murs !== "monomur");
  regle("clo-doubler-un-mur", !mac || g.refends > 0);
  const comblesPerdus = g.shSousComblesPerdus > 0;
  tous(["iso-pose-d-un-pare-vapeur", "iso-isolation-des-combles-perdus-soufflage", "clo-trappe-de-visite"], comblesPerdus);
  regle("iso-isolation-des-combles-amenages-rampants", g.rampants > 0);
  regle("clo-cacher-tuyaux-gaines-coffrage", etage);
  // Finitions & équipements
  tous(["rev-carrelage-au-sol", "rev-faience-carrelage-mural", "rev-etancheite-sous-carrelage-spec-douche", "pei-peinture-murs-plaques-neuves",
    "pei-peinture-plafonds-plaques-neuves", "rev-sol-stratifie-imitation-bois", "rev-plinthes", "min-porte-interieure-battante",
    "plo-wc", "plo-meuble-vasque", "plo-robinetterie-lavabo", "plo-bac-de-douche", "plo-paroi-de-douche", "plo-colonne-de-douche"]);
  /* Sols choisis sur un plan (« le plan décide ») : les sols secs choisis sont cochés, plusieurs à la fois
     s'il y en a plusieurs ; le béton ciré et la moquette suivent le plan. Sans sol sec choisi, le stratifié
     reste le défaut (la finition peut le changer). Le carrelage se décoche seul s'il n'a aucun m². */
  if (h.sols) {
    const secs = solsSecsDuPlan(h);
    if (secs.length > 0) for (const id of IDS_SOLS_SECS) regle(id, secs.includes(id));
    regle("rev-beton-cire-resine", h.sols.betonCire > 0);
    regle("rev-moquette", h.sols.moquette > 0);
  }
  regle("min-porte-interieure-ame-pleine", g.G > 0);              // porte pleine entre le garage et la maison
  regle("cui-cuisine-complete-neuve-tout-compris", h.cuisine);   // le booléen seul : une cuisine ouverte sur le séjour (cuisines = 0) s'équipe aussi
  // Réception & achèvement
  tous(["ele-consuel-attestation-de-conformite", "rec-controles-re2020-fin-de-chantier", "rec-proces-verbal-de-reception",
    "rec-declaration-achevement-daact", "anx-nettoyage-de-fin-de-chantier", "tax-declaration-elements-imposition"]);
  regle("rec-attestation-argile-daact", argileMF(h));
  regle("rec-attestations-parasismiques", h.sismique >= 3);
  regle("tax-taxe-amenagement-100-premiers-m2", true, { vsel: zone });
  regle("tax-taxe-amenagement-au-dela-100-m2", surfaceTaxable(h, g) > 100, { vsel: zone });
  regle("tax-taxe-amenagement-stationnement", true, { vsel: zone });
  regle("tax-pfac-participation-tout-a-l-egout", collectif);
  regle("tax-redevances-spanc-controles", !collectif);
  /* Une réponse limite (aucune distance aux réseaux, aucune chambre avec un poêle) peut donner une
     quantité nulle à un poste que la règle coche : on ne coche pas une ligne vide. */
  const Q = quantitesNeuf(h);
  for (const [id, d] of Object.entries(D)) {
    const u = POSTE_NEUF.get(id)?.t.u;
    if (d.on && u !== "forfait" && u !== "pct" && Q[id] === 0) d.on = false;
  }
  return D;
}

/**
 * Postes qui s'excluent : un seul à la fois dans chaque groupe (conception, § g). Cocher l'un
 * décoche les autres. Le parpaing n'est pas dans le groupe des murs : il porte aussi le garage.
 */
export const GROUPES_EXCLUSIFS_NEUF: string[][] = [
  ["fon-dalle-terre-plein-isolee", "fon-vide-sanitaire-complet", "fon-sous-sol-enterre", "fon-radier-general"],
  ["mac-monter-un-mur-en-brique", "mac-mur-brique-monomur", "mac-mur-beton-cellulaire-20-cm", "mac-mur-beton-cellulaire-30-cm", "toi-mur-ossature-bois-isole"],
  ["toi-charpente-en-fermettes-hors-couverture", "toi-charpente-traditionnelle-hors-couverture"],
  [...Object.values(COUVERTURES), "cou-toiture-terrasse-isolee"],
  Object.values(GOUTTIERES),
  ["cou-sous-face-pvc", "cou-sous-face-bois"],
  ["mex-volets-roulants", "mex-volets-battants"],
  [...Object.values(FACADES), "fac-isolation-par-l-exterieur-ite"],
  ["iso-doublage-isolant-colle", "iso-isolation-des-murs-par-l-interieur"],
  ["etu-dossier-permis-dessinateur", "etu-architecte-mission-permis", "etu-maitrise-d-oeuvre-complete"],
  ["mac-escalier-en-beton", "min-escalier-bois-quart-tournant", "toi-escalier-en-bois"],
  ["rac-raccordement-au-tout-a-l-egout", "rac-assainissement-fosse-toutes-eaux-5-eh", "rac-assainissement-micro-station-5-eh"],
  ["mac-chape-liquide", "mac-chape-traditionnelle"],
  ["rev-sol-stratifie-imitation-bois", "rev-parquet-bois", "rev-sol-souple-pvc-lino"],
  ["plo-bac-de-douche", "plo-douche-a-l-italienne"],
  ["etu-etude-de-sol-g1", "etu-etude-de-sol-g2-avp"],
  ["cha-pompe-a-chaleur-air-eau", "cha-climatisation-gainable-reversible"],
];
/** Les autres postes du (des) groupe(s) exclusif(s) d'un poste. `h` : la maison chiffrée ; quand son plan
 *  pose plusieurs sols secs (un parquet dans le séjour, un stratifié dans les chambres), ces sols ne
 *  s'excluent plus. */
export function exclusifsDe(id: string, h?: Pick<MaisonNeuve, "sols"> | null): string[] {
  const plusieursSols = solsSecsDuPlan(h).length >= 2;
  return GROUPES_EXCLUSIFS_NEUF.filter((g) => g.includes(id) && !(plusieursSols && g.includes(SOLS_SECS_NEUF.stratifie))).flat().filter((x) => x !== id);
}

/** Ce que CHOISIR un poste écarte (une ligne de choix, sa case) : les autres postes de son groupe ; pour
 *  le parpaing, choisi pour les murs de la maison, tous les autres murs (il reste hors du groupe : le
 *  cocher pour le garage seul, ou le cocher par la description, n'en décoche aucun). */
export function ecartesParLeChoix(id: string, h?: Pick<MaisonNeuve, "sols"> | null): string[] {
  return id === ID_PARPAING ? GROUPES_EXCLUSIFS_NEUF.find((g) => g.includes("mac-monter-un-mur-en-brique")) ?? [] : exclusifsDe(id, h);
}

/* La géométrie et les quantités sont recalculées à chaque ligne affichée : on les garde pour une
   description donnée. La clé est la description COMPLÈTE réellement utilisée (surface et code
   postal compris, même s'ils viennent du contexte) : modifier la maison, sur place ou par copie,
   change toujours la clé. */
const CACHE = new Map<string, Record<string, number>>();
const CLE_VERS_ID = new Map<string, string>();
surCatalogue(() => { CLE_VERS_ID.clear(); for (const [id, p] of POSTE_NEUF) CLE_VERS_ID.set(p.c + "|" + p.n, id); });

/** `autoQty` du neuf : la quantité d'un poste tirée de la maison décrite dans `ctx.neuf` (et, pour
 *  la robinetterie et l'étanchéité de douche, de la variante choisie dans `sel` ; pour les bandes de
 *  plâtre, des plaques cochées dans `sel`). */
export function autoQtyNeuf(ctx: Ctx, c: string, n: string, sel: Selection): number | null {
  const id = CLE_VERS_ID.get(c + "|" + n);
  if (!id) return null;
  if (AUTO_DEPUIS_N8.has(id) && quantiteAvantN8(sel[c + "|" + n])) return sel[c + "|" + n].qty!;   // quantité d'avant N8, gardée
  const h = ctx.neuf ?? null;
  const m = maisonComplete({ ...(h ?? {}), surface: h?.surface ?? ctx.surface, codePostal: h?.codePostal ?? ctx.codePostal });
  const cle = JSON.stringify(m);
  let Q = CACHE.get(cle);
  if (!Q) {
    Q = quantitesNeuf(m);
    if (CACHE.size > 200) CACHE.clear();
    CACHE.set(cle, Q);
  }
  if (id === ID_BANDES_PLATRE) return r2(m2PlaquesCochees(Q, sel));
  const v = SELON_SELECTION.has(id) ? r2(quantitesSelonSelection(m, sel)[id]) : Q[id];
  return v == null ? null : v;
}
