import type { Locale } from "@/lib/i18n/config";

/**
 * Ce que lit un visiteur SANS COMPTE sur les estimations (décision de Dani du 08/12/2026, qui remplace celle du 26/11) :
 * il voit sa fourchette (arrondie) et ses grands postes tout de suite ; le compte gratuit sert à ENREGISTRER, à voir
 * le détail poste par poste et le PDF. Ses réponses sont gardées (brouillon + réclamation) : une fois inscrit, le
 * projet est créé et s'ouvre avec son chiffre.
 */
const FR = {
  /** Sous la fourchette. */
  sub: "±15 % · détail poste par poste avec un compte gratuit",
  /** Devant les grands postes. */
  postes: "Gros postes",
  autres: "autres",
  cta: "Enregistrer · voir le détail →",
  intro: "Ton budget s'affiche en direct, sans compte. Crée ton compte gratuit pour l'enregistrer et voir le détail poste par poste.",
  /** Estimations détaillées, barre du bas. */
  detailCompte: "Prix ligne par ligne et devis avec un compte gratuit",
  voirDetail: "Voir le détail →",
  calcul: "Calcul…",
  prixMasque: "Prix avec un compte gratuit",
};
const EN: typeof FR = {
  sub: "±15% · line-by-line detail with a free account",
  postes: "Main items",
  autres: "other",
  cta: "Save · see the detail →",
  intro: "Your budget shows live, no account needed. Create your free account to save it and see the line-by-line detail.",
  detailCompte: "Line prices and quote with a free account",
  voirDetail: "See the detail →",
  calcul: "Calculating…",
  prixMasque: "Prices with a free account",
};
export const dictCompteEstimation = (locale: Locale) => (locale === "en" ? EN : FR);
