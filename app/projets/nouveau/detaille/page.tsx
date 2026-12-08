import { redirect } from "next/navigation";
import Estimateur from "@/components/Estimateur";
import { getUser, estPro } from "@/lib/auth";
import { betaActive } from "@/lib/beta";
import { getLocale } from "@/lib/i18n/server";
import { META_EN, metaSelonLangue } from "@/lib/i18n/meta";
import { dictDetail } from "@/lib/i18n/detail";

// noindex : cette page est gatée (redirection vers /connexion ou /tarifs), mais la redirection
// intervient après le début du streaming — un crawler reçoit donc un 200 avec une coquille vide,
// ce que Google interprète comme un soft 404. Aucune demande de recherche ne la vise de toute façon.
/** Sans titre propre : celui du layout en français ; traduit pour un visiteur qui a choisi EN (lib/i18n/meta.ts). */
export async function generateMetadata() {
  return metaSelonLangue(await getLocale(), { robots: { index: false, follow: false } }, META_EN.defaut);
}
export const dynamic = "force-dynamic";

// Estimation détaillée (poste par poste) — réservée aux abonnés Pro.
// Destination d'un visiteur qui clique « Détail poste par poste — Pro ».
//
// AVANT : un visiteur anonyme était envoyé sur /connexion, c'est-à-dire qu'on lui demandait de se
// connecter à un compte qu'il n'a pas — puis, une fois créé, il découvrait la page de tarifs.
// Deux murs d'affilée, sans prévenir, au point du parcours où l'on perd le plus de monde.
//
// MAINTENANT : un anonyme va directement sur /tarifs, qui explique l'offre ET propose à la fois de
// créer un compte et de se connecter. Un seul mur, et c'est le mur honnête — le bouton annonce
// désormais « Pro », donc personne n'y arrive par surprise.
//
// BÊTA GRATUITE (lib/beta.ts) : tout connecté est Pro ; un anonyme va créer son compte gratuit, et
// revient ICI une fois son adresse confirmée (le lien de l'e-mail le ramène à `next`).
//
// 08/12/2026 (décision de Dani) : pendant la bêta, le détaillé s'OUVRE SANS COMPTE. Le visiteur remplit tout, voit une
// fourchette arrondie et ses grands postes (calculés par le serveur, aucun prix de ligne), et le compte gratuit se
// demande à l'enregistrement (brouillon + réclamation, comme avant). Hors bêta : la garde d'avant.
export default async function NouveauProjetDetaille() {
  const user = await getUser();
  if (!user && !betaActive()) redirect("/tarifs");
  if (user && !estPro(user)) redirect("/tarifs");
  const t = dictDetail(await getLocale()).page;

  return (
    <div className="space-y-6">
      <header className="animate-rise">
        <p className="eyebrow">{t.eyebrow}</p>
        <h1 className="mt-1.5 text-3xl font-semibold tracking-tight text-ink">{t.titre}</h1>
        <p className="mt-1.5 text-[15px] text-muted">{t.sous}</p>
      </header>
      <Estimateur anonyme={!user} />
    </div>
  );
}
