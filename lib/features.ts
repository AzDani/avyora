/**
 * Interrupteurs de fonctionnalités — SOURCE DE VÉRITÉ UNIQUE.
 *
 * Objectif MVP : ne vendre QUE l'estimateur. Tout le reste (chantier, analyse de devis,
 * rentabilité, documents, artisans, plateforme complète) est déjà construit mais MASQUÉ.
 * Pour réactiver une fonction plus tard : passer son flag à `true` (rien n'a été supprimé).
 *
 * Le masquage se fait à 3 endroits (menu, accueil, fiche projet) + redirection des routes
 * cachées vers l'accueil. On ne rend pas le code, on ne le supprime pas → réversible, sans risque.
 */
export const FEATURES = {
  estimateur: true, // le produit vendu
  projets: true, // liste + sauvegarde des estimations
  artisans: false,
  chantier: false,
  devis: false, // analyse de devis
  rentabilite: false,
  documents: false,
  plateforme: false, // grille marketing des 10 modules sur l'accueil
  /**
   * Construction neuve (estimation d'une maison à construire) — lancée le 11/10/2026.
   * Allumée partout. Pour l'éteindre en urgence sans toucher au code : NEXT_PUBLIC_FEATURE_NEUF=0
   * dans les variables de Vercel, puis redéployer. Éteinte, le neuf disparaît : ses pages renvoient
   * `notFound()`, aucun point d'entrée n'est affiché, `/projets/nouveau` redevient l'écran de la
   * rénovation sans pré-page « Quel est ton projet ? ». Mais ce n'est PLUS un retour au site d'avant
   * le neuf : depuis la revue réno / neuf (docs/construction-neuve/revue-reno-neuf.md), des chantiers
   * changent aussi la rénovation quel que soit l'interrupteur (« Je le fais » et ses étiquettes dans
   * les lignes, liens qui portent `?nature=reno`, mesure par nature…). Revenir au site d'avant passe
   * par le redéploiement d'une version antérieure.
   */
  neuf: process.env.NEXT_PUBLIC_FEATURE_NEUF !== "0",
  /** Éditeur de plan en ligne (« Mes plans »). En ligne depuis le 12/10/2026 (C11) : NEXT_PUBLIC_FEATURE_PLANS=0
   *  l'éteint d'urgence sans toucher au code (au build : la variable est lue à la compilation). */
  plans: process.env.NEXT_PUBLIC_FEATURE_PLANS !== "0",
  /**
   * Le « Projet rénovation » de l'éditeur de plan (Avant travaux, Travaux, Après travaux, budget chiffré, estimation
   * détaillée depuis le plan). MIS DE CÔTÉ le 04/12/2026 (décision de Dani) : pas assez abouti, il peut induire en erreur.
   * Le site ne propose plus que le plan simple (« Plan final »). ÉTEINT par défaut : NEXT_PUBLIC_FEATURE_PLAN_RENOVATION=1
   * dans Vercel (lue au build : redéployer) le rallume tel qu'il était. Éteint : l'éditeur reçoit window.AVYORA_RENO=false
   * (lib/editeur/heberger.ts) et ne crée que des Plans finals ; l'écran de choix, « Tes plans », la vitrine et la page
   * Tarifs n'en parlent plus. Rien n'est supprimé : une rénovation déjà enregistrée s'ouvre telle quelle, et la vue admin
   * les lit toujours.
   */
  planRenovation: process.env.NEXT_PUBLIC_FEATURE_PLAN_RENOVATION === "1",
  /**
   * Bouton « Continuer avec Google » sur /inscription et /connexion (B2). ÉTEINT par défaut : il ne s'allume qu'avec
   * NEXT_PUBLIC_AUTH_GOOGLE=1 dans Vercel (lue au build : redéployer), une fois Google activé dans Supabase
   * (Authentication → Providers → Google). Allumé avant, le clic finirait sur une erreur de Supabase.
   */
  authGoogle: process.env.NEXT_PUBLIC_AUTH_GOOGLE === "1",
} as const;

/**
 * La fiche projet se limite au résultat d'estimation tant qu'aucune fonction « atelier »
 * (chantier / devis / rentabilité / documents) n'est active.
 */
export const FICHE_PROJET_SIMPLE =
  !(FEATURES.chantier || FEATURES.devis || FEATURES.rentabilite || FEATURES.documents);
