/**
 * Guides SEO « pilier » (contenu à gros volume), complémentaires des pages villes.
 * Intention de recherche : par TYPE de bien (appartement / maison) et par POSTE, au niveau national —
 * là où les pages villes ciblent le local. Ils s'inter-lient (cluster : guides ↔ villes ↔ estimateur).
 * Le corps de chaque guide est rendu dans app/guides/[slug]/page.tsx (données chiffrées = moteur).
 *
 * `title` : 60 caractères au plus AVEC le suffixe « · AVYORA » (vérifié par tests/seo-contenu.test.ts) —
 * au-delà, Google le coupe. L'année est ANNEE_PRIX (lib/prix-maj.ts), jamais écrite en dur.
 */
import { ANNEE_PRIX } from "./prix-maj";

export type GuideMeta = {
  slug: string;
  /** H1 de la page */
  h1: string;
  /** <title> SEO */
  title: string;
  /** meta description */
  description: string;
  eyebrow: string;
  /** résumé court pour la carte du hub */
  resume: string;
  /** Guide sans prix (méthode) : pas de ligne « Prix mis à jour le… » sous le titre. */
  sansPrix?: boolean;
};

export const GUIDES: GuideMeta[] = [
  {
    slug: "prix-renovation-appartement",
    h1: `Prix d'une rénovation d'appartement au m² en ${ANNEE_PRIX}`,
    title: `Prix rénovation appartement au m² (${ANNEE_PRIX}) : exemples`,
    description:
      `Combien coûte la rénovation d'un appartement au m² en ${ANNEE_PRIX} ? Prix par ampleur, budgets réels de 30 à 120 m² et ce qui fait varier la facture.`,
    eyebrow: "Guide des prix",
    resume: "Coût au m² par ampleur, exemples T2/T3/T4 et postes qui pèsent le plus.",
  },
  {
    slug: "prix-renovation-maison",
    h1: `Prix d'une rénovation de maison au m² en ${ANNEE_PRIX}`,
    title: `Prix rénovation maison au m² (${ANNEE_PRIX}) : exemples`,
    description:
      `Combien coûte la rénovation d'une maison au m² en ${ANNEE_PRIX} ? Prix par ampleur, budgets de 80 à 200 m², toiture, façade et charpente comprises.`,
    eyebrow: "Guide des prix",
    resume: "Coût au m² maison, enveloppe (toiture/façade/charpente) et exemples 100/150 m².",
  },
  {
    slug: "ordre-travaux-renovation",
    h1: "Dans quel ordre faire ses travaux de rénovation",
    title: "Ordre des travaux de rénovation : le planning",
    description:
      "L'ordre des travaux de rénovation étape par étape : démolition, gros œuvre, hors d'eau, hors d'air, finitions. Et les inversions qui coûtent cher.",
    eyebrow: "Guide pratique",
    resume: "Les 9 phases dans l'ordre, ce qui bloque quoi, et les erreurs de séquence qui font tout refaire.",
  },
  {
    slug: "verifier-devis-travaux",
    h1: "Comment lire et vérifier un devis de travaux",
    title: "Vérifier un devis travaux : méthode et prix repères",
    description:
      "Lire un devis de travaux ligne par ligne, repérer un poste surévalué ou absent, comparer deux artisans. Avec des prix repères pour situer chaque ligne.",
    eyebrow: "Guide pratique",
    resume: "Ce que doit contenir un devis, les signaux d'alerte, et des prix repères pour situer chaque ligne.",
  },
  {
    slug: "faire-soi-meme-ou-artisan",
    h1: "Faire ses travaux soi-même : combien on économise vraiment",
    title: "Travaux soi-même ou artisan : combien on économise",
    description:
      "Combien rapporte vraiment l'auto-rénovation ? La part de main-d'œuvre lot par lot, les postes où faire soi-même paie, et ce que l'économie oublie.",
    eyebrow: "Guide pratique",
    resume: "La part de main-d'œuvre lot par lot, où faire soi-même paie vraiment, et ce que l'économie annoncée oublie.",
  },
  {
    slug: "calculer-budget-travaux",
    h1: "Comment calculer un budget travaux : la méthode des quantités",
    title: "Calculer un budget travaux : méthode des quantités",
    description:
      "D'où sortent les quantités d'un devis ? Les règles réelles qui transforment une surface habitable en m² de peinture, de toiture et de façade.",
    eyebrow: "Guide pratique",
    resume: "Comment une surface habitable se transforme en mètres carrés de peinture, de toiture et de façade — les règles, pas des ordres de grandeur.",
  },
  {
    // 07/12/2026 (go de Dani) : Search Console voit déjà « faire un plan 2d », « créer un plan », « réaliser un plan »
    // (positions 48 à 93) sans page faite pour elles. Ce guide y répond et mène au logiciel gratuit.
    slug: "faire-plan-maison",
    h1: "Comment faire le plan de sa maison, pas à pas",
    title: "Faire le plan de sa maison : la méthode pas à pas",
    description:
      "Mesurer, tracer les murs, placer portes et fenêtres, coter et contrôler : la méthode pour faire le plan 2D de ta maison, sur papier ou en ligne.",
    eyebrow: "Guide pratique",
    resume: "Mesurer sans se tromper, tracer, coter et contrôler son plan 2D — sur papier ou avec un logiciel gratuit.",
    sansPrix: true,
  },
];

export function guideBySlug(slug: string): GuideMeta | undefined {
  return GUIDES.find((g) => g.slug === slug);
}
