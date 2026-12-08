import Link from "next/link";
import { notFound } from "next/navigation";
import TesPlans from "@/components/plans/TesPlans";
import BoutonCreerPlan from "@/components/plans/BoutonCreerPlan";
import { FEATURES } from "@/lib/features";
import { droitProAffiche, sansProjetReno } from "@/lib/plans/droits";
import { getLocale } from "@/lib/i18n/server";
import { dictPlans } from "@/lib/i18n/plans";
import { clicPlan } from "@/lib/plans/mesure";
import { og } from "@/lib/seo-og";
import { META_EN, metaSelonLangue } from "@/lib/i18n/meta";
import { getUser } from "@/lib/auth";
import { PLANS_MAX_BETA, betaActive, libellesBeta, lienEditeurPlan } from "@/lib/beta";

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000");

// Longueurs pour la page de résultats : titre ≤ 51 caractères (le gabarit ajoute « · AVYORA »),
// description ≤ 155. Le contenu SEO reste en français (règle du site) ; l'interface suit la langue.
// 07/12/2026 (go de Dani) : « aperçu 3D » ajouté au titre, le 2D reste en tête (décision du 27/11 : la 3D est un premier aperçu).
const TITRE = "Logiciel plan maison 2D gratuit en ligne, aperçu 3D";
const DESCRIPTION =
  "Dessine le plan 2D de ta maison en ligne, gratuitement : murs, pièces, surfaces calculées, portes, fenêtres, cotes et un aperçu 3D. Sans installation.";
/** L'image de partage : la vraie capture 2D et 3D de la Maison 94 m², composée en 1200 × 630 (C9). */
const IMAGE_OG = { url: `${siteUrl}/plans/og-plan.png`, width: 1200, height: 630, alt: TITRE };

const META = {
  title: TITRE,
  description: DESCRIPTION,
  alternates: { canonical: "/logiciel-plan-maison" },
  openGraph: { ...og({ title: TITRE, description: DESCRIPTION, path: "/logiciel-plan-maison", type: "website" }), images: [IMAGE_OG] },
  twitter: { card: "summary_large_image" as const, title: TITRE, description: DESCRIPTION, images: [IMAGE_OG.url] },
};
/** En français pour les robots (sans cookie av-lang) ; en anglais pour un visiteur qui a choisi EN (lib/i18n/meta.ts). */
export async function generateMetadata() {
  return metaSelonLangue(await getLocale(), META, META_EN.logicielPlan);
}

const maj = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Une vraie capture de l'éditeur : webp 760 / 1040, PNG de repli, largeur et hauteur posées (convention du dépôt). */
function Capture({ nom, alt, legende, className = "" }: { nom: string; alt: string; legende: string; className?: string }) {
  return (
    <figure className={"min-w-0 " + className}>
      <picture>
        <source
          type="image/webp"
          srcSet={`/plans/${nom}-760.webp 760w, /plans/${nom}-1040.webp 1040w`}
          sizes="(max-width: 640px) 92vw, 480px"
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/plans/${nom}.png`}
          alt={alt}
          width={1040}
          height={650}
          loading="lazy"
          decoding="async"
          className="w-full rounded-panel border border-line bg-surface shadow-card"
        />
      </picture>
      <figcaption className="mt-2 text-[13px] text-muted">{legende}</figcaption>
    </figure>
  );
}

function Coche({ pro = false }: { pro?: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} aria-hidden="true"
      className={"mt-0.5 shrink-0 " + (pro ? "text-accent-600" : "text-brand-600")}>
      <path d="M20 6 9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * La vitrine de l'éditeur de plan, et le hub « Mes plans » (C5, contenu C9). Derrière `FEATURES.plans` :
 * interrupteur éteint → 404.
 *
 * La page reste PUBLIQUE (référencement, publicité). Depuis le 08/12/2026 (décision de Dani), on dessine sans compte
 * (le proxy sert à un visiteur sans session l'éditeur SANS PRIX, `/plan/libre`) et il faut un compte gratuit pour
 * enregistrer. La page ne lit que la PRÉSENCE d'une session (`getUser`) pour ses appels à l'action : sans compte (et donc
 * pour Google), « Dessiner mon plan, gratuit » vers /plan ; connecté,
 * « Ouvrir l'éditeur » vers /plan. Le reste du contenu est le même pour tous. Ce qui dépend de la personne (ses plans
 * du compte, ou ceux de ce navigateur) vit dans l'îlot client `TesPlans`, en tête, à hauteur réservée. Le reste ne dit
 * que ce que l'éditeur sait faire ; les colonnes Gratuit / Pro reprennent les mots de l'éditeur (`DROITS`,
 * coherence.mjs § 9). Aucun avis, aucune note, aucun compteur, aucun prix.
 */
export default async function LogicielPlanMaison() {
  if (!FEATURES.plans) notFound();
  const [locale, user] = await Promise.all([getLocale(), getUser()]);
  const connecte = !!user;
  const d = dictPlans(locale);
  const t = d.page;
  const v = d.vitrine;
  // Bêta gratuite (lib/beta.ts) : l'encart des offres, la pastille du projet rénovation et la réponse « C'est vraiment
  // gratuit ? » disent la bêta ; la colonne Pro garde les mots de l'éditeur (DROITS). Hors bêta, la page d'avant.
  const beta = betaActive();
  const vb = d.vitrineBeta;
  const finBeta = beta ? libellesBeta(locale).fin : "";
  const faqBeta = beta ? vb.faqGratuit(finBeta, PLANS_MAX_BETA) : null;
  // Projet rénovation mis de côté (FEATURES.planRenovation) : la FAQ, affichée et en JSON-LD, ne le promet pas.
  const faq = (faqBeta ? v.faq.map((f) => (f.q === faqBeta.q ? faqBeta : f)) : v.faq).map((f) => ({ q: f.q, r: sansProjetReno(f.r) }));

  /* JSON-LD : l'application (gratuite avec un compte, sans note ni avis : AVYORA n'a pas d'avis réels), le fil d'Ariane, et la
     FAQ telle qu'elle est affichée (mêmes questions, mêmes réponses). */
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebApplication",
        name: "Éditeur de plan de maison AVYORA",
        url: `${siteUrl}/logiciel-plan-maison`,
        applicationCategory: "DesignApplication",
        operatingSystem: "Web",
        inLanguage: "fr-FR",
        isAccessibleForFree: true,
        description: DESCRIPTION,
        screenshot: `${siteUrl}/plans/maison-2d.png`,
        /* gratuit, avec un compte (l'éditeur en demande un depuis le 12/11/2026) */
        offers: { "@type": "Offer", price: "0", priceCurrency: "EUR", description: "Gratuit, sans compte pour dessiner ; un compte gratuit pour enregistrer" },
        publisher: { "@id": `${siteUrl}/#organization` },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Accueil", item: `${siteUrl}/` },
          { "@type": "ListItem", position: 2, name: "Logiciel de plan de maison", item: `${siteUrl}/logiciel-plan-maison` },
        ],
      },
      {
        "@type": "FAQPage",
        mainEntity: faq.map((f) => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: { "@type": "Answer", text: f.r },
        })),
      },
    ],
  };

  return (
    <div className="space-y-14">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <div className="space-y-8">
        <header className="animate-rise">
          <p className="eyebrow">{t.eyebrow}</p>
          <h1 className="mt-1.5 max-w-3xl text-3xl font-semibold tracking-tight text-ink sm:text-4xl">{t.titre}</h1>
          <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-muted">{t.sous}</p>
          {t.enFrancais && (
            <p className="mt-2 text-[13px] text-faint" lang="en">
              {t.enFrancais}
            </p>
          )}
          <p className="mt-3 text-[14px]">
            <a href="#comment" className="font-medium text-brand-700 hover:underline">
              {v.comment} ↓
            </a>
          </p>
        </header>
        <TesPlans connecte={connecte} />
      </div>

      {/* Sans plan, l'appel de « Tes plans » (data-vitrine-appel) montre déjà la capture 3D : la grille ne la répète pas,
          le plan 2D prend la largeur (centré). Avec des plans, l'appel n'est pas là : les deux captures, côte à côte. */}
      <div className="grid gap-6 sm:grid-cols-2">
        <Capture nom="maison-2d" alt={v.alt2d} legende={v.legende2d}
          className="[body:has([data-vitrine-appel])_&]:col-span-full [body:has([data-vitrine-appel])_&]:mx-auto [body:has([data-vitrine-appel])_&]:max-w-2xl" />
        <Capture nom="maison-3d" alt={v.alt3d} legende={v.legende3d} className="[body:has([data-vitrine-appel])_&]:hidden" />
      </div>

      <section id="comment" aria-labelledby="gestes-titre" className="scroll-mt-24">
        <p className="eyebrow">{v.comment}</p>
        <h2 id="gestes-titre" className="mt-1.5 text-2xl font-semibold tracking-tight text-ink">{v.gestesTitre}</h2>
        <ol className="mt-5 grid gap-4 md:grid-cols-3">
          {v.gestes.map((g, i) => (
            <li key={g.titre} className="card p-5">
              <span className="data grid h-8 w-8 place-items-center rounded-lg bg-brand-600 text-[14px] font-semibold text-white">{i + 1}</span>
              <h3 className="mt-3 text-[16px] font-semibold text-ink">{g.titre}</h3>
              <p className="mt-1.5 text-[14px] leading-relaxed text-muted">{g.texte}</p>
            </li>
          ))}
        </ol>
        {/* 07/12/2026 : le guide de méthode (mesurer avant de dessiner). Contenu SEO en français seulement. */}
        {locale === "fr" && (
          <p className="mt-4 text-[14px] text-muted">
            Avant de dessiner, il faut mesurer :{" "}
            <Link href="/guides/faire-plan-maison" className="font-medium text-brand-700 underline">comment faire le plan de sa maison, pas à pas</Link>.
          </p>
        )}
      </section>

      <section aria-labelledby="capacites-titre">
        <h2 id="capacites-titre" className="text-2xl font-semibold tracking-tight text-ink">{v.capacitesTitre}</h2>
        <p className="mt-1.5 text-[14px] text-muted">{v.capacitesSous}</p>
        <ul className="mt-5 grid gap-x-8 gap-y-3 sm:grid-cols-2">
          {v.capacites.map((c) => (
            <li key={c} className="flex items-start gap-2.5 text-[14.5px] leading-relaxed text-ink">
              <Coche />
              {c}
            </li>
          ))}
        </ul>
      </section>

      {/* Ni construction ni rénovation à proposer : pas de section vide. */}
      {(FEATURES.neuf || FEATURES.planRenovation) && (
      <section aria-labelledby="apres-titre">
        <h2 id="apres-titre" className="text-2xl font-semibold tracking-tight text-ink">{v.apresTitre}</h2>
        <div className={"mt-5 grid gap-4 " + (FEATURES.neuf && FEATURES.planRenovation ? "md:grid-cols-2" : "")}>
          {FEATURES.neuf && (
            <div className="card flex flex-col p-6">
              <p className="flex items-center gap-2">
                <span className="text-[17px] font-semibold text-ink">{v.construireTitre}</span>
                {/* Vert foncé : le vert du thème (text-positive) ne faisait que 3,1:1 sur son fond pâle, en 11 px (AA : 4,5:1). */}
                <span className="rounded-full bg-positive-soft px-2.5 py-1 text-[11px] font-semibold text-[#0b7a53]">{v.gratuit}</span>
              </p>
              <p className="mt-2 flex-1 text-[14px] leading-relaxed text-muted">{v.construireTexte}</p>
              <a href={lienEditeurPlan("/plan?type=final", connecte, "vitrine-plan")} className="mt-4 text-[14px] font-medium text-brand-700 hover:underline" {...clicPlan("vitrine_bas")}>
                {`${connecte ? v.construireLien : d.hub.creer} →`}
              </a>
            </div>
          )}
          {/* « Tu rénoves » : seulement quand le Projet rénovation est ouvert (FEATURES.planRenovation). */}
          {FEATURES.planRenovation && (
          <div className="card flex flex-col p-6">
            <p className="flex items-center gap-2">
              <span className="text-[17px] font-semibold text-ink">{v.renoverTitre}</span>
              <span className="rounded-full bg-gradient-to-r from-accent-600 to-brand-600 px-2.5 py-1 text-[11px] font-semibold text-white">{beta ? vb.pastille : v.pro}</span>
            </p>
            <p className="mt-2 flex-1 text-[14px] leading-relaxed text-muted">{v.renoverTexte}</p>
            <a href="#offres" className="mt-4 text-[14px] font-medium text-brand-700 hover:underline">
              {beta ? vb.renoverLien : v.renoverLien} ↓
            </a>
          </div>
          )}
        </div>
      </section>
      )}

      <section id="offres" aria-labelledby="offres-titre" className="scroll-mt-24">
        <h2 id="offres-titre" className="text-2xl font-semibold tracking-tight text-ink">{beta ? vb.offresTitre : v.offresTitre}</h2>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <div className="rounded-panel border border-line bg-surface p-6" data-colonne="gratuit">
            <p className="text-[15px] font-semibold text-ink">{v.gratuit}</p>
            <p className="mt-1 text-[13px] text-muted">{v.offresGratuitSous}</p>
            <ul className="mt-4 space-y-2.5">
              {v.gratuitListe.map((x) => (
                <li key={x} className="flex items-start gap-2.5 text-[14px] leading-relaxed text-ink">
                  <Coche />
                  {maj(x)}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-panel border border-brand-600 bg-surface p-6 shadow-card ring-1 ring-brand-600/15" data-colonne="pro">
            <p className="text-[15px] font-semibold text-ink">{beta ? `${v.pro} · ${vb.pastille}` : v.pro}</p>
            <p className="mt-1 text-[13px] text-muted">{beta ? vb.proSous(finBeta) : v.offresProSous}</p>
            <ul className="mt-4 space-y-2.5">
              {/* Bêta : la 1re ligne (« des plans enregistrés sans limite », COLONNE_PRO) dit le plafond d'un inscrit. */}
              {v.proListe.map((x, i) => !droitProAffiche(i) ? null : (
                <li key={x} className="flex items-start gap-2.5 text-[14px] leading-relaxed text-ink">
                  <Coche pro />
                  {maj(beta && i === 0 ? vb.plans(PLANS_MAX_BETA) : x)}
                </li>
              ))}
            </ul>
            {/* Bêta : un compte suffit, puis l'éditeur (une balise <a>, comme tout lien qui mène à l'éditeur) ; connecté,
                tout est déjà inclus : l'éditeur directement. */}
            {beta ? (
              <a href={lienEditeurPlan("/plan", connecte, "vitrine-plan")} className="btn btn-outline mt-5 max-w-full whitespace-normal py-2.5 text-center leading-snug">
                {connecte ? d.hub.ouvrirEditeur : d.hub.creer}
              </a>
            ) : (
              <Link href="/tarifs?source=editeur-plan" className="btn btn-outline mt-5 py-2.5">
                {v.offresVoir}
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* Prestation « plans 2D » de Daniel (24/11/2026) : pour qui n'a pas le temps de dessiner. */}
      <p className="text-[15px] leading-relaxed text-muted" data-lien-plans-2d="">
        {locale === "en" ? "No time to draw it yourself? " : "Pas le temps de le dessiner toi-même ? "}
        <Link href="/faire-dessiner-plan-maison" className="font-medium text-brand-700 underline decoration-brand-300 underline-offset-2 hover:decoration-brand-700">
          {locale === "en" ? "I can draw your 2D plan for you (in French)" : "Je dessine ton plan 2D pour toi"}
        </Link>
        .
      </p>

      <section aria-labelledby="faq-titre">
        <h2 id="faq-titre" className="text-2xl font-semibold tracking-tight text-ink">{v.faqTitre}</h2>
        <div className="mt-5 divide-y divide-line rounded-panel border border-line bg-surface">
          {faq.map((f) => (
            /* Toute la carte cliquable : la marge intérieure est sur <summary> (qui ouvre), pas sur <details> (inerte). */
            <details key={f.q} className="group">
              <summary className="block cursor-pointer list-none px-5 py-4 text-[15px] font-medium text-ink marker:hidden">
                <span className="flex items-center justify-between gap-4">
                  {f.q}
                  <span aria-hidden="true" className="text-faint transition-transform group-open:rotate-45">+</span>
                </span>
              </summary>
              <p className="-mt-2 px-5 pb-4 text-[14px] leading-relaxed text-muted">{f.r}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="card flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-ink">{v.basTitre}</h2>
          <p className="mt-1 text-[14px] text-muted">{v.basSous}</p>
        </div>
        <BoutonCreerPlan connecte={connecte} />
      </section>
    </div>
  );
}
