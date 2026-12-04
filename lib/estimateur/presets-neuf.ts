/**
 * CONSTRUCTION NEUVE — du questionnaire au chiffrage.
 *
 * Comme `presetRapide` pour la rénovation : une description de maison devient `ctx + sel`, envoyés
 * au MÊME moteur (`buildDevis(catalogueDe(ctx), ctx, sel)`). Le mode rapide (4 questions) et le
 * mode détaillé passent par les mêmes règles : une maison décrite pareil coûte pareil.
 */
import { key, peutFaireSoiMeme, ALEAS_NEUF, LOTS_DECENNALE, type Ctx, type Selection, type Finition, type Tache, type Lot, type RaisonPro } from "./core";
import { POSTE_NEUF } from "./catalogue-neuf";
import { maisonComplete, geometrieNeuf, decisionsNeuf, exclusifsDe, solsSecsFiges, SOLS_SECS_NEUF, BORNES_NEUF, type MaisonNeuve, type DecisionNeuf, type Niveaux } from "./neuf";
import { DIY_PARTIE, type QuiRealise } from "./presets";

/** Contexte moteur d'une construction neuve. Aléas : `ALEAS_NEUF` (7 %) sauf réglage contraire. Les
 *  compteurs de pièces sont ceux de la maison, sous les noms de la rénovation : `piecesEff` et `sdbEff`
 *  du moteur (suites comprises) disent la même chose que la géométrie du neuf. */
export function ctxNeuf(maison: Partial<MaisonNeuve>, opts: { finition?: Finition; codePostal?: string; aleas?: number } = {}): Ctx {
  const cp = opts.codePostal ?? maison.codePostal ?? "";
  const h = maisonComplete({ ...maison, codePostal: cp });
  const g = geometrieNeuf(h);
  return {
    surface: Math.round(h.surface), surfaceSol: Math.round(g.E), surfaceSolManual: true,
    niveaux: h.niveaux === "pp" ? 1 : 2, type: "Maison", hauteur: 2.5,
    pieces: g.piecesEff, fenetres: g.nFen + g.nPF + g.nBaie, sdb: h.sdb, wc: h.wc,
    sejour: h.sejour, cuisine: h.cuisines, chambres: h.chambres, suites: h.suites, couloir: h.couloir, buanderie: h.buanderie,
    budget: 0, aleas: opts.aleas ?? ALEAS_NEUF, finition: opts.finition ?? "standard", fiscal: "pro", codePostal: cp,
    nature: "neuf", neuf: h,
  };
}

/* « Je le fais » en neuf : deux questions séparées (revue rénovation / neuf, §3).
   1. Est-ce POSSIBLE ? Une règle par poste, la même qu'en rénovation (`peutFaireSoiMeme`) : la
      maçonnerie, les fondations, la charpente, la couverture, les menuiseries extérieures, la pompe
      à chaleur, les climatisations et la borne de recharge se font soi-même ligne par ligne, comme
      en rénovation (décision D2 du 13/10/2026). Restent aux pros les postes qui portent une raison
      (`pro` : études, concessionnaires, contrôles, procédé).
   2. Que prend le mode « Je fais le maximum » PAR DÉFAUT ? Pas « tout » : voir `PRO_PAR_DEFAUT_MAX`. */

/** Structure et clos-couvert : la liste commune aux deux natures (`LOTS_DECENNALE`, core). Nom gardé
 *  (des tests l'importent). */
export const LOTS_DECENNALE_NEUF = LOTS_DECENNALE;

/* « Le maximum » en neuf n'est pas « tout » : la structure, le clos-couvert et les branchements
   restent aux artisans PAR DÉFAUT (garanties décennales, assurance dommages-ouvrage, matériel). C'est
   ce qui ramène l'auto-construction dans les prix constatés (1 200 à 1 600 €/m²). Dans le détaillé,
   chacun de ces postes se reprend à la main. « Raccordements aux réseaux » garde la fosse et la
   micro-station aux pros par défaut (décision 4, option A, `docs/construction-neuve/decisions.md`) :
   aucun total par défaut ne bouge. */
export const PRO_PAR_DEFAUT_MAX = new Set([...LOTS_DECENNALE_NEUF, "Raccordements aux réseaux"]);

/** Postes faisables soi-même que « le maximum » laisse pourtant aux pros PAR DÉFAUT : la pompe à
 *  chaleur et les climatisations (mise en service par un frigoriste), la borne de recharge
 *  (installateur IRVE au-delà de 3,7 kW). Décision D2 du 13/10/2026 : on peut les prendre soi-même,
 *  ligne par ligne, avec une mention (`MENTIONS_SOI_MEME`), mais le défaut ne change pas : la maison A
 *  de 100 m² en « le maximum » restait à 189 110 € TTC (190 990 € depuis D5, qui ajoute les bandes de
 *  plâtre). */
export const POSTES_PRO_PAR_DEFAUT_MAX = new Set(["cha-pompe-a-chaleur-air-eau", "cha-climatisation-reversible-split",
  "cha-climatisation-gainable-reversible", "ele-borne-de-recharge-voiture"]);

/**
 * Postes REPRIS de la rénovation (le même objet que `catalog.json`, qu'on ne modifie pas ici) que le
 * neuf réserve aux pros, avec leur raison : les branchements par le gestionnaire du réseau, le
 * Consuel et l'étude SPANC.
 * - La règle seule ouvrirait le branchement au tout-à-l'égout (il a un prix de fourniture) : en neuf,
 *   c'est la partie publique, faite par le service des eaux ; la partie privée est
 *   `vrd-canalisation-pvc-enterree`. La rénovation, elle, le laisse faisable (D2).
 * - Les autres sont déjà sans prix de fourniture : la table ne leur donne que la raison affichée.
 * La pompe à chaleur, les climatisations et la borne de recharge n'y sont plus depuis la décision D2
 * du 13/10/2026 : faisables soi-même, en neuf comme en rénovation.
 */
export const PRO_PARTAGES_NEUF = new Map<string, RaisonPro>([
  ["rac-raccordement-au-tout-a-l-egout", "concessionnaire"],
  ["rac-raccordement-electrique-enedis", "concessionnaire"], ["rac-mise-en-service-provisoire-enedis", "concessionnaire"],
  ["rac-raccordement-eau-potable", "concessionnaire"], ["ele-consuel-attestation-de-conformite", "controle"],
  ["etu-etude-assainissement-individuel-spanc", "etude"],
]);

/** Raison qui réserve ce poste du neuf aux pros (étiquette « Pro obligatoire · … »), ou `null`. */
export function raisonProNeuf(t: Tache): RaisonPro | null {
  return t.pro ?? PRO_PARTAGES_NEUF.get(t.id) ?? null;
}

/** « Je le fais » est-il POSSIBLE sur ce poste du neuf ? La règle commune, plus la table temporaire. */
export function peutFaireNeuf(l: Pick<Lot, "c">, t: Tache): boolean {
  return peutFaireSoiMeme(l, t) && !PRO_PARTAGES_NEUF.has(t.id);
}

/** « Je le fais » PAR DÉFAUT sur un poste du neuf, selon qui réalise : jamais là où ce n'est pas
 *  possible ; en « le maximum », tout sauf les lots de `PRO_PAR_DEFAUT_MAX` et les postes de
 *  `POSTES_PRO_PAR_DEFAUT_MAX` ; en « une partie », les lots de finition (`DIY_PARTIE`, le même choix
 *  qu'en rénovation). */
export function soiMemeNeuf(lot: string, qui: QuiRealise, t: Tache): boolean {
  if (!peutFaireNeuf({ c: lot }, t)) return false;
  if (qui === "max") return !PRO_PAR_DEFAUT_MAX.has(lot) && !POSTES_PRO_PAR_DEFAUT_MAX.has(t.id);
  return qui === "partie" && DIY_PARTIE.has(lot);
}

/**
 * Applique la description de la maison à une sélection.
 *
 * Sans `ancienne` (premier remplissage) : chaque poste que la description gouverne est coché ou
 * décoché. Avec `ancienne` (une réponse vient de changer) : SEULS les postes dont la décision a
 * changé entre les deux descriptions sont touchés. Ce que l'utilisateur a choisi ailleurs — un
 * parquet à la place du stratifié, un drain qu'il a ajouté, un chauffe-eau plus grand — survit
 * donc au changement d'une autre réponse. Un poste coché par la description décoche les autres
 * postes de son groupe exclusif (deux couvertures ne coexistent pas ; les sols secs qu'un plan pose à
 * plusieurs coexistent, `exclusifsDe`).
 *
 * Sur un poste qui reste coché, ce que l'utilisateur avait réglé (qui le fait, sa note, une
 * quantité corrigée, un prix) est gardé. Les options qu'aucune réponse ne gouverne (spots,
 * placards…) ne bougent jamais.
 */
export function appliquerMaison(maison: MaisonNeuve, sel: Selection, qui?: QuiRealise, ancienne?: MaisonNeuve): Selection {
  let out: Selection = { ...sel };
  const dec: Record<string, DecisionNeuf> = decisionsNeuf(maison);
  const avantDec: Record<string, DecisionNeuf> | null = ancienne ? decisionsNeuf(ancienne) : null;
  for (const [id, d] of Object.entries(dec)) {
    if (avantDec && JSON.stringify(avantDec[id] ?? null) === JSON.stringify(d)) continue; // décision inchangée
    const p = POSTE_NEUF.get(id);
    if (!p) continue;                                   // la garde de test signale un identifiant inconnu
    const k = key(p.c, p.n);
    const avant = out[k];
    if (!d.on) { if (avant?.on) out[k] = { ...avant, on: false }; continue; }
    const nouveau = !avant?.on;
    out = decocherExclusifs(out, id, maison);
    out[k] = {
      ...(avant ?? {}), on: true,
      ...(nouveau && qui ? { self: soiMemeNeuf(p.c, qui, p.t) } : {}),
      ...(d.vsel ? { vsel: { ...(avant?.vsel ?? {}), ...d.vsel } } : {}),
      ...(d.tai ? { tai: d.tai } : {}),
    };
  }
  return out;
}

function decocherExclusifs(sel: Selection, id: string, maison?: Pick<MaisonNeuve, "sols"> | null): Selection {
  const out: Selection = { ...sel };
  for (const autre of exclusifsDe(id, maison)) {
    const q = POSTE_NEUF.get(autre);
    if (!q) continue;
    const ka = key(q.c, q.n);
    if (out[ka]?.on) out[ka] = { ...out[ka], on: false };
  }
  return out;
}

/**
 * Ce que la FINITION choisit en neuf, au-delà du coefficient des matériaux (revue du 12/11/2026, n° 14).
 * Le coefficient ne touche pas les postes dont une variante fait le prix (un WC suspendu, un parquet,
 * une colonne encastrée) : sans ce choix, la carte « Premium » promettait du parquet et des sanitaires
 * haut de gamme que le chiffrage ne comptait pas (stratifié, WC classique, bac de douche). Le premium
 * pose donc ce que sa carte dit ; l'éco et le standard gardent l'entrée de gamme (les décisions de
 * `decisionsNeuf`). Les menuiseries extérieures passent déjà en alu en premium (matériau par défaut du
 * moteur), le carrelage et la cuisine prennent le coefficient plein.
 */
const FINITION_STANDARD_NEUF: Record<string, DecisionNeuf> = {
  "rev-sol-stratifie-imitation-bois": { on: true }, "rev-parquet-bois": { on: false },
  "plo-wc": { on: true, vsel: { type: "classique" } },
  "plo-bac-de-douche": { on: true }, "plo-douche-a-l-italienne": { on: false },
  "plo-colonne-de-douche": { on: true, vsel: { pose: "applique" } },
};
const FINITION_PREMIUM_NEUF: Record<string, DecisionNeuf> = {
  "rev-sol-stratifie-imitation-bois": { on: false }, "rev-parquet-bois": { on: true, vsel: { type: "contrecolle" } },
  "plo-wc": { on: true, vsel: { type: "suspendu" } },
  "plo-bac-de-douche": { on: false }, "plo-douche-a-l-italienne": { on: true },
  "plo-colonne-de-douche": { on: true, vsel: { pose: "encastre" } },
};
export function decisionsFinitionNeuf(f: Finition): Record<string, DecisionNeuf> {
  return f === "premium" ? FINITION_PREMIUM_NEUF : FINITION_STANDARD_NEUF;
}

const cleDe = (id: string): string => { const p = POSTE_NEUF.get(id); return p ? key(p.c, p.n) : ""; };

/** La ligne est-elle encore celle que la décision pose ? (cochée ou non comme elle, mêmes variantes,
 *  une variante absente valant la première option du poste) */
function ligneConforme(sel: Selection, id: string, d: DecisionNeuf): boolean {
  const p = POSTE_NEUF.get(id);
  if (!p) return false;
  const s = sel[key(p.c, p.n)];
  if (!!s?.on !== d.on) return false;
  for (const [k, v] of Object.entries(d.vsel ?? {})) {
    const defaut = p.t.vars?.find((g) => g.k === k)?.opts[0]?.k;
    if ((s?.vsel?.[k] ?? defaut) !== v) return false;
  }
  return true;
}

/**
 * Passe la sélection de la finition `avant` à la finition `apres` : seuls les postes que les deux
 * finitions décident différemment bougent, et seulement s'ils sont encore tels que `avant` les avait
 * posés. Un choix fait à la main (un parquet massif en standard, un bac de douche gardé en premium)
 * survit donc au changement de finition, comme `appliquerMaison` garde ce qu'aucune réponse ne gouverne.
 * Un poste nouvellement coché prend le « Je le fais » que `qui` lui donne.
 *
 * `maison` : la maison chiffrée. Quand son plan a choisi le sol des pièces sèches (`solsSecsFiges`), la
 * finition n'y touche pas : le premium ne remplace pas par du parquet le stratifié posé sur le plan.
 */
const IDS_SOLS_FINITION = new Set<string>(Object.values(SOLS_SECS_NEUF));
export function appliquerFinitionNeuf(sel: Selection, apres: Finition, avant: Finition, qui?: QuiRealise, maison?: Pick<MaisonNeuve, "sols"> | null): Selection {
  const A = decisionsFinitionNeuf(avant), B = decisionsFinitionNeuf(apres);
  if (A === B) return sel;
  const solsFiges = solsSecsFiges(maison);
  const conformes = new Set(Object.keys(A).filter((id) => ligneConforme(sel, id, A[id])));
  // Un poste à cocher ne chasse pas un autre poste de son groupe que `avant` n'avait pas posé (un parquet
  // massif ou un sol souple choisi à la main garde sa place).
  const libre = (id: string) => exclusifsDe(id, maison).every((x) => !sel[cleDe(x)]?.on || (conformes.has(x) && A[x]?.on));
  const aChanger = Object.keys(B).filter((id) => JSON.stringify(A[id]) !== JSON.stringify(B[id]) && conformes.has(id) && (!B[id].on || libre(id))
    && !(solsFiges && IDS_SOLS_FINITION.has(id)));
  let out: Selection = { ...sel };
  // Les décochages d'abord : cocher la douche à l'italienne ne doit pas dépendre de l'ordre de la table.
  for (const id of aChanger) {
    if (B[id].on) continue;
    const p = POSTE_NEUF.get(id)!;
    const k = key(p.c, p.n);
    if (out[k]?.on) out[k] = { ...out[k], on: false };
  }
  for (const id of aChanger) {
    const d = B[id];
    if (!d.on) continue;
    const p = POSTE_NEUF.get(id)!;
    const k = key(p.c, p.n);
    const ancien = out[k];
    const nouveau = !ancien?.on;
    out = decocherExclusifs(out, id, maison);
    out[k] = {
      ...(ancien ?? {}), on: true,
      ...(nouveau && qui ? { self: soiMemeNeuf(p.c, qui, p.t) } : {}),
      ...(d.vsel ? { vsel: { ...(ancien?.vsel ?? {}), ...d.vsel } } : {}),
    };
  }
  return out;
}

/** Coche (ou décoche) un poste du neuf à la main ; le cocher décoche les autres postes de son groupe exclusif. */
export function cocherPosteNeuf(sel: Selection, id: string, on: boolean, qui?: QuiRealise, maison?: Pick<MaisonNeuve, "sols"> | null): Selection {
  const p = POSTE_NEUF.get(id);
  if (!p) return sel;
  const k = key(p.c, p.n);
  const base = on ? decocherExclusifs(sel, id, maison) : { ...sel };
  base[k] = { ...(sel[k] ?? {}), on, ...(on && !sel[k] && qui ? { self: soiMemeNeuf(p.c, qui, p.t) } : {}) };
  return base;
}

export type RapideNeufInput = {
  surface: number; niveaux: Niveaux; codePostal: string; finition: Finition; qui: QuiRealise;
  garage?: boolean; assainissement?: "collectif" | "fosse";
};

/**
 * Mode rapide du neuf : 4 questions (la maison, la finition, qui réalise, garage et eaux usées), le reste par défaut.
 *
 * `base` (facultatif) : une maison déjà décrite (plan importé, projet détaillé qu'on rouvre en
 * édition gratuite). Ses réponses servent de défauts ; les questions du rapide passent par-dessus.
 * Un garage déjà décrit garde sa surface quand la réponse reste « avec garage », un assainissement
 * déjà décrit (micro-station) reste tant que le rapide ne répond pas. Une emprise mesurée sur un plan
 * ne vaut que pour la maison mesurée : une autre surface ou d'autres niveaux l'oublient (l'emprise se
 * déduit alors de la surface). Les sols et la faïence d'un plan restent : les sols gardent leur
 * répartition, ramenée à la surface chiffrée. Sans `base`, la sortie est exactement celle d'avant (vérifié par test).
 */
export function presetNeuf(input: RapideNeufInput, base?: Partial<MaisonNeuve>): { ctx: Ctx; sel: Selection } {
  const surface = Math.max(BORNES_NEUF.surface.min, input.surface || 0);
  const { emprise, ...decrite } = base ?? {};
  const memeMaison = base?.surface === surface && base?.niveaux === input.niveaux;
  const maison = maisonComplete({
    ...decrite, ...(memeMaison && emprise != null ? { emprise } : {}),
    surface, niveaux: input.niveaux, garage: input.garage ? (base?.garage || 20) : 0,
    assainissement: input.assainissement ?? base?.assainissement ?? "collectif", codePostal: input.codePostal,
  });
  return presetMaison(maison, { finition: input.finition, qui: input.qui, codePostal: input.codePostal });
}

/** Mode détaillé : une description complète de la maison → ctx + sel (quantités automatiques). */
export function presetMaison(maison: Partial<MaisonNeuve>, opts: { finition?: Finition; qui?: QuiRealise; codePostal?: string; aleas?: number } = {}): { ctx: Ctx; sel: Selection } {
  const ctx = ctxNeuf(maison, opts);
  const qui = opts.qui ?? "pros";
  // La description pose l'entrée de gamme (celle du standard) ; la finition choisie part de là.
  const sel = appliquerFinitionNeuf(appliquerMaison(ctx.neuf as MaisonNeuve, {}, qui), ctx.finition, "standard", qui, ctx.neuf);
  return { ctx, sel };
}
