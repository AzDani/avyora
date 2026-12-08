/**
 * L'aperçu d'une estimation DÉTAILLÉE (rénovation ou neuf) pour un visiteur sans compte (08/12/2026) : calculé ici, côté
 * serveur, avec le vrai barème, et réduit à une fourchette arrondie et aux grands postes en % (`apercu.ts`).
 *
 * Les réponses arrivent du navigateur : formes vérifiées, nombres finis et bornés (une quantité démesurée ne sert qu'à
 * relever un prix unitaire), tout le reste ignoré. Le moteur est pur : une entrée bizarre donne au pire un total nul.
 */
import { buildDevis, type Ctx, type Selection, type LigneSel } from "./core";
import { catalogueDe } from "./catalogue-neuf";
import { totauxAvecPerso } from "./projet";
import { apercuAnonyme, type ApercuAnonyme } from "./apercu";

const MAX_LIGNES = 3_000;
const MAX_PERSO = 200;
/** Plafonds : une quantité, une surface (m²), un prix tapé par le visiteur. */
const MAX_QTE = 5_000;
const MAX_SURFACE = 2_000;
const MAX_PRIX = 1_000_000;

const objet = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const borne = (v: unknown, max: number): number | undefined =>
  typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(max, v)) : undefined;

/** Le contexte : chaque nombre fini et borné, les surfaces plafonnées ; le reste tel quel (chaînes, booléens, objets
 *  de pièces dont les nombres sont bornés à leur tour). */
function nettoyerCtx(brut: Record<string, unknown>): Ctx {
  const nettoyer = (v: unknown, profondeur: number): unknown => {
    if (typeof v === "number") return borne(v, MAX_SURFACE * 10) ?? 0;
    if (typeof v === "string") return v.slice(0, 200);
    if (typeof v === "boolean" || v == null) return v;
    if (profondeur > 4) return undefined;
    if (Array.isArray(v)) return v.slice(0, 200).map((x) => nettoyer(x, profondeur + 1));
    if (objet(v)) return Object.fromEntries(Object.entries(v).slice(0, 200).map(([k, x]) => [k, nettoyer(x, profondeur + 1)]));
    return undefined;
  };
  const c = nettoyer(brut, 0) as Record<string, unknown>;
  for (const k of ["surface", "surfaceSol"]) if (typeof c[k] === "number") c[k] = Math.min(MAX_SURFACE, c[k] as number);
  return c as unknown as Ctx;
}

function nettoyerSel(brut: Record<string, unknown>): Selection {
  const sel: Selection = {};
  for (const [k, v] of Object.entries(brut).slice(0, MAX_LIGNES)) {
    if (!objet(v) || k.length > 300) continue;
    const l: LigneSel = {};
    if (typeof v.on === "boolean") l.on = v.on;
    if (typeof v.self === "boolean") l.self = v.self;
    if (typeof v.manual === "boolean") l.manual = v.manual;
    if (v.qty === null) l.qty = null; else { const q = borne(v.qty, MAX_QTE); if (q !== undefined) l.qty = q; }
    for (const m of ["mat", "vit", "mot", "tai"] as const) if (typeof v[m] === "string") (l as Record<string, unknown>)[m] = (v[m] as string).slice(0, 20);
    if (objet(v.vsel)) l.vsel = Object.fromEntries(Object.entries(v.vsel).slice(0, 20).filter(([, x]) => typeof x === "string").map(([a, x]) => [a.slice(0, 40), (x as string).slice(0, 40)]));
    const pu = borne(v.pu, MAX_PRIX); if (pu !== undefined) l.pu = pu;
    const pm = borne(v.pm, MAX_PRIX); if (pm !== undefined) l.pm = pm;
    if (v.puTtc === true) l.puTtc = true;
    if (v.pmTtc === true) l.pmTtc = true;
    const tva = borne(v.tva, 20); if (tva !== undefined) l.tva = tva;
    sel[k] = l;
  }
  return sel;
}

function nettoyerPerso(brut: unknown): unknown[] {
  if (!Array.isArray(brut)) return [];
  return brut.slice(0, MAX_PERSO).filter(objet).map((x) => ({
    id: String(x.id ?? "").slice(0, 60), lot: String(x.lot ?? "").slice(0, 120), nom: "", unite: "u",
    prix: borne(x.prix, MAX_PRIX) ?? 0, qte: borne(x.qte, MAX_QTE) ?? 0, tva: borne(x.tva, 20) ?? 0,
    on: x.on !== false, draft: x.draft === true, ttc: x.ttc === true,
  }));
}

export function calculApercuDetaille(brut: unknown): { ok: true; apercu: ApercuAnonyme | null } | { ok: false } {
  if (!objet(brut) || !objet(brut.ctx) || !objet(brut.sel)) return { ok: false };
  try {
    const ctx = nettoyerCtx(brut.ctx);
    const sel = nettoyerSel(brut.sel);
    const devis = buildDevis(catalogueDe(ctx), ctx, sel);
    const totaux = totauxAvecPerso(devis.totaux, nettoyerPerso(brut.custom), ctx.aleas);
    return { ok: true, apercu: Number.isFinite(totaux.ttc) ? apercuAnonyme({ lots: devis.lots, totaux }) : null };
  } catch {
    return { ok: true, apercu: null };
  }
}
