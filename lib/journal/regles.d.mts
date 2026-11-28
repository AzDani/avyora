/** Types des règles du journal des agents (regles.mjs, partagé par le site et le script du Mac). */
export type AgentJournal = "prospection" | "seo" | "reseaux";
export type EtatLigne = "critique" | "attention" | "bon" | "vide";
export type LigneJournal = [string, EtatLigne];
export type EntreeAEcrire = { agent: AgentJournal; jour: string; resume: string; faits: LigneJournal[]; chiffres: Record<string, string | number>; attend: LigneJournal[]; prochaine: string | null };
export type EntreeJournal = EntreeAEcrire & { le: string };

export declare const AGENTS_JOURNAL: AgentJournal[];
export declare const ETATS_LIGNE: EtatLigne[];
export declare const LIMITES: { resume: number; texte: number; lignes: number; chiffres: number; libelle: number; valeur: number; prochaine: number };
export declare function jourParis(t?: Date): string;
export declare function validerEntree(o: unknown, maintenant?: Date): { entree: EntreeAEcrire; erreurs?: undefined } | { erreurs: string[]; entree?: undefined };
export declare function lireEntree(l: unknown): EntreeJournal | null;
export declare function bilanSemaine(entrees: EntreeJournal[], agent: AgentJournal): [string, string][];
