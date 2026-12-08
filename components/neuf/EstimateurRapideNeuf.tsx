"use client";

/**
 * Estimation RAPIDE d'une construction neuve : 4 questions, numérotées comme celles de la rénovation
 * (1 la maison, 2 la finition, 3 qui réalise, 4 garage et eaux usées) → `presetNeuf` → MÊME moteur que
 * le détaillé (`buildDevis(catalogueDe(ctx), ctx, sel)`).
 *
 * Aligné sur le rapide de la rénovation (N13) : la 1re question commence par le type de maison
 * (plain-pied / à étage), finition et « qui réalise » ont les titres, noms et accroches de la
 * rénovation (seule la description parle du neuf), la fourchette est le gros chiffre (barre live) et
 * le bilan est replié sous les questions. Sa répartition par phase suit la règle commune de l'aperçu
 * (D9) : réelle pour un compte qui a les droits, factice et floutée sinon.
 *
 * Recopie la MÉCANIQUE d'`EstimateurRapide` (rénovation) sans en importer la logique : drapeau
 * « a répondu », estimation réelle (saisie valide + total > 0 + code postal), conversion différée
 * de 1,8 s, « Affiner » par le brouillon, 401 → brouillon puis drapeau puis /inscription. Le
 * brouillon a sa propre clé (`avyora-neuf-v1`) et le drapeau sa propre valeur (`"neuf"`) : la
 * rénovation ne relit jamais un brouillon neuf.
 *
 * Deux usages : la page publique `/estimation-construction-maison`, et l'édition gratuite d'un
 * projet neuf (`edit`, PATCH au lieu de POST). `base` est une maison déjà décrite : un projet
 * DÉTAILLÉ rouvert en gratuit (sa description est une vraie saisie) ou une maison venue d'un plan.
 * Un projet RAPIDE rouvert n'a PAS de base : sa maison se déduit de ses 5 réponses, sinon les
 * chambres et salles d'eau déduites de l'ancienne surface survivraient à un changement de surface.
 *
 * Lien d'un Plan final (C7) : sur la page publique, un fragment `#plan=<base64url>` est lu au
 * montage. L'URL est nettoyée D'ABORD (`history.replaceState`), puis le fragment est décodé, validé
 * et traduit dans `lib/estimateur/plan-neuf.ts` (chargé à la demande : zod n'entre dans le bundle
 * que si un plan arrive). Le fragment ne part jamais au serveur ni dans un événement : la mesure
 * `neuf_depuis_plan` ne porte que `ok`, `niveaux` et une tranche de surface. La maison du plan
 * devient la `base` ; chaque valeur reprise porte un badge tant qu'elle n'est pas changée.
 *
 * « Mes plans » (C6, interrupteur allumé) : le lien porte aussi `&pid=` (plan du compte) ou `&pl=`
 * (plan de l'appareil), lus par `contexteNeuf`. Ils n'entrent dans l'origine QUE si le plan du fragment
 * est appliqué, et seulement pour le plan lu au montage : un `pid` sans `#plan=` ne relie rien. L'URL
 * nettoyée les retire aussi.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
// Ni moteur ni catalogue dans le bundle de cette page (27/11/2026) : le chiffrage se fait côté serveur
// (`POST /api/estimateur/rapide`, lib/estimateur/rapide-serveur.ts). Ici, des constantes et des types seulement.
import type { Finition } from "@/lib/estimateur/core";
import type { QuiRealise } from "@/lib/estimateur/rapide-constantes";
import type { MaisonNeuve, Niveaux } from "@/lib/estimateur/neuf";
import { regionCoef } from "@/lib/estimateur/region";
import { BORNES_NEUF } from "@/lib/estimateur/bornes-neuf";
import type { SortieRapideNeuf } from "@/lib/estimateur/rapide-serveur";
import { useCalculRapide } from "@/components/estimateur/useCalculRapide";
import {
  brouillonRapideNeuf, corpsProjetNeuf, lireReponsesRapideNeuf, CLE_BROUILLON_NEUF, CLE_AFFINER_NEUF, CLE_RETOUR_NEUF,
  CLE_RECLAMATION_NEUF, type ReponsesRapideNeuf, type OrigineNeuf,
} from "@/lib/estimateur/brouillon-neuf";
import type { InitialNeuf } from "@/lib/neuf-contexte";
import { marquerReprisePlan } from "@/lib/plans/origine";
import type { MaisonDuPlan, RefusPlan } from "@/lib/estimateur/plan-neuf";
import { FEATURES } from "@/lib/features";
import { suivre } from "@/lib/track";
import { conversionEstimation } from "@/lib/gtag";
import { useT, useLocale } from "@/components/i18n/LangProvider";
import { dictCompteEstimation } from "@/lib/i18n/compte-estimation";
import { FourchetteApercu, GrandsPostes } from "@/components/estimateur/Apercu";
import { dictNeuf } from "@/lib/i18n/neuf";
import Stepper from "@/components/Stepper";
import { CountUpNf as CountUp } from "@/components/estimateur/CountUp";
import { RAPIDE_CSS } from "@/components/estimateur/rapide-styles";
import BilanRapideNeuf from "./BilanRapideNeuf";
import { NEUF_CSS } from "./neuf-styles";
import { mesurerPlan, mesureEstimationNeuf } from "@/lib/plans/mesure";
import { lienInscriptionBeta } from "@/lib/beta";
import { euroApres, euroAvant, signePct } from "@/lib/i18n/nombres";
import VisiteGuidee, { type EtapeVisite } from "@/components/visite/VisiteGuidee";
import { dictVisite } from "@/lib/i18n/visite";

const FINITIONS: { v: Finition; lvl: number }[] = [
  { v: "eco", lvl: 1 },
  { v: "standard", lvl: 2 },
  { v: "premium", lvl: 3 },
];
const QUIS: { v: QuiRealise; lvl: number }[] = [
  { v: "pros", lvl: 1 },
  { v: "partie", lvl: 2 },
  { v: "max", lvl: 3 },
];
const CP = /^\d{5}$/;

export type EditNeuf = { projectId: string };

/** La recherche de l'URL, sans `pid` ni `pl` quand « Mes plans » est allumé (sinon telle quelle). */
function rechercheNettoyee(): string {
  const q = window.location.search;
  if (!FEATURES.plans || !q) return q;
  const p = new URLSearchParams(q);
  if (!p.has("pid") && !p.has("pl")) return q;
  p.delete("pid");
  p.delete("pl");
  const r = p.toString();
  return r ? `?${r}` : "";
}

export default function EstimateurRapideNeuf({
  isPro = false,
  beta = false,
  connecte = true,
  initial,
  edit,
  base,
  initialR,
  origine,
  avertDetaille = false,
  statuts,
}: {
  isPro?: boolean;
  /**
   * Bêta gratuite en cours (lib/beta.ts, décidé par la page, côté serveur). Un non-Pro est alors un anonyme :
   * « Affiner ma maison » et « Enregistrer » l'envoient créer son compte gratuit, pas payer.
   */
  beta?: boolean;
  /**
   * Le visiteur a-t-il une session (décidé par la page, côté serveur) ? Un anonyme qui enregistre va droit
   * à l'inscription, son brouillon rangé, sans requête vouée au 401 (revue du 12/11/2026, n° 70). Absent :
   * connecté (l'édition d'un projet), la réponse 401 de l'API restant le filet d'une session expirée.
   */
  connecte?: boolean;
  /** Contexte venu de l'URL de la page publique (déjà validé côté serveur). */
  initial?: InitialNeuf;
  /** Édition d'un projet EXISTANT (PATCH). Ne se mélange pas avec `initial`. */
  edit?: EditNeuf;
  /** Maison déjà décrite (détaillé rouvert en gratuit, plan) : défauts des questions. */
  base?: Partial<MaisonNeuve>;
  /** Réponses d'un projet rouvert. */
  initialR?: Partial<ReponsesRapideNeuf>;
  origine?: OrigineNeuf;
  /** Projet détaillé rouvert en gratuit : on prévient que ses réglages poste par poste seront remplacés. */
  avertDetaille?: boolean;
  /** Suivi de chantier du projet rouvert : gardé à l'enregistrement (le PATCH remplace toutes les réponses). */
  statuts?: Record<string, number>;
}) {
  const router = useRouter();
  const T = useT();
  const locale = useLocale();
  /** Sans compte, le résultat se voit après l'inscription (26/11/2026) : le chiffre est caché, les réponses gardées. */
  const verrouCompte = !connecte && !edit;
  const tc = dictCompteEstimation(locale);
  // Bêta : les libellés « Pro » prennent ceux de la bêta (mêmes clés, pour le rendu ci-dessous).
  const s = beta ? { ...dictNeuf(locale).saisie, introGratuit: T.beta.introNeuf, affinerPro: T.beta.affinerNeuf } : dictNeuf(locale).saisie;
  const rn = dictNeuf(locale).rapide;
  /* Finition et « qui réalise » : titres, noms et accroches communs aux deux rapides (`dict().rapide`, N13) ;
     le neuf ne remplace que la description, et l'accroche de la carte Éco (« Budget maîtrisé » : décision
     de Dani du 18/10, « Locatif » ne parle qu'à la rénovation). */
  const carteFin = (v: Finition) => ({
    ...T.rapide.finitions[v], eye: s.finitions[v]?.eye ?? T.rapide.finitions[v].eye, desc: s.finitions[v]?.desc ?? T.rapide.finitions[v].desc,
  });
  const carteQui = (v: QuiRealise) => ({ ...T.rapide.quis[v], desc: s.quis[v]?.desc ?? T.rapide.quis[v].desc });
  const versInscription = beta && !isPro;
  const nf = locale === "en" ? "en-US" : "fr-FR";
  /** Après le prix au m² d'une carte : « … € / m² » en français, « €…/m² » en anglais (lib/i18n/nombres.ts). */
  const parM2 = locale === "en" ? "/m²" : " / m²";

  const [R, setR] = useState<ReponsesRapideNeuf>(() => ({
    surface: initialR?.surface ?? (!edit ? initial?.surface : undefined) ?? 100,
    niveaux: initialR?.niveaux ?? (!edit ? initial?.niveaux : undefined) ?? "pp",
    codePostal: initialR?.codePostal ?? (!edit ? initial?.cp : undefined) ?? "",
    finition: initialR?.finition ?? "standard",
    qui: initialR?.qui ?? "pros",
    garage: initialR?.garage ?? false,
    // Sans réponse, `presetNeuf` garde l'assainissement de la base (une micro-station décrite).
    assainissement: initialR ? initialR.assainissement : "collectif",
  }));
  /**
   * Le visiteur a-t-il RÉPONDU quelque chose ? Même règle que le rapide rénovation : tant que non,
   * aucun chiffre pour une maison que personne n'a décrite, et surtout aucune conversion. Un
   * contexte venu de l'URL ne compte pas. Un projet rouvert en édition, lui, a déjà été décrit :
   * on l'affiche d'emblée, mais la conversion attend une vraie action.
   */
  const [agi, setAgi] = useState(false);
  /** Retour de /tarifs (gratuit qui a cliqué le détail Pro) : ses réponses reviennent, et le chiffre
   *  s'affiche, mais ce n'est pas une nouvelle action (aucune mesure, aucune conversion). */
  const [retour, setRetour] = useState<{ base?: Partial<MaisonNeuve> } | null>(null);
  /** Lien prérempli (`?surface=` ou `?niveaux=`, une page de prix, une campagne) : la maison y est décrite,
   *  son chiffre s'affiche d'emblée (revue du 12/11/2026, n° 74). Ce n'est pas une action pour autant :
   *  ni mesure ni conversion avant une vraie réponse (`agi`). Un code postal seul ne décrit pas la maison. */
  const prerempli = !edit && (initial?.surface != null || initial?.niveaux != null);
  const affiche = agi || !!edit || !!retour || prerempli;
  const [saving, setSaving] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  /** Le champ en faute (« Enregistrer » sans code postal ou surface) : marqué et focalisé. */
  const [champErr, setChampErr] = useState<"cp" | "surface" | null>(null);
  /** Surface tapée hors des bornes du rapide : ramenée à la borne, avec un message sous le champ (n° 72). */
  const [surfaceHors, setSurfaceHors] = useState<"min" | "max" | null>(null);
  const signaler = (champ: "cp" | "surface", msg: string) => {
    setErreur(msg); setChampErr(champ);
    const el = document.getElementById(champ === "cp" ? "neuf-cp" : "neuf-surface");
    if (el) { el.scrollIntoView({ block: "center", behavior: "smooth" }); el.focus({ preventScroll: true }); }
  };

  /* ── Lien d'un Plan final ── */
  const [plan, setPlan] = useState<MaisonDuPlan | null>(null);
  const [refusPlan, setRefusPlan] = useState<RefusPlan | null>(null);
  const planLu = useRef(false);
  const planRange = useRef(false);
  /** Un plan a été appliqué au formulaire (et n'a pas été retiré depuis). */
  const planApplique = useRef(false);
  /** Le plan (compte ou appareil) d'où vient le lien, pour l'estimation reliée (C6). */
  const [lienPlan, setLienPlan] = useState<Pick<OrigineNeuf, "planId" | "planLocal">>({});
  /** `pid` / `pl` ne valent que pour le fragment lu au montage, pas pour un lien collé ensuite. */
  const liensConsommes = useRef(false);
  /** Un lien de plan (`#plan=`) est arrivé : le formulaire va se remplir, la visite ne s'invite pas (bouton seul). Posé
   *  avant le décodage (asynchrone), dans le même rendu que la lecture de la mémoire de la visite : aucun clignotement. */
  const [lienPlanRecu, setLienPlanRecu] = useState(false);
  useEffect(() => {
    if (edit) return;
    function lireFragment() {
      let h = "";
      try { h = window.location.hash; } catch { /* noop */ }
      if (!h.startsWith("#plan=")) return;
      setLienPlanRecu(true);
      // L'URL est nettoyée AVANT toute lecture : ni l'historique, ni un partage, ni une mesure ne la voient.
      try { window.history.replaceState(null, "", window.location.pathname + rechercheNettoyee()); } catch { /* noop */ }
      const fragment = h.slice(6);
      const liens: Pick<OrigineNeuf, "planId" | "planLocal"> = liensConsommes.current ? {} : {
        ...(initial?.planId ? { planId: initial.planId } : {}),
        ...(initial?.planLocal ? { planLocal: initial.planLocal } : {}),
      };
      liensConsommes.current = true;
      import("@/lib/estimateur/plan-neuf").then(({ lirePlanNeuf, trancheSurface }) => {
        const r = lirePlanNeuf(fragment);
        if (r.refus) {
          // Un lien refusé APRÈS un plan déjà appliqué (même onglet) : le message dit « décris ta
          // maison ici », le formulaire doit donc redevenir vierge. On remet les valeurs du montage
          // (surface, niveaux, garage, code postal), on retire la maison du plan (base) et son
          // brouillon, et on attend une nouvelle action avant d'afficher un chiffre.
          if (planApplique.current) {
            planApplique.current = false;
            setAgi(false);
            setR((p) => ({
              ...p,
              surface: initial?.surface ?? 100,
              niveaux: initial?.niveaux ?? "pp",
              garage: false,
              codePostal: initial?.cp ?? "",
              finition: "standard",
            }));
            try { localStorage.removeItem(CLE_BROUILLON_NEUF); } catch { /* noop */ }
          }
          setPlan(null);
          setLienPlan({});
          setRefusPlan(r.refus);
          suivre("neuf_depuis_plan", { ok: false, niveaux: null, tranche_surface: null });
          return;
        }
        const m = r.maison;
        planRange.current = false;   // nouvelle maison : rangée au prochain rendu
        planApplique.current = true;
        setRefusPlan(null);
        setPlan(r);
        setLienPlan(liens);
        setAgi(true);
        setR((p) => ({
          ...p,
          surface: m.surface ?? p.surface,
          niveaux: m.niveaux ?? p.niveaux,
          garage: (m.garage ?? 0) > 0,
          codePostal: m.codePostal ?? p.codePostal,
          finition: r.finition ?? p.finition,
        }));
        suivre("neuf_depuis_plan", { ok: true, niveaux: m.niveaux ?? null, tranche_surface: trancheSurface(m.surface ?? 0) });
      }).catch(() => setRefusPlan("illisible"));
    }
    // Une seule lecture au montage (le double montage du mode strict ne relit rien), puis à chaque
    // nouveau lien collé dans le même onglet (seul le fragment change : pas de rechargement).
    if (!planLu.current) {
      planLu.current = true;
      // Retour de /tarifs dans le même onglet : les réponses d'avant le clic, sauf si un nouveau plan arrive.
      try {
        const raw = sessionStorage.getItem(CLE_RETOUR_NEUF);
        if (raw) {
          sessionStorage.removeItem(CLE_RETOUR_NEUF);
          const d = JSON.parse(raw) as { R?: unknown; base?: Partial<MaisonNeuve> };
          const rr = lireReponsesRapideNeuf(d?.R);
          if (rr && !window.location.hash.startsWith("#plan=")) {
            setR(rr);
            setRetour({ base: d.base && typeof d.base === "object" ? d.base : undefined });
          }
        }
      } catch { /* stockage illisible : formulaire vierge */ }
      lireFragment();
    }
    window.addEventListener("hashchange", lireFragment);
    return () => window.removeEventListener("hashchange", lireFragment);
    // `initial` vient du serveur et ne change pas pendant la vie de la page.
  }, [edit]);
  const baseEff = base ?? plan?.maison ?? retour?.base;
  // Le chiffrage, côté serveur (27/11/2026) : les réponses et la maison décrite partent, le preset {ctx, sel} (postes et
  // quantités, sans prix) et ce que l'écran affiche reviennent. Sans compte : aucun montant (26/11/2026).
  const calcul = useCalculRapide<SortieRapideNeuf>({ nature: "neuf", R, base: baseEff, locale }, { compte: connecte || !!edit, pro: isPro });
  const res = calcul.res;
  /** La maison du plan telle qu'elle est CHIFFRÉE (au moins une salle de bain et un WC) : le résumé dit vrai. */
  const planChiffre = plan ? res?.resumeBase ?? null : null;
  const origineEff: OrigineNeuf | undefined = origine ?? (plan ? { source: "plan", contrat: plan.contrat, ...lienPlan } : undefined);

  const maj = (patch: Partial<ReponsesRapideNeuf>) => {
    setAgi(true); setR((r) => ({ ...r, ...patch }));
    if (champErr && ((champErr === "cp" && "codePostal" in patch) || (champErr === "surface" && "surface" in patch))) { setChampErr(null); setErreur(null); }
  };

  const preset = res?.preset ?? null;
  const montants = res?.montants ?? null;
  const tot = { ttc: montants?.ttc ?? 0 };
  const surface = preset?.ctx.surface || 0;
  const valid = affiche && R.surface >= 30;
  /** Les montants de la barre : une saisie valide ET leur réponse arrivée (sinon « — », jamais un total nul). */
  const chiffre = valid && !!montants;
  /** Sans compte (08/12/2026) : la fourchette arrondie et les grands postes, calculés par le serveur. */
  const apercu = res?.apercu ?? null;
  const apercuVu = valid && !!apercu;
  const lo = Math.round((tot.ttc * 0.85) / 100) * 100;
  const hi = Math.round((tot.ttc * 1.15) / 100) * 100;
  const m2 = chiffre && surface > 0 ? Math.round(tot.ttc / surface) : 0;
  const src = initial?.src ?? (plan ? "plan" : "direct");

  /** Estimation RÉELLE : une action, une saisie valide, un total non nul et un code postal. */
  const estimationReelle = agi && valid && calcul.aJour && !!res?.positif && CP.test(R.codePostal);
  const convFired = useRef(false);
  useEffect(() => {
    if (convFired.current || !estimationReelle) return;
    const id = window.setTimeout(() => {
      convFired.current = true;
      suivre("estimation_terminee", { action: "affichee", type: "neuf", nature: "neuf", src });
      conversionEstimation("neuf");
    }, 1800);
    return () => window.clearTimeout(id);
  }, [estimationReelle, src]);

  // Aperçus €/m² des cartes : la même maison, une seule réponse changée, chiffrée côté serveur (vides sans compte).
  const m2ByFin: Partial<Record<Finition, number>> = montants?.m2ByFin ?? {};
  const m2ByQui: Partial<Record<QuiRealise, number>> = montants?.m2ByQui ?? {};
  // Surface du garage « oui » : celle de la maison décrite, sinon celle que le moteur met par défaut.
  const garageM2 = res?.garageM2 ?? 0;

  const reg = regionCoef(R.codePostal);
  const regDelta = Math.round((reg.mo - 1) * 100);
  const zoneLbl = T.rapide.zones[reg.zone] ?? reg.zone;
  // « +10 % MO » / « +4% labor », comme la rénovation (F1).
  const regLabel = R.codePostal.length >= 2 ? `${zoneLbl}${regDelta ? ` · ${regDelta > 0 ? "+" : ""}${regDelta}${signePct(locale)} ${T.rapide.moSuffix}` : ""}` : "";

  // Le bouton du cadenas du bilan (mémoïsé) appelle toujours la version courante d'« Affiner ».
  const affinerRef = useRef<() => void>(() => {});
  affinerRef.current = affiner;
  /* Le bilan, replié sous les questions (N13). Sa répartition par phase : réelle pour un compte qui a les
     droits (abonné, inscrit pendant la bêta), sinon factice et floutée, avec le chemin vers le détail (D9). */
  // Ses chiffres viennent du serveur, avec un compte seulement (sans compte : ni bilan, ni montant).
  const chiffresBilan = res?.bilan ?? null;
  const bilan = useMemo(
    () => (valid && chiffresBilan ? (
      <BilanRapideNeuf b={chiffresBilan} locale={locale} beta={beta}
        ctaVerrou={<button type="button" className="cta-v" onClick={() => affinerRef.current()}>{versInscription ? T.beta.creerCompteFleche : rn.passPro}</button>} />
    ) : null),
    [valid, chiffresBilan, locale, beta, versInscription, T, rn],
  );

  /**
   * Visite guidée (bulles ancrées aux `data-visite` ci-dessous) : la maison, surface et code postal du terrain,
   * finition, qui construit, garage et eaux usées, la barre (toujours affichée : collante avec un chiffre, à sa place
   * sans), puis ses boutons. Formulaire arrivé rempli (projet rouvert, réponses rendues au retour de /tarifs, lien
   * prérempli d'une page de prix, code postal dans l'URL, plan) : pas d'invitation, le bouton seulement.
   */
  const etapesVisite = useMemo<EtapeVisite[]>(() => {
    const tv = dictVisite(locale).rapideNeuf;
    return [
      { id: "maison", cible: ["neuf-maison-titre", "neuf-maison"], ...tv.maison },
      { id: "champs", cible: "neuf-champs", ...tv.champs },
      { id: "finition", cible: "neuf-finition", ...tv.finition },
      { id: "qui", cible: "neuf-qui", ...tv.qui },
      { id: "options", cible: "neuf-options", ...tv.options },
      { id: "budget", cible: "neuf-budget", place: ["haut"], ...tv.budget },
      { id: "suite", cible: "neuf-actions", place: ["haut"], ...tv.suite },
    ];
  }, [locale]);
  const formulaireRempli = !!edit || !!retour || prerempli || !!initial?.cp || lienPlanRecu || !!plan || !!base;

  const niveauxOpts: Niveaux[] = ["pp", "etage", ...(baseEff?.niveaux === "combles" ? (["combles"] as Niveaux[]) : [])];
  const eauxOpts: ("collectif" | "fosse" | "micro")[] = ["collectif", "fosse", ...(baseEff?.assainissement === "micro" ? (["micro"] as const) : [])];
  const eauxActif = R.assainissement ?? (baseEff?.assainissement === "micro" ? "micro" : "collectif");

  /** Le brouillon, avec le preset des réponses COURANTES (attendu du serveur s'il est en route). */
  const brouillon = async () => {
    const { preset: p } = await calcul.attendre();
    return brouillonRapideNeuf({ R, ctx: p.ctx, sel: p.sel, base: baseEff, origine: origineEff, statuts: edit ? statuts : undefined });
  };
  async function saveDraft() {
    try { localStorage.setItem(CLE_BROUILLON_NEUF, JSON.stringify(await brouillon())); } catch { /* noop */ }
  }
  async function affiner() {
    if (estimationReelle) {
      suivre("estimation_terminee", { action: "affiner", type: "neuf", nature: "neuf", src });
      conversionEstimation("neuf");
    }
    await saveDraft();
    try { sessionStorage.setItem(CLE_AFFINER_NEUF, JSON.stringify({ R, base: baseEff })); } catch { /* noop */ }
    // Le détaillé du neuf est réservé au Pro : un gratuit va directement aux tarifs (la page du
    // détaillé l'y renverrait de toute façon). Le brouillon reste prêt pour après l'abonnement, et
    // ses réponses reviennent s'il revient en arrière. La source dit la nature jusqu'à Stripe : après
    // le paiement, `/bienvenue-pro` le ramène à sa maison (N2).
    if (!isPro) { try { sessionStorage.setItem(CLE_RETOUR_NEUF, JSON.stringify({ R, base: baseEff })); } catch { /* noop */ } }
    // Bêta, anonyme : l'inscription d'abord ; le lien de l'e-mail le ramène au détaillé, qui reprend cette maison
    // (`?reprise=1` lit le brouillon `avyora-neuf-v1` que `saveDraft` vient de ranger).
    router.push(isPro ? "/projets/nouveau/construction?new=1"
      // Depuis le 08/12/2026, le détaillé s'ouvre sans compte pendant la bêta : un anonyme y va directement.
      : versInscription && !connecte ? "/projets/nouveau/construction?reprise=1"
      : versInscription ? lienInscriptionBeta("/projets/nouveau/construction?reprise=1", "affiner-neuf")
      : "/tarifs?source=affiner-neuf");
  }

  // Une maison venue d'un plan est rangée tout de suite (`avyora-neuf-v1`, avec son origine) : elle
  // survit à la connexion et sert de graine au détaillé, sans que l'URL la porte encore.
  useEffect(() => {
    if (!plan || planRange.current) return;
    planRange.current = true;
    saveDraft();
  });

  /** Badge « repris de ton plan » : la valeur vient du plan et n'a pas été changée. */
  const repris = (k: "surface" | "niveaux" | "garage" | "codePostal") => {
    if (!plan || !plan.repris.includes(k)) return false;
    const m = plan.maison;
    if (k === "garage") return R.garage === (m.garage ?? 0) > 0;
    return R[k] === m[k];
  };
  const badge = (k: Parameters<typeof repris>[0]) => (repris(k) ? <span className="repris">{s.reprisPlan}</span> : null);

  async function enregistrer() {
    setErreur(null); setChampErr(null);
    if (!CP.test(R.codePostal)) { signaler("cp", s.errCp); return; }
    if (!(R.surface >= 30)) { signaler("surface", s.errSurface); return; }
    setAgi(true);
    // La conversion « estimation » compte une création, pas la modification d'un projet existant.
    if (!edit) { suivre("estimation_terminee", { action: "enregistrer", type: "neuf", nature: "neuf", src }); conversionEstimation("neuf"); }
    let d: Awaited<ReturnType<typeof brouillon>>;
    try { d = await brouillon(); } catch { setErreur(s.errReseau); return; }
    /** Anonyme (ou session expirée) : le brouillon D'ABORD, le drapeau ensuite (un drapeau sans brouillon ne
     *  réclame rien), puis l'inscription. */
    const versCompte = () => {
      try { localStorage.setItem(CLE_BROUILLON_NEUF, JSON.stringify(d)); localStorage.setItem(CLE_RECLAMATION_NEUF, "1"); } catch { /* noop */ }
      // Née d'un plan de cet appareil : le plan est repris d'abord (ClaimPlan), l'estimation s'y relie ensuite.
      try { marquerReprisePlan(d.origine, localStorage); } catch { /* noop */ }
      router.push(beta ? lienInscriptionBeta(undefined, "enregistrer-neuf") : "/inscription");
    };
    // Anonyme connu de la page : pas de requête vouée au 401 (n° 70).
    if (!connecte && !edit) { versCompte(); return; }
    setSaving(true);
    try {
      const res = await fetch(edit ? `/api/projects/${edit.projectId}` : "/api/projects", {
        method: edit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(corpsProjetNeuf(d, locale)),
      });
      if (res.status === 401) { versCompte(); return; }   // session expirée : le filet
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setErreur(data?.error || s.errSave); setSaving(false); return; }
      try { localStorage.removeItem(CLE_BROUILLON_NEUF); } catch { /* noop */ }
      if (!edit) mesurerPlan(mesureEstimationNeuf(d));   // C10 : interrupteur allumé, une maison venue d'un plan
      suivre("projet_enregistre", { nature: "neuf", mode: "rapide", edition: !!edit });
      router.push(`/projets/${edit ? edit.projectId : data.id}`);
    } catch { setErreur(s.errReseau); setSaving(false); }
  }

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: RAPIDE_CSS + NEUF_CSS }} />
      <div className="av-rapide av-neuf">
        <VisiteGuidee id="rapideNeuf" etapes={etapesVisite} prerempli={formulaireRempli} />
        {avertDetaille && (
          <div className="avert" role="note">
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.8 15 14H1L8 1.8Z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /><path d="M8 6.2v3.6M8 11.6v.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
            <span>{s.avertDetaille}</span>
          </div>
        )}

        {refusPlan && (
          <div className="avert" role="alert">
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.8 15 14H1L8 1.8Z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /><path d="M8 6.2v3.6M8 11.6v.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
            <span>{s.planRefus[refusPlan] ?? s.planRefus.illisible}</span>
          </div>
        )}
        {plan && planChiffre && (
          <div className="plan-ok" role="status">
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 2.5h12v11H2z M2 7h6v6.5 M8 2.5V5 M11 7h3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /></svg>
            <div>
              <b>{s.planOkTitre}</b>{" "}
              {s.planResume({
                surface: Math.round(planChiffre.surface).toLocaleString(nf),
                niveaux: s.niveaux[planChiffre.niveaux],
                // Une suite parentale est une chambre ET une salle de bain : le résumé compte comme le moteur.
                chambres: planChiffre.chambres, sdb: planChiffre.sdb, wc: planChiffre.wc,
                garage: planChiffre.garage > 0 ? Math.round(planChiffre.garage).toLocaleString(nf) : null,
              })}
              {(plan.maison.sols || plan.maison.faience != null) && (
                <> {s.planMatieres({ sols: !!plan.maison.sols, faience: plan.maison.faience != null })}</>
              )}
              {plan.avertissements.length > 0 && (
                <ul>{plan.avertissements.map((a) => <li key={a}>{s.planAvert[a]}</li>)}</ul>
              )}
            </div>
          </div>
        )}

        <div className="q">
          <h2 className="qlbl"><span className="n" aria-hidden="true">1</span>{s.q1}</h2>
          <div className="glbl" data-visite="neuf-maison-titre">{s.niveauxLabel}{badge("niveaux")}</div>
          <div className="seg" role="group" aria-label={s.niveauxLabel} data-visite="neuf-maison" style={{ marginBottom: 14 }}>
            {niveauxOpts.map((v) => {
              const on = affiche && R.niveaux === v;
              return <button type="button" key={v} className={on ? "on" : ""} aria-pressed={on} onClick={() => maj({ niveaux: v })}>{s.niveaux[v]}</button>;
            })}
          </div>
          <div className="fields" data-visite="neuf-champs">
            <div className="fld">
              <label htmlFor="neuf-surface">{s.surfaceLabel}{badge("surface")}</label>
              <Stepper block id="neuf-surface" invalide={champErr === "surface"} value={R.surface} min={BORNES_NEUF.surface.min} max={BORNES_NEUF.surface.max} step={5} unit="m²"
                onChange={(n) => maj({ surface: n })} onHorsBornes={setSurfaceHors} describedBy={surfaceHors ? "neuf-surface-hors" : undefined} />
              <p className="hors" id="neuf-surface-hors" aria-live="polite">
                {surfaceHors ? s.surfaceHors[surfaceHors](BORNES_NEUF.surface[surfaceHors].toLocaleString(nf)) : null}
              </p>
            </div>
            <div className="fld">
              <label htmlFor="neuf-cp">{s.cpLabel}{badge("codePostal")}</label>
              <input id="neuf-cp" aria-invalid={champErr === "cp" || undefined} aria-describedby={champErr === "cp" ? "neuf-err" : undefined} inputMode="numeric" maxLength={5} autoComplete="postal-code" placeholder={s.cpPlaceholder} value={R.codePostal}
                onChange={(e) => maj({ codePostal: e.target.value.replace(/\D/g, "").slice(0, 5) })} />
            </div>
          </div>
          <p className="sub-q">{plan && !base ? s.defautsPlan : baseEff ? s.defautsBase : s.defauts}</p>
        </div>

        <div className="q">
          <h2 className="qlbl"><span className="n" aria-hidden="true">2</span>{T.rapide.step3}</h2>
          <div className="fins" role="group" aria-label={T.rapide.step3} data-visite="neuf-finition">
            {FINITIONS.map((f) => {
              const fi = carteFin(f.v);
              return (
                <button type="button" key={f.v} className={"fin" + (R.finition === f.v ? " on" : "")} aria-pressed={R.finition === f.v} onClick={() => maj({ finition: f.v })}>
                  <span className="head">
                    <span className="g3">{[0, 1, 2].map((k) => <i key={k} className={k < f.lvl ? "f" : ""} />)}</span>
                    <span className="chk" />
                  </span>
                  <span className="eye">{fi.eye}</span>
                  <span className="t">{fi.label}</span>
                  <span className="d">{fi.desc}</span>
                  {/* Sans compte, pas de prix au m² (26/11/2026) : avec la surface, il redonnait l'estimation. */}
                  {!verrouCompte && <span className="amt">{valid ? <>≈ <b>{euroAvant(locale) + (m2ByFin[f.v] || 0).toLocaleString(nf) + euroApres(locale)}</b>{parM2}</> : <>— €{parM2}</>}</span>}
                </button>
              );
            })}
          </div>
          <p className="sub-q fin-note">{s.finitionNote}</p>
        </div>

        <div className="q">
          <h2 className="qlbl"><span className="n" aria-hidden="true">3</span>{T.rapide.step4}</h2>
          <div className="quis" role="group" aria-label={T.rapide.step4} data-visite="neuf-qui">
            {QUIS.map((q) => {
              const qi = carteQui(q.v);
              const price = m2ByQui[q.v] || 0;
              // « −N % » face à « tout par des pros » : calculé côté serveur (aussi sans compte, sans montant).
              const pct = res?.economies[q.v] ?? 0;
              return (
                <button type="button" key={q.v} className={"qcard" + (R.qui === q.v ? " on" : "")} aria-pressed={R.qui === q.v} onClick={() => maj({ qui: q.v })}>
                  <span className="head">
                    <span className="g3">{[0, 1, 2].map((k) => <i key={k} className={k < q.lvl ? "f" : ""} />)}</span>
                    <span className="chk" />
                  </span>
                  <span className="eye">{qi.eye}</span>
                  <span className="t">{qi.label}</span>
                  <span className="d">{qi.desc}</span>
                  <span className="amt">
                    {/* Pas de prix avant que la maison soit décrite : la barre dit « Réponds pour voir ton budget » (n° 74). */}
                    {!verrouCompte && <span className="p">{valid ? <>≈ <b>{euroAvant(locale) + price.toLocaleString(nf) + euroApres(locale)}</b>{parM2}</> : <>— €{parM2}</>}</span>}
                    {valid && pct > 0 && <span className="save">−{pct}{signePct(locale)}</span>}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="q" data-visite="neuf-options">
          <h2 className="qlbl"><span className="n" aria-hidden="true">4</span>{s.q4}</h2>
          <div className="grp">
            <div className="glbl">{s.garageLabel}<span className="opt">{s.facultatif}</span>{badge("garage")}</div>
            <div className="seg" role="group" aria-label={s.garageLabel}>
              {[false, true].map((v) => {
                // Pas de réponse « pleine » avant une première action : comme plain-pied / à étage.
                const on = affiche && !!R.garage === v;
                return (
                  <button type="button" key={String(v)} className={on ? "on" : ""} aria-pressed={on} onClick={() => maj({ garage: v })}>
                    {v ? s.garageOui(Math.round(garageM2).toLocaleString(nf)) : s.garageNon}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="grp">
            <div className="glbl">{s.eauxLabel}<span className="opt">{s.facultatif}</span></div>
            <div className="seg" role="group" aria-label={s.eauxLabel}>
              {eauxOpts.map((v) => {
                const on = affiche && eauxActif === v;
                return (
                  <button type="button" key={v} className={on ? "on" : ""} aria-pressed={on}
                    onClick={() => maj({ assainissement: v === "micro" ? undefined : v })}>{s.eaux[v]}</button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Le bilan replié, comme la rénovation n'en montre aucun : la fourchette reste dans la barre (N13). */}
        {bilan && (
          <details className="pli">
            <summary>
              <span className="pli-t"><b>{rn.bilanPli}</b><span>{rn.bilanPliSous}</span></span>
              <svg className="chev" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </summary>
            <div className="bilan">{bilan}</div>
          </details>
        )}

        <p className="intro">{verrouCompte ? tc.intro : isPro ? s.intro : s.introGratuit}</p>
      </div>

      {/* Sans chiffre, la barre ne colle pas au bas d'un téléphone : elle y cachait le code postal (n° 71). */}
      <div className={"av-rapide-live av-neuf-live" + (affiche ? "" : " attente")} data-visite="neuf-budget">
        <div className="in">
          <div>
            <div className="lbl">{s.liveLabel}</div>
            {verrouCompte ? (
              <>
                <div className="big">{apercuVu ? <FourchetteApercu apercu={apercu} /> : "—"}</div>
                <div className="sub">{apercuVu ? <>{tc.sub}{regLabel ? <> · {regLabel}</> : ""}</> : !affiche ? s.attente : s.errSurface}</div>
                {apercuVu && <GrandsPostes apercu={apercu} />}
              </>
            ) : (
              <>
                <div className="big">{chiffre ? <>{euroAvant(locale)}<CountUp value={lo} nf={nf} />{euroApres(locale)}<span style={{ opacity: .55 }}> – </span>{euroAvant(locale)}<CountUp value={hi} nf={nf} />{euroApres(locale)}</> : "—"}</div>
                <div className="sub">{chiffre ? <>≈ {euroAvant(locale)}<CountUp value={m2} nf={nf} />{locale === "en" ? "" : " "}{s.parM2} · {locale === "en" ? "±15%" : "±15\u00a0%"}{regLabel ? <> · {regLabel}</> : ""}</> : !affiche ? s.attente : s.errSurface}</div>
              </>
            )}
          </div>
          <div className="btns" data-visite="neuf-actions">
            {verrouCompte ? (
              <>
                <button type="button" className="ghost" onClick={affiner}>{s.affinerPro}</button>
                <button type="button" className="cta" onClick={enregistrer} disabled={saving}>{saving ? s.enregistrement : tc.cta}</button>
              </>
            ) : (
              <>
                <button type="button" className="ghost" onClick={affiner}>{isPro ? s.affiner : s.affinerPro}</button>
                <button type="button" className="cta" onClick={enregistrer} disabled={saving}>{saving ? s.enregistrement : isPro || edit ? s.enregistrer : s.enregistrerGratuit}</button>
              </>
            )}
          </div>
          {erreur && <div className="err" id="neuf-err" role="alert">{erreur}</div>}
        </div>
      </div>
    </>
  );
}
