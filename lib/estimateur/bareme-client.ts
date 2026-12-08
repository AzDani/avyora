"use client";

/**
 * Le barème de prix dans le NAVIGATEUR (27/11/2026, option A validée par Dani) : il n'est plus dans le JavaScript
 * public. Les écrans qui calculent sur place (estimateurs détaillés, fiche projet, budget réel, estimation née d'un
 * plan) le demandent une fois, après connexion, à `GET /api/estimateur/bareme` (compte exigé, journalisé, plafonné),
 * puis l'installent dans le moteur (`installerCatalogues`) : le calcul reste instantané, dans le navigateur.
 *
 * Une seule demande par page chargée : les écrans suivants (navigation dans l'application) le trouvent installé.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { catalogueInstalle, catalogueMasque, ecouterCatalogue, installerCatalogues } from "./catalogue-neuf";
import { BANC } from "./banc-essai";

export type EtatBareme = "pret" | "attente" | "compte" | "erreur";

let enCours: Promise<void> | null = null;
let enCoursStructure: Promise<void> | null = null;

/**
 * Sans compte, sur un estimateur détaillé (08/12/2026) : la STRUCTURE du catalogue, sans aucun prix
 * (`/api/estimateur/structure`). L'écran se dessine, les montants viennent du serveur (aperçu).
 */
function chargerStructure(): Promise<void> {
  if (catalogueInstalle()) return Promise.resolve();
  if (!enCoursStructure) {
    enCoursStructure = fetch("/api/estimateur/structure", { credentials: "same-origin" })
      .then(async (r) => {
        if (!r.ok) throw new Error("erreur");
        const d = (await r.json()) as { reno?: unknown; neuf?: unknown };
        installerCatalogues(d.reno, d.neuf, { masques: true });
      })
      .catch(() => { enCoursStructure = null; throw new Error("erreur"); });
  }
  return enCoursStructure;
}

/** Charge et installe le barème. Rejette avec « compte » sans session, « erreur » sinon (réessayable). Un catalogue
 *  SANS PRIX déjà installé (visiteur devenu connecté sans recharger la page) est remplacé par le vrai. */
export function chargerBareme(): Promise<void> {
  if (catalogueInstalle() && !catalogueMasque()) return Promise.resolve();
  if (!enCours) {
    enCours = fetch("/api/estimateur/bareme", { credentials: "same-origin", cache: "no-store" })
      .then(async (r) => {
        if (r.status === 401) throw new Error("compte");
        if (!r.ok) throw new Error("erreur");
        const d = (await r.json()) as { reno?: unknown; neuf?: unknown };
        installerCatalogues(d.reno, d.neuf);
      })
      .catch((e: unknown) => {
        enCours = null;
        throw new Error(e instanceof Error && e.message === "compte" ? "compte" : "erreur");
      });
  }
  return enCours;
}

/**
 * L'état du barème pour un écran. Pendant le rendu serveur et l'hydratation : « attente » (le serveur ne rend jamais
 * un écran chiffré par ce chemin, le HTML reste identique d'un côté à l'autre) ; puis « pret » dès qu'il est installé.
 */
export function useBareme(opts: { sansCompte?: boolean; anonyme?: boolean } = {}): { etat: EtatBareme; reessayer: () => void; masque: boolean } {
  /* `anonyme` : la page serveur SAIT qu'il n'y a pas de session ; on prend tout de suite la structure sans prix, sans
     demander le barème (pas de 401 inutile dans la console du visiteur). */
  const anonyme = !!opts.anonyme;
  const sansCompte = !!opts.sansCompte || anonyme;
  /* « vide » | « masque » (catalogue sans prix) | « plein » (le barème) : une chaîne, instantané stable. */
  const lire = () => (!catalogueInstalle() ? "vide" : catalogueMasque() ? "masque" : "plein");
  const etatCat = useSyncExternalStore(ecouterCatalogue, lire, () => (BANC.renduServeurComplet && catalogueInstalle() ? "plein" : "vide"));
  const pret = etatCat === "plein" || (sansCompte && etatCat === "masque");
  const [echec, setEchec] = useState<"compte" | "erreur" | null>(null);
  const [essai, setEssai] = useState(0);
  useEffect(() => {
    if (pret) return;
    let vivant = true;
    (anonyme ? chargerStructure() : chargerBareme())
      .catch((e: Error) => {
        // Sans compte, un écran qui l'accepte (estimateurs détaillés) prend la structure sans prix.
        if (e.message === "compte" && sansCompte) return chargerStructure();
        throw e;
      })
      .catch((e: Error) => { if (vivant) setEchec(e.message === "compte" ? "compte" : "erreur"); });
    return () => { vivant = false; };
  }, [pret, essai, sansCompte, anonyme]);
  return {
    etat: pret ? "pret" : echec ?? "attente",
    reessayer: () => { setEchec(null); setEssai((n) => n + 1); },
    masque: pret && etatCat === "masque",
  };
}

/** Le catalogue installé est-il sans prix (visiteur sans compte) ? Pour les écrans enfants d'`AvecBareme`. */
export function usePrixMasques(): boolean {
  return useSyncExternalStore(ecouterCatalogue, catalogueMasque, () => false);
}
