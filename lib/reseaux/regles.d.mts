/** Types des règles de l'Agent Réseaux (regles.mjs, partagé par le site et le script du Mac). */
export type TypeContenu = "episode" | "extrait" | "publication" | "carrousel" | "reponse";
export type Plateforme = "youtube" | "youtube_shorts" | "tiktok" | "instagram_reel" | "instagram_post" | "linkedin";
export type StatutContenu = "a_tourner" | "a_monter" | "pret" | "publie" | "abandonne";
export type CleStat = "vues" | "duree_moyenne_s" | "retention_pct" | "likes" | "commentaires" | "partages" | "enregistrements" | "abonnes_gagnes" | "clics_lien";
export type StatsPlateforme = Partial<Record<CleStat, number>> & { releve_le?: string };
export type StatsContenu = Partial<Record<Plateforme, StatsPlateforme>>;

/** Un contenu à importer : seulement les champs donnés (cle, type, titre toujours). */
export type ContenuImport = {
  cle: string; type: TypeContenu; titre: string; episode?: string | null; corps?: string | null; plateformes?: Plateforme[];
  prevu_le?: string | null; heure?: string | null; fichier?: string | null; legende?: string | null; hashtags?: string | null;
  commentaire_epingle?: string | null; titres_youtube?: string[]; statut?: StatutContenu; ordre?: number | null; lien?: string | null;
};
/** Un contenu lu en base, propre. */
export type Contenu = {
  cle: string; type: TypeContenu; titre: string; episode: string | null; corps: string | null; plateformes: Plateforme[];
  prevu_le: string | null; heure: string | null; fichier: string | null; legende: string | null; hashtags: string | null;
  commentaire_epingle: string | null; titres_youtube: string[]; statut: StatutContenu; publie_le: string | null;
  stats: StatsContenu; ordre: number | null; lien: string | null;
};
export type Existant = { type: TypeContenu; statut: StatutContenu; publie_le: string | null };
export type EpisodeEtExtraits = { episode: Contenu; extraits: Contenu[] };
export type Organisation = {
  aTourner: EpisodeEtExtraits | null;
  suivants: Contenu[];
  auMontage: EpisodeEtExtraits[];
  semaine: (Contenu & { enRetard: boolean })[];
  prets: Contenu[];
  publies: Contenu[];
  reponses: Contenu[];
};

export declare const TYPES: TypeContenu[];
export declare const PLATEFORMES: Plateforme[];
export declare const STATUTS: StatutContenu[];
export declare const STATS: CleStat[];
export declare const NOMS_TYPES: Record<TypeContenu, string>;
export declare const NOMS_PLATEFORMES: Record<Plateforme, string>;
export declare const NOMS_STATUTS: Record<StatutContenu, string>;
export declare const NOMS_STATS: Record<CleStat, string>;
export declare const LIMITES: { cle: number; titre: number; corps: number; legende: number; hashtags: number; commentaire: number; titreYoutube: number; titresYoutube: number; fichier: number; heure: number; ordre: number; import: number; lien: number };
export declare const CHAMPS: string[];
export declare function estCle(v: unknown): v is string;
export declare function estStatut(v: unknown): v is StatutContenu;
export declare function estType(v: unknown): v is TypeContenu;
export declare function estPlateforme(v: unknown): v is Plateforme;
export declare function estLien(v: unknown): v is string;
export declare function estJour(v: unknown): boolean;
export declare function statutParDefaut(type: TypeContenu): StatutContenu;
export declare function validerContenu(o: unknown): { contenu: ContenuImport; erreurs?: undefined } | { erreurs: string[]; contenu?: undefined };
export declare function clesParentes(donnees: unknown): string[];
export declare function validerImport(donnees: unknown, connus?: Record<string, string> | null):
  | { contenus: ContenuImport[]; parentsHorsFichier: string[]; erreurs?: undefined }
  | { erreurs: string[]; contenus?: undefined; parentsHorsFichier?: undefined };
export declare function ligneImport(existant: Existant | null, c: ContenuImport, maintenant?: Date):
  | { action: "creer" | "maj"; ligne: Record<string, unknown>; erreur?: undefined }
  | { erreur: string; action?: undefined; ligne?: undefined };
export declare function marquage(existant: { statut: string; publie_le: string | null } | null, statut: unknown, maintenant?: Date):
  | { maj: { statut: StatutContenu; maj_le: string; publie_le?: string | null }; erreur?: undefined }
  | { erreur: string; maj?: undefined };
export declare function peutMarquerPublie(statut: string): boolean;
export declare function validerStats(o: unknown, maintenant?: Date): { stats: StatsContenu; erreurs?: undefined } | { erreurs: string[]; stats?: undefined };
export declare function fusionnerStats(ancien: unknown, nouveau: StatsContenu): StatsContenu;
export declare function lireStats(v: unknown): StatsContenu;
export declare function lireContenu(l: unknown): Contenu | null;
export declare function organiser(contenus: Contenu[], maintenant?: Date): Organisation;
