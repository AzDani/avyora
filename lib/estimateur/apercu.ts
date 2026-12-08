/**
 * Ce qu'un visiteur SANS COMPTE voit de son estimation (décision de Dani du 08/12/2026, qui remplace celle du 26/11 :
 * « estimation sans compte, il faut un compte pour l'enregistrer ») : une FOURCHETTE arrondie et les GRANDS POSTES en
 * part du total. Jamais un prix de ligne, jamais un total exact, jamais un €/m² de carte : le détail ligne par ligne,
 * l'enregistrement et le PDF restent derrière le compte gratuit.
 *
 * Calculé côté serveur uniquement (le barème ne quitte pas le serveur pour un visiteur sans compte).
 *
 * Arrondi vers l'EXTÉRIEUR (bas vers le bas, haut vers le haut) : la fourchette d'un compte (±15 %, à la centaine)
 * tombe toujours dedans, le visiteur qui s'inscrit ne voit pas son chiffre « sauter » hors de ce qu'on lui a montré.
 */
import type { Devis } from "./core";

export type PartPoste = { corps: string; part: number };
export type ApercuAnonyme = {
  bas: number;
  haut: number;
  /** Les plus gros lots, du plus cher au moins cher, en % du total (entiers, 1 au moins). */
  postes: PartPoste[];
  /** Part du reste (lots suivants), 0 s'il n'y en a pas. */
  autres: number;
};

/** Le pas d'arrondi : plus grossier quand le montant grandit (100 € sous 10 000 €, 500 € sous 100 000 €, 1 000 € au-delà). */
export function pasArrondi(v: number): number {
  return v < 10_000 ? 100 : v < 100_000 ? 500 : 1_000;
}

/** La fourchette ±15 % arrondie vers l'extérieur (bas jamais négatif). */
export function fourchetteAnonyme(ttc: number): { bas: number; haut: number } {
  const b = ttc * 0.85, h = ttc * 1.15;
  return { bas: Math.max(0, Math.floor(b / pasArrondi(b)) * pasArrondi(b)), haut: Math.ceil(h / pasArrondi(h)) * pasArrondi(h) };
}

/** Nombre de grands postes montrés. */
export const NB_POSTES_APERCU = 5;

/** Les grands postes d'un devis (lots) en % du total, regroupés par corps d'état. */
export function grandsPostes(devis: Pick<Devis, "lots">, n = NB_POSTES_APERCU): { postes: PartPoste[]; autres: number } {
  const parCorps = new Map<string, number>();
  for (const l of devis.lots) if (l.ttc > 0) parCorps.set(l.corps, (parCorps.get(l.corps) ?? 0) + l.ttc);
  const total = [...parCorps.values()].reduce((s, v) => s + v, 0);
  if (total <= 0) return { postes: [], autres: 0 };
  const tries = [...parCorps.entries()].sort((a, b) => b[1] - a[1]);
  const postes = tries.slice(0, n).map(([corps, v]) => ({ corps, part: Math.max(1, Math.round((v / total) * 100)) }));
  const reste = tries.slice(n).reduce((s, [, v]) => s + v, 0);
  return { postes, autres: reste > 0 ? Math.max(1, Math.round((reste / total) * 100)) : 0 };
}

/** L'aperçu complet d'un devis, ou `null` s'il ne chiffre rien. */
export function apercuAnonyme(devis: Pick<Devis, "lots" | "totaux">): ApercuAnonyme | null {
  const ttc = devis.totaux.ttc;
  if (!(ttc > 0)) return null;
  return { ...fourchetteAnonyme(ttc), ...grandsPostes(devis) };
}
