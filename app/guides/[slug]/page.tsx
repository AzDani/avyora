import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { GUIDES, guideBySlug } from "@/lib/guides";
import { VILLES_SEO } from "@/lib/villes";
import { PRIX_MAJ, PRIX_MAJ_FR, ANNEE_PRIX } from "@/lib/prix-maj";
import { prixNational, estim, posteRef, partMainOeuvreParLot, postesSansFourniture, catalogueStats } from "@/lib/seo-prix";
import { autoQty, defaultCtx, type Ctx } from "@/lib/estimateur";
import { catT } from "@/lib/estimateur/catalog-i18n";
import { seoMeta } from "@/lib/seo-og";
import { CtaEstimation } from "@/components/CtaEstimation";
import { clicPlan } from "@/lib/plans/mesure";

export const dynamic = "force-static";
// Ensemble fini de pages : tout slug hors liste renvoie un vrai 404 (pas de soft-404 à 200).
export const dynamicParams = false;

export function generateStaticParams() {
  return GUIDES.map((g) => ({ slug: g.slug }));
}

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000");

const euro = (n: number) => n.toLocaleString("fr-FR") + " €";
/** Fourchette ±15 % arrondie à la centaine, pour les exemples chiffrés. */
const four = (ttc: number) => {
  const r = (n: number) => Math.round(n / 100) * 100;
  return { lo: r(ttc * 0.85), hi: r(ttc * 1.15) };
};

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const g = guideBySlug(slug);
  if (!g) return { title: "Guide des prix" };
  return seoMeta({ title: g.title, description: g.description, path: `/guides/${g.slug}` });
}

const CSS = `
.av-guide{max-width:760px;margin:0 auto}
.av-guide h1{font-size:clamp(24px,4vw,32px);font-weight:600;letter-spacing:-.02em;color:var(--color-ink);margin:0}
.av-seo .tw,.av-guide .tw{overflow-x:auto;-webkit-overflow-scrolling:touch;margin:14px 0}
.av-seo .tw table,.av-guide .tw table{margin:0;min-width:420px}
.av-guide .lead{font-size:15px;color:var(--color-muted);margin-top:12px;line-height:1.7}
.av-guide .prixmaj{font-size:12.5px;color:var(--color-faint);margin-top:10px}
.av-guide .prixmaj a{color:var(--color-brand-700);font-weight:500}
.av-guide .prixmaj a:hover{text-decoration:underline}
.av-guide h2{font-size:19px;font-weight:600;color:var(--color-ink);margin:34px 0 10px}
.av-guide h3{font-size:15.5px;font-weight:600;color:var(--color-ink);margin:20px 0 6px}
.av-guide p{font-size:14.5px;color:var(--color-muted);line-height:1.7;margin:10px 0}
.av-guide strong{color:var(--color-ink);font-weight:600}
.av-guide ul{margin:10px 0;padding-left:18px}
.av-guide li{font-size:14.5px;color:var(--color-muted);line-height:1.7;margin:5px 0}
.av-guide table{width:100%;border-collapse:collapse;margin:14px 0;font-size:14px}
.av-guide th,.av-guide td{border:1px solid var(--color-line);padding:10px 12px;text-align:left}
.av-guide th{background:var(--color-surface-2);color:var(--color-ink);font-weight:600;font-size:12.5px;text-transform:uppercase;letter-spacing:.05em}
.av-guide td.num{font-family:var(--font-geist-mono),monospace;text-align:right;color:var(--color-ink)}
.av-guide .note{font-size:12.5px;color:var(--color-faint)}
/* Matrice surface x ampleur : 5 colonnes, elle ne peut pas tenir sur un telephone.
   On assume le scroll horizontal dans son propre conteneur — le corps de page, lui, ne
   deborde jamais. min-width explicite pour que les en-tetes ne se cassent pas en 3 lignes. */
.av-guide .tw.matrice table{min-width:580px}
.av-guide .tw.matrice th,.av-guide .tw.matrice td{padding:9px 10px}
.av-guide .tw.matrice td.num{white-space:nowrap}
.av-guide .faq details{border:1px solid var(--color-line);border-radius:12px;margin-bottom:10px;background:var(--color-surface)}
.av-guide .faq summary{font-weight:600;color:var(--color-ink);cursor:pointer;font-size:14.5px;padding:12px 16px}
.av-guide .faq p{margin:-4px 0 0;padding:0 16px 12px}
.av-guide .phase{border-left:2px solid var(--color-brand-100,#e0e7ff);padding-left:14px;margin:16px 0}
.av-guide .phase h3{margin-top:0}
.av-guide .villes{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.av-guide .villes a{font-size:13px;color:var(--color-brand-600);background:var(--color-brand-50);border-radius:999px;padding:10px 14px;text-decoration:none}
.av-guide .villes a:hover{background:var(--color-brand-100)}
/* Mobile : le corps de texte passe a 16px (defaut navigateur) — ces pages sont faites pour etre
   lues longuement sur un telephone, et 14,5px y est inutilement fatigant. */
@media(max-width:560px){
.av-guide p,.av-guide li{font-size:16px}
.av-guide .note{font-size:13.5px}
.av-guide .lead{font-size:16.5px}
}
`;

/** Conserve la signature historique des guides, délègue au CTA partagé. */
function Cta({ label }: { label: string }) {
  return <CtaEstimation titre={label} src="guide" />;
}

function Faq({ items }: { items: { q: string; a: string }[] }) {
  return (
    <>
      <h2>Questions fréquentes</h2>
      <div className="faq">
        {items.map((f, i) => (
          <details key={i} open>
            <summary>{f.q}</summary>
            <p>{f.a}</p>
          </details>
        ))}
      </div>
    </>
  );
}

function GuidesPratiques({ sauf }: { sauf?: string }) {
  const tous = [
    { slug: "verifier-devis-travaux", txt: "vérifier un devis de travaux" },
    { slug: "ordre-travaux-renovation", txt: "dans quel ordre faire ses travaux" },
    { slug: "faire-soi-meme-ou-artisan", txt: "faire soi-même ou faire faire" },
    { slug: "calculer-budget-travaux", txt: "calculer un budget travaux" },
    { slug: "faire-plan-maison", txt: "faire le plan de sa maison" },
  ].filter((g) => g.slug !== sauf);
  return (
    <p>
      À lire aussi :{" "}
      {tous.map((g, i) => (
        <span key={g.slug}>
          {i > 0 ? " · " : ""}
          <Link href={`/guides/${g.slug}`}>{g.txt}</Link>
        </span>
      ))}
      {" "}·{" "}
      <Link href="/methodologie">d&apos;où viennent nos prix</Link>
    </p>
  );
}

function VillesLink() {
  return (
    <>
      <h2>Prix de la rénovation ville par ville</h2>
      <p>
        La main-d&apos;œuvre varie selon la région. Consulte le prix ajusté à ta ville :
      </p>
      <div className="villes">
        {VILLES_SEO.slice(0, 16).map((x) => (
          <Link key={x.slug} href={`/prix-renovation/${x.slug}`}>{x.nom}</Link>
        ))}
        <Link href="/prix-renovation">Toutes les villes →</Link>
      </div>
    </>
  );
}

/** Corps « appartement ». */
/**
 * FAQ des guides — SOURCE DE VÉRITÉ UNIQUE, consommée à la fois par le corps de la page et par le
 * JSON-LD FAQPage. Google exige que question et réponse balisées figurent TELLES QUELLES dans le
 * rendu : deux copies manuelles finissent toujours par diverger, et le balisage devient inéligible.
 */
function faqAppartement() {
  const grille = prixNational();
  const g = (v: string) => grille.find((x) => x.v === v)!;
  const complete = g("complete");
  return [
    {
      q: "Combien coûte la rénovation complète d'un appartement au m² ?",
      a: `En moyenne nationale, compte environ ${euro(complete.appartM2)}/m² pour une rénovation complète d'appartement (finition standard, travaux confiés à des artisans), soit une fourchette de ±15\u00a0% selon l'état du bien.`,
    },
    {
      q: "Combien coûte la rénovation d'un appartement de 50 m² ?",
      a: `Pour un appartement de 50 m², compte environ ${euro(estim("", "T3", 50, "rafraich").ttc)} pour un rafraîchissement, ${euro(estim("", "T3", 50, "complete").ttc)} pour une rénovation complète et ${euro(estim("", "T3", 50, "lourde").ttc)} pour une rénovation totale (curage et redistribution). Budgets TTC, finition standard, marge ±15\u00a0%.`,
    },
    {
      q: "Rafraîchissement ou rénovation complète : quelle différence de prix ?",
      a: `Un simple rafraîchissement (peinture + sols) tourne autour de ${euro(g("rafraich").appartM2)}/m², contre ${euro(complete.appartM2)}/m² pour une réno complète (électricité, plomberie, cloisons, cuisine, SDB refaits).`,
    },
    {
      q: "Qu'est-ce qui fait grimper la facture ?",
      a: "Le niveau de finition (premium ≈ +25 à +40\u00a0%), l'état initial (réseaux hors normes, humidité), la redistribution des pièces (abattre des murs), et la région (main-d'œuvre).",
    },
    {
      q: "Comment avoir un chiffre précis pour mon appartement ?",
      a: "Utilise l'estimateur AVYORA : en 2 minutes, tu obtiens une fourchette chiffrée adaptée à ta surface, tes travaux et ton code postal.",
    },
  ];
}

function faqMaison() {
  const grille = prixNational();
  const g = (v: string) => grille.find((x) => x.v === v)!;
  const complete = g("complete");
  const lourde = g("lourde");
  return [
    {
      q: "Combien coûte la rénovation complète d'une maison au m² ?",
      a: `En moyenne nationale, compte environ ${euro(complete.maisonM2)}/m² pour une rénovation complète de maison, et jusqu'à ${euro(lourde.maisonM2)}/m² pour une rénovation lourde (avec enveloppe : toiture, façade, charpente).`,
    },
    {
      q: "Combien coûte la rénovation d'une maison de 120 m² ?",
      a: `Pour une maison de 120 m², compte environ ${euro(estim("", "Maison", 120, "complete").ttc)} pour une rénovation complète et ${euro(estim("", "Maison", 120, "lourde").ttc)} pour une rénovation lourde incluant l'enveloppe (toiture, façade, charpente). Budgets TTC, finition standard, marge ±15\u00a0%.`,
    },
    {
      q: "Pourquoi une maison coûte-t-elle plus cher qu'un appartement au m² ?",
      a: "Parce qu'elle porte l'enveloppe complète : toiture, façade, charpente, isolation des combles, menuiseries extérieures plus nombreuses — des postes absents en appartement (gérés par la copropriété).",
    },
    {
      q: "Quel budget pour rénover une maison ancienne ?",
      a: `Une maison ancienne cumule souvent isolation à reprendre, réseaux à refaire et parfois humidité/assainissement : on est plutôt sur une réno lourde, autour de ${euro(lourde.maisonM2)}/m².`,
    },
    {
      q: "Comment obtenir un chiffre précis pour ma maison ?",
      a: "L'estimateur AVYORA calcule une fourchette adaptée à ta surface, ton type de travaux et ton code postal en 2 minutes.",
    },
  ];
}

function faqDuGuide(slug: string) {
  if (slug === "prix-renovation-appartement") return faqAppartement();
  if (slug === "ordre-travaux-renovation") return faqOrdre();
  if (slug === "verifier-devis-travaux") return faqDevis();
  if (slug === "faire-soi-meme-ou-artisan") return faqDIY();
  if (slug === "calculer-budget-travaux") return faqBudget();
  if (slug === "faire-plan-maison") return faqPlan();
  return faqMaison();
}

/* Section partagée par les deux guides de prix : les leviers qui font réellement bouger la facture.
   Tout est adossé au moteur — coefficients de finition de lib/estimateur/core.ts et prix
   « fourniture seule » du catalogue — donc rien d'inventé, et personne d'autre ne peut l'écrire. */
function LeviersPrix() {
  const peinture = posteRef("Peinture des murs");
  const carrelage = posteRef("Carrelage au sol");
  return (
    <>
      <h2>Trois leviers pour faire baisser la facture</h2>
      <p>
        À projet identique, le montant final peut varier fortement selon trois décisions. Les voici
        par ordre d&apos;impact, chiffrés à partir du référentiel AVYORA.
      </p>

      <h3>1. Le niveau de finition</h3>
      <p>
        C&apos;est le levier le plus puissant, et le plus indolore. Passer du premium au standard fait
        baisser la facture d&apos;environ <strong>12&nbsp;%</strong>{" "}sur les lots techniques (maçonnerie,
        électricité, isolation) et jusqu&apos;à <strong>22&nbsp;%</strong>{" "}sur les lots où le choix des
        matériaux domine — carrelage, peinture, cuisine. En éco, l&apos;écart monte respectivement à
        <strong> 17&nbsp;%</strong> et <strong>33&nbsp;%</strong>.
      </p>
      <p>
        Autrement dit : l&apos;essentiel de l&apos;économie se joue sur ce qui se voit, pas sur ce qui
        tient le bâtiment. C&apos;est plutôt une bonne nouvelle — on peut réduire le budget sans
        toucher à la qualité technique.
      </p>

      <h3>2. Ce que tu fais toi-même</h3>
      <p>
        Chaque poste du référentiel porte deux prix : fourni-posé, et fourniture seule. L&apos;écart,
        c&apos;est la main-d&apos;œuvre — et il est spectaculaire sur les postes accessibles.
        {peinture && (
          <> La peinture des murs revient à <strong>{peinture.fp} €/m²</strong> posée contre{" "}
          <strong>{peinture.sm} €/m²</strong> en fournitures seules.</>
        )}
        {carrelage && (
          <> Le carrelage au sol : <strong>{carrelage.fp} €/m²</strong> posé contre{" "}
          <strong>{carrelage.sm} €/m²</strong> de matériaux.</>
        )}
      </p>
      <p>
        Attention à ne pas confondre économie et illusion : peindre soi-même est à la portée de
        beaucoup, refaire une installation électrique ne l&apos;est pas, et certains travaux engagent
        ta responsabilité comme ton assurance. L&apos;estimateur permet de trancher poste par
        poste et de voir l&apos;économie réelle avant de s&apos;engager.
      </p>

      <h3>3. L&apos;ampleur, décidée tôt</h3>
      <p>
        Entre un rafraîchissement et une rénovation lourde, le coût au m² est multiplié par environ
        cinq. La vraie question n&apos;est donc pas « combien coûte le m² » mais « qu&apos;est-ce que je
        refais vraiment ». Repousser un poste d&apos;un an coûte presque toujours moins cher que de le
        faire à moitié — sauf s&apos;il faudra rouvrir ce qu&apos;on vient de fermer, et c&apos;est là
        que{" "}
        <Link href="/guides/ordre-travaux-renovation">l&apos;ordre des travaux</Link> devient décisif.
      </p>
      <p className="note">
        Coefficients et prix issus du référentiel AVYORA, mis à jour le {PRIX_MAJ_FR} —{" "}
        <Link href="/methodologie">voir la méthode</Link>.
      </p>
    </>
  );
}

function BodyAppartement() {
  const grille = prixNational();
  const g = (v: string) => grille.find((x) => x.v === v)!;
  const complete = g("complete");
  // Matrice surface × ampleur : chaque cellule est une estimation complète rejouée par le moteur.
  // Totaux TTC et non €/m² — les paliers de presetRapide (pièces, niveaux) font localement remonter
  // le ratio au m² quand la surface augmente, ce qui se lirait comme une erreur de calcul.
  const matrice = [30, 50, 70, 90, 120].map((surface) => ({
    surface,
    cells: grille.map((l) => estim("", "T3", surface, l.v).ttc),
  }));

  const faq = faqAppartement();

  return (
    <>
      <p className="lead">
        En {ANNEE_PRIX}, rénover un appartement coûte en moyenne <strong>{euro(g("rafraich").appartM2)}/m²</strong>{" "}pour un
        rafraîchissement et jusqu&apos;à <strong>{euro(complete.appartM2)}/m²</strong>{" "}pour une{" "}
        <strong>rénovation complète</strong>{" "}(finition standard, tout confié à des artisans). Le prix dépend surtout de
        l&apos;ampleur des travaux, de la finition et de la région.
      </p>

      <h2>Prix au m² d&apos;une rénovation d&apos;appartement par ampleur</h2>
      <div className="tw">
      <table>
        <thead>
          <tr><th>Ampleur des travaux</th><th>Prix au m² (TTC)</th></tr>
        </thead>
        <tbody>
          {grille.map((l) => (
            <tr key={l.v}><td>{l.labelAppart}</td><td className="num">{euro(l.appartM2)}</td></tr>
          ))}
        </tbody>
      </table>
      </div>
      <p className="note">Prix TTC indicatifs, moyenne nationale, finition standard, marge ±15&nbsp;%. Base : appartement 70 m².</p>

      <h2>Budget total selon la surface et l&apos;ampleur</h2>
      <p>
        Le tableau ci-dessus donne un prix au m² calculé sur un appartement de 70 m². Mais ce ratio
        baisse quand la surface augmente : certains postes (tableau électrique, cuisine, salle de
        bain) coûtent la même chose à 40 m² qu&apos;à 120 m². Voici donc les budgets totaux, croisés
        avec l&apos;ampleur des travaux.
      </p>
      <div className="tw matrice">
      <table>
        <thead>
          <tr>
            <th>Surface</th>
            {grille.map((l) => <th key={l.v}>{l.labelAppart}</th>)}
          </tr>
        </thead>
        <tbody>
          {matrice.map((r) => (
            <tr key={r.surface}>
              <td>{r.surface} m²</td>
              {r.cells.map((c, i) => <td key={i} className="num">{euro(c)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      <p className="note">
        Budgets TTC, finition standard, travaux confiés à des artisans, marge ±15&nbsp;% sur chaque
        montant. Calculés par le moteur AVYORA, pas recopiés : chaque cellule est une estimation
        complète rejouée sur la surface et l&apos;ampleur de sa ligne.
      </p>

      <Cta label="Estime ton appartement en 2 minutes" />

      <h2>Ce qui est inclus selon l&apos;ampleur</h2>
      <ul>
        <li><strong>Rafraîchissement</strong> — peinture murs/plafonds, sols (stratifié, PVC), petites reprises.</li>
        <li><strong>Réno partielle</strong> — le rafraîchissement + cuisine ou salle de bain, carrelage, quelques fenêtres, mise aux normes du tableau électrique.</li>
        <li><strong>Réno complète</strong> — tous les lots refaits : électricité complète, plomberie, cloisons/plâtrerie, chauffage/VMC, portes, cuisine et SDB — distribution conservée.</li>
        <li><strong>Réno totale</strong> — mise à nu (curage) puis redistribution des pièces et tout à neuf.</li>
      </ul>
      <p>
        Le détail poste par poste : <Link href="/prix-travaux/renovation-cuisine">prix d&apos;une rénovation de cuisine</Link>{" "}·{" "}
        <Link href="/prix-travaux/remplacement-fenetres">prix d&apos;un changement de fenêtre</Link>.
      </p>

      <h2>Ce qui fait varier le prix</h2>
      <p>
        À surface égale, deux appartements peuvent afficher des budgets très différents. Les principaux facteurs :
        le <strong>niveau de finition</strong> (le premium ajoute facilement 25 à 40&nbsp;%), l&apos;<strong>état initial</strong>{" "}
        (réseaux vétustes, humidité, amiante avant 1997), la <strong>redistribution</strong> (abattre des cloisons ou un
        mur porteur), et la <strong>région</strong>.
      </p>
      <p>
        Tu veux redistribuer les pièces ?{" "}
        <Link href="/faire-dessiner-plan-maison">Fais dessiner le plan 2D</Link>{" "}de l&apos;existant et du projet, pour
        comparer les devis sur la même base. Tu n&apos;as pas encore acheté ?{" "}
        <Link href="/avis-travaux-avant-achat">Fais regarder les travaux avant ton offre</Link>.
      </p>

      <VillesLink />

      <LeviersPrix />

      <h2>Et une maison ?</h2>
      <p>
        La maison porte des postes que l&apos;appartement n&apos;a pas (toiture, façade, charpente).{" "}
        <Link href="/guides/prix-renovation-maison" className="font-medium text-brand-600 hover:underline">
          Voir le prix d&apos;une rénovation de maison au m²
        </Link>.
      </p>

      <Faq items={faq} />
    </>
  );
}

/** Corps « maison ». */
function BodyMaison() {
  const grille = prixNational();
  const g = (v: string) => grille.find((x) => x.v === v)!;
  const complete = g("complete");
  const lourde = g("lourde");
  // Matrice surface × ampleur (mêmes contraintes que le guide appartement : totaux TTC, pas de €/m²).
  const matrice = [80, 100, 120, 150, 200].map((surface) => ({
    surface,
    cells: grille.map((l) => estim("", "Maison", surface, l.v).ttc),
  }));

  const faq = faqMaison();

  return (
    <>
      <p className="lead">
        En {ANNEE_PRIX}, rénover une maison coûte en moyenne <strong>{euro(complete.maisonM2)}/m²</strong>{" "}pour une{" "}
        <strong>rénovation complète</strong>, et jusqu&apos;à <strong>{euro(lourde.maisonM2)}/m²</strong>{" "}pour une{" "}
        <strong>rénovation lourde</strong>{" "}incluant l&apos;enveloppe (toiture, façade, charpente). Plus cher qu&apos;un
        appartement, car la maison porte tout le bâti.
      </p>

      <h2>Prix au m² d&apos;une rénovation de maison par ampleur</h2>
      <div className="tw">
      <table>
        <thead>
          <tr><th>Ampleur des travaux</th><th>Prix au m² (TTC)</th></tr>
        </thead>
        <tbody>
          {grille.map((l) => (
            <tr key={l.v}><td>{l.labelMaison}</td><td className="num">{euro(l.maisonM2)}</td></tr>
          ))}
        </tbody>
      </table>
      </div>
      <p className="note">Prix TTC indicatifs, moyenne nationale, finition standard, marge ±15&nbsp;%. Base : maison 100 m².</p>

      <h2>Budget total selon la surface et l&apos;ampleur</h2>
      <p>
        Le prix au m² ci-dessus est calculé sur une maison de 100 m². Il baisse quand la surface
        augmente, parce qu&apos;une partie du budget (cuisine, salles de bain, tableau électrique,
        chaudière) ne dépend pas de la surface. Voici les budgets totaux, croisés avec l&apos;ampleur.
      </p>
      <div className="tw matrice">
      <table>
        <thead>
          <tr>
            <th>Surface</th>
            {grille.map((l) => <th key={l.v}>{l.labelMaison}</th>)}
          </tr>
        </thead>
        <tbody>
          {matrice.map((r) => (
            <tr key={r.surface}>
              <td>{r.surface} m²</td>
              {r.cells.map((c, i) => <td key={i} className="num">{euro(c)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      <p className="note">
        Budgets TTC, finition standard, travaux confiés à des artisans, marge ±15&nbsp;% sur chaque
        montant. Chaque cellule est une estimation complète rejouée par le moteur AVYORA sur la
        surface et l&apos;ampleur de sa ligne.
      </p>

      <Cta label="Estime ta maison en 2 minutes" />

      <h2>Les postes spécifiques à la maison</h2>
      <p>Ce sont eux qui creusent l&apos;écart avec l&apos;appartement, surtout en rénovation lourde :</p>
      <ul>
        <li><strong>Toiture</strong> — réfection de couverture, démoussage, gouttières.</li>
        <li><strong>Charpente</strong> — traitement ou remplacement.</li>
        <li><strong>Façade</strong> — enduit, crépi, peinture, parfois isolation extérieure (ITE).</li>
        <li><strong>Isolation des combles</strong> — le meilleur rapport gain/€ sur une maison.</li>
        <li><strong>Menuiseries extérieures</strong> — plus nombreuses qu&apos;en appartement.</li>
      </ul>

      <h2>Cas de la maison ancienne</h2>
      <p>
        Une maison ancienne (avant 1975, souvent non isolée) cumule les chantiers : <strong>isolation</strong> à reprendre,{" "}
        <strong>réseaux</strong> électriques et de plomberie à refaire, parfois <strong>humidité</strong>{" "}ou assainissement.
        On bascule vite sur une réno lourde — mais c&apos;est aussi là que les <strong>aides</strong>{" "}(MaPrimeRénov&apos;,
        CEE) réduisent le plus la note sur les postes énergétiques.
      </p>

      <VillesLink />

      <LeviersPrix />

      <h2>Et un appartement ?</h2>
      <p>
        <Link href="/guides/prix-renovation-appartement" className="font-medium text-brand-600 hover:underline">
          Voir le prix d&apos;une rénovation d&apos;appartement au m²
        </Link>.
      </p>

      <h2>Une maison à rénover pour la revendre ?</h2>
      <p>
        Tout se joue avant l&apos;offre : chiffrer les travaux poste par poste, avec une marge pour les imprévus.{" "}
        <Link href="/accompagnement-achat-revente" className="font-medium text-brand-600 hover:underline">
          Fais-toi accompagner par quelqu&apos;un qui a acheté, rénové et revendu des maisons
        </Link>{" "}: le premier appel est gratuit. Pour une maison que tu achètes pour y vivre,{" "}
        <Link href="/avis-travaux-avant-achat" className="font-medium text-brand-600 hover:underline">l&apos;avis travaux avant achat</Link>{" "}
        fait le point sur les travaux en un appel, avant ton offre.
      </p>

      <Faq items={faq} />
    </>
  );
}


/* ── Guide : ordre des travaux ───────────────────────────────────────────────── */
/* Les 9 phases suivent l'ordre des lots du moteur (lib/seo-projets / chantierTasks) : démolition →
   gros œuvre → hors d'eau → hors d'air → second œuvre → finitions. Rien d'inventé ici, c'est la
   séquence que le chiffrage utilise déjà. */
const PHASES_TRAVAUX = [
  { n: 1, titre: "Démolition et curage", quoi: "Déposer cloisons, revêtements, anciens réseaux, sanitaires.", pourquoi: "On ne construit rien tant qu'on n'a pas vu ce qu'il y a derrière. C'est là que les mauvaises surprises apparaissent — et il vaut mieux qu'elles apparaissent avant d'avoir commandé la cuisine." },
  { n: 2, titre: "Gros œuvre et maçonnerie", quoi: "Ouvertures dans les murs, linteaux, reprises de structure, dalle, chape.", pourquoi: "Tout ce qui touche à la structure passe en premier : percer un mur porteur après avoir posé le parquet, c'est refaire le parquet." },
  { n: 3, titre: "Charpente et couverture", quoi: "Réparer ou refaire la charpente, la couverture, les gouttières.", pourquoi: "C'est la mise hors d'eau. Tant que le toit fuit, tout ce qu'on pose en dessous est menacé." },
  { n: 4, titre: "Menuiseries extérieures", quoi: "Fenêtres, portes-fenêtres, porte d'entrée, volets.", pourquoi: "C'est la mise hors d'air. Le chantier devient chauffable et sécurisé — condition pour que les enduits et peintures sèchent correctement." },
  { n: 5, titre: "Cloisons et distribution", quoi: "Monter les nouvelles cloisons, créer les faux plafonds.", pourquoi: "On fige les volumes avant de passer les réseaux : les prises se posent dans des murs qui existent." },
  { n: 6, titre: "Réseaux et isolation", quoi: "Électricité, plomberie, ventilation, puis isolation et doublage.", pourquoi: "Les gaines passent avant d'être refermées. Une fois le placo posé, chaque oubli devient une saignée." },
  { n: 7, titre: "Sols", quoi: "Chape, ragréage, carrelage, parquet, sol souple.", pourquoi: "Après les travaux salissants, avant les finitions. Poser le sol trop tôt, c'est le protéger — puis l'abîmer quand même." },
  { n: 8, titre: "Façade et extérieur", quoi: "Ravalement, enduit, isolation par l'extérieur, bardage.", pourquoi: "Souvent groupé avec la toiture pour mutualiser l'échafaudage — c'est là qu'on économise le plus en anticipant." },
  { n: 9, titre: "Finitions et équipements", quoi: "Peinture, menuiseries intérieures, cuisine, sanitaires, nettoyage.", pourquoi: "En dernier, quand plus personne ne traverse la pièce avec une disqueuse." },
];

const ERREURS_ORDRE = [
  { err: "Poser les sols avant les réseaux", cout: "Saignées dans un sol neuf, ou faux plafond pour rattraper. On refait le sol." },
  { err: "Peindre avant la fin des travaux salissants", cout: "Reprises généralisées. La peinture est le dernier poste, toujours." },
  { err: "Installer la cuisine avant la mise hors d'air", cout: "Meubles exposés à l'humidité, panneaux qui gonflent." },
  { err: "Isoler avant d'avoir traité l'humidité", cout: "L'isolant s'imbibe et perd son efficacité. Il faut le déposer et recommencer." },
  { err: "Refaire la façade avant la toiture", cout: "Deux échafaudages au lieu d'un, et une façade neuve salie par le chantier du toit." },
];

function BodyOrdre() {
  return (
    <>
      <p className="lead">
        L&apos;ordre des travaux n&apos;est pas une question de confort : c&apos;est ce qui décide si tu
        paies chaque poste une fois ou deux. La règle tient en une phrase — <strong>on va du plus
        structurel au plus fragile</strong>, et on ne referme jamais un mur avant d&apos;avoir fait passer
        ce qui doit y passer.
      </p>

      <h2>Les 9 phases, dans l&apos;ordre</h2>
      <p>
        C&apos;est la séquence que suit le chiffrage AVYORA lot par lot. Selon ton projet, certaines
        phases sautent — mais leur ordre relatif, lui, ne change pas.
      </p>
      {/* Une séquence d'étapes est une liste ORDONNÉE : c'est le balisage que Google attend pour
          un contenu « étapes », et le site n'avait aucun <ol>. Le numéro vient du marqueur de
          liste, il n'est donc plus écrit dans le titre — sinon il apparaîtrait deux fois. */}
      <ol className="etapes">
        {PHASES_TRAVAUX.map((p) => (
          <li key={p.n} className="phase">
            <h3>{p.titre}</h3>
            <p><strong>Ce qu&apos;on fait :</strong> {p.quoi}</p>
            <p><strong>Pourquoi à ce moment :</strong> {p.pourquoi}</p>
          </li>
        ))}
      </ol>

      <h2>Les inversions qui coûtent cher</h2>
      <div className="tw">
      <table>
        <thead><tr><th>L&apos;erreur</th><th>Ce qu&apos;elle coûte</th></tr></thead>
        <tbody>
          {ERREURS_ORDRE.map((e) => (
            <tr key={e.err}><td><strong>{e.err}</strong></td><td>{e.cout}</td></tr>
          ))}
        </tbody>
      </table>
      </div>

      <h2>Les trois jalons à retenir</h2>
      <p>
        Si tu ne retiens qu&apos;une chose, retiens ces trois portes que le chantier franchit dans
        cet ordre :
      </p>
      <ol>
        <li><strong>Hors d&apos;eau</strong> — le toit ne fuit plus (phase 3). Rien d&apos;intérieur ne commence sérieusement avant.</li>
        <li><strong>Hors d&apos;air</strong> — les menuiseries sont posées (phase 4, voir le{" "}<Link href="/prix-travaux/remplacement-fenetres">prix d&apos;un changement de fenêtre</Link>). Le bâtiment devient chauffable, les enduits peuvent sécher.</li>
        <li><strong>Avant fermeture</strong> — le dernier moment pour faire passer un câble ou un tuyau (phase 6). Après, chaque oubli se paie en démolition.</li>
      </ol>
      <p>
        Tu veux un <Link href="/accompagnement-travaux">plan d&apos;attaque de ton chantier</Link>{" "}adapté à ton
        projet ? Un ancien chef de chantier peut le construire avec toi, le premier appel est gratuit.
      </p>
      <p>
        Tu ne peux pas être sur place pendant les travaux ?{" "}
        <Link href="/suivi-de-chantier">Le suivi de chantier à distance</Link>{" "}fait le point chaque semaine en visio.
        Et pour savoir quoi vérifier avant de refermer les murs,{" "}
        <Link href="/conseil-technique-travaux">demande un conseil technique</Link>.
      </p>

      <Cta label="Chiffrer ta rénovation, lot par lot" />

      <h2>Et si tu fais une partie toi-même ?</h2>
      <p>
        L&apos;auto-rénovation change le calendrier, pas l&apos;ordre. Deux points d&apos;attention :
        les postes que tu gardes doivent s&apos;insérer <strong>sans bloquer les artisans</strong>{" "}—
        un plaquiste qui attend ton isolation pendant trois week-ends, c&apos;est un planning qui
        dérape. Et l&apos;électricité comme le gaz relèvent d&apos;obligations de conformité :
        l&apos;estimateur te laisse choisir poste par poste entre « fait faire » et « je le fais »,
        mais ce choix-là mérite réflexion.
      </p>

      <Faq items={faqOrdre()} />
      <GuidesPratiques sauf="ordre-travaux-renovation" />
      <VillesLink />
    </>
  );
}

function faqOrdre() {
  return [
    { q: "Par quoi commencer une rénovation complète ?", a: "Par la démolition et le curage : déposer cloisons, revêtements et anciens réseaux. C'est ce qui révèle l'état réel du bien, avant d'avoir engagé des commandes." },
    { q: "Quand poser les fenêtres dans une rénovation ?", a: "Après la toiture et avant le second œuvre intérieur. Les menuiseries assurent la mise hors d'air : le chantier devient chauffable et les enduits peuvent sécher correctement." },
    { q: "Faut-il isoler avant ou après l'électricité ?", a: "Après. Les gaines électriques et les réseaux passent en premier, l'isolation et le doublage viennent les refermer. L'inverse oblige à rouvrir." },
    { q: "Quand poser le carrelage ou le parquet ?", a: "En phase 7, après les réseaux et l'isolation, avant les finitions. Assez tard pour ne pas subir les travaux salissants, assez tôt pour que les plinthes et les portes s'ajustent dessus." },
    { q: "Combien de temps dure une rénovation complète ?", a: "Cela dépend entièrement de l'ampleur et de la coordination des corps d'état. AVYORA chiffre le budget, pas la durée : demande un planning à chaque artisan et vérifie qu'ils s'enchaînent." },
  ];
}

/* ── Guide : vérifier un devis ───────────────────────────────────────────────── */
/* Les prix repères sont LUS dans le catalogue via posteRef() (finition standard, HT, fourni-posé).
   Ils ne peuvent donc pas diverger du moteur. */
const REPERES = [
  "Peinture des murs", "Peinture des plafonds", "Sol stratifié (imitation bois)", "Carrelage au sol",
  "Faïence / carrelage mural", "Monter une cloison", "Isolation des murs par l'intérieur",
  "Isolation des combles perdus (soufflage)", "Rénovation électrique complète",
  "Changer / mettre aux normes le tableau", "Porte intérieure battante", "Enlever un revêtement de sol",
];

const ALERTES = [
  { t: "Un prix global, sans détail", d: "« Rénovation complète : 48 000 € ». Impossible à vérifier, impossible à comparer, et impossible de retirer un poste pour faire baisser la note. Exige le détail par poste, avec quantité et prix unitaire." },
  { t: "Des quantités absentes ou rondes", d: "« Peinture : forfait ». Une peinture se chiffre au m². Si la surface n'apparaît pas, tu ne peux pas savoir si elle est juste — et un écart de 30 m² passe inaperçu." },
  { t: "Un poste que tu n'as pas demandé", d: "Ça arrive, et c'est parfois justifié (un support à reprendre). Mais cela doit être dit et expliqué, pas glissé dans la liste." },
  { t: "Un poste manquant", d: "Plus dangereux qu'un poste cher : la dépose de l'ancien sol, l'évacuation des gravats, les raccords après percement. Absents du devis, ils reviendront en cours de chantier au prix fort." },
  { t: "Un acompte élevé", d: "Un acompte se pratique, mais un artisan qui réclame la moitié avant d'avoir commencé mérite au minimum une question." },
  { t: "Une TVA à 20\u00a0% sur tout", d: "En rénovation d'un logement de plus de deux ans, la plupart des postes relèvent de 10\u00a0%, et les travaux d'amélioration énergétique de 5,5\u00a0%. Une TVA uniformément à 20\u00a0% doit être justifiée." },
];

function BodyDevis() {
  const reperes = REPERES.map((n) => posteRef(n)).filter((x): x is NonNullable<typeof x> => x != null);
  return (
    <>
      <p className="lead">
        Un devis de travaux n&apos;est pas qu&apos;un prix : c&apos;est la description de ce qui sera fait.
        La plupart des mauvaises surprises ne viennent pas d&apos;une ligne trop chère, mais d&apos;une
        <strong> ligne absente</strong>. Voici comment lire un devis, et des prix repères pour situer
        chaque ligne.
      </p>

      <h2>Ce qu&apos;un devis doit contenir</h2>
      <p>
        Avant même de regarder les montants, vérifie que le document te permet de comparer. Un devis
        exploitable identifie clairement l&apos;entreprise (raison sociale, adresse, SIRET, assurance
        décennale pour les travaux qui la requièrent) et détaille&nbsp;:
      </p>
      <ul>
        <li>chaque poste <strong>décrit précisément</strong> — « peinture murs, 2 couches, acrylique mate » et non « peinture » ;</li>
        <li>la <strong>quantité et l&apos;unité</strong> (m², ml, unité, forfait) ;</li>
        <li>le <strong>prix unitaire</strong>, et pas seulement le total de la ligne ;</li>
        <li>le <strong>taux de TVA</strong> appliqué par poste ;</li>
        <li>ce qui est <strong>fourni par l&apos;entreprise</strong> et ce qui reste à ta charge ;</li>
        <li>les <strong>conditions</strong> : durée de validité, délai d&apos;exécution, échéancier de paiement.</li>
      </ul>
      <p className="note">
        Cette liste te sert à comparer et à te protéger ; elle ne remplace pas un conseil juridique.
        Les obligations légales exactes dépendent de la nature et du montant des travaux.
      </p>

      <h2>Prix repères par poste</h2>
      <p>
        Ces montants viennent du référentiel AVYORA : <strong>fourni-posé, hors taxes, finition
        standard</strong>, au niveau national. Ils servent à situer une ligne — pas à contester un
        devis au centime. Un écart de 20&nbsp;% s&apos;explique très bien (accès difficile, support à
        reprendre, région). Un écart de 200&nbsp;% mérite une question.
      </p>
      <div className="tw">
      <table>
        <thead><tr><th>Poste</th><th>Prix repère</th><th>Fourniture seule</th></tr></thead>
        <tbody>
          {reperes.map((r) => (
            <tr key={r.nom}>
              <td>{r.nom}<br /><span className="note">{catT("fr", "corps", r.lot)}</span></td>
              <td className="num">{euro(r.fp)} / {r.unite === "m2" ? "m²" : r.unite}</td>
              <td className="num">{r.sm != null ? `${euro(r.sm)} / ${r.unite === "m2" ? "m²" : r.unite}` : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      <p className="note">
        Colonne « fourniture seule » : le coût des matériaux si tu poses toi-même. L&apos;écart avec
        le fourni-posé te donne la part de main-d&apos;œuvre. Pour le détail d&apos;un corps d&apos;état,
        voir les <Link href="/prix-poste">prix par corps d&apos;état</Link>. Prix mis à jour le {PRIX_MAJ_FR} —{" "}
        <Link href="/methodologie">comment ils sont établis</Link>.
      </p>

      <h2>Les six signaux d&apos;alerte</h2>
      {ALERTES.map((a) => (
        <div key={a.t} className="phase">
          <h3>{a.t}</h3>
          <p>{a.d}</p>
        </div>
      ))}

      <Cta label="Chiffrer ton projet pour comparer les devis" />

      <h2>Comparer plusieurs devis sans se tromper</h2>
      <p>
        Comparer deux totaux ne veut rien dire tant que les deux devis ne couvrent pas le même
        périmètre. La méthode qui marche&nbsp;:
      </p>
      <ul>
        <li><strong>Aligne les périmètres d&apos;abord.</strong> Liste les postes du devis le plus détaillé, puis cherche-les dans l&apos;autre. Les lignes manquantes expliquent souvent tout l&apos;écart.</li>
        <li><strong>Compare poste à poste, pas totaux à totaux.</strong> Un devis peut être moins cher sur la peinture et bien plus cher sur l&apos;électricité.</li>
        <li><strong>Vérifie qui fournit quoi.</strong> Un devis « pose seule » sera toujours moins cher — et ce n&apos;est pas le même service.</li>
        <li><strong>Demande les postes absents par écrit.</strong> « La dépose de l&apos;ancien carrelage est-elle comprise ? » Une réponse écrite vaut engagement.</li>
        <li><strong>Méfie-toi du devis nettement le moins cher.</strong> Neuf fois sur dix, il ne contient pas la même chose — le reste arrive en avenant.</li>
      </ul>
      <p>
        Un doute sur un devis précis ?{" "}
        <Link href="/relecture-devis-travaux">Fais-le relire par quelqu&apos;un qui a écrit des devis</Link>{" "}: le premier appel est
        gratuit.
      </p>
      <p>
        Pas encore de devis ?{" "}
        <Link href="/estimation-budget-travaux">Fais vérifier ton budget poste par poste</Link>{" "}avant de consulter les
        artisans. Une fois le devis signé,{" "}
        <Link href="/suivi-budget-travaux">le suivi de budget</Link>{" "}compare chaque facture à ce qui était prévu.
      </p>

      <Faq items={faqDevis()} />
      <GuidesPratiques sauf="verifier-devis-travaux" />
      <VillesLink />
    </>
  );
}

function faqDevis() {
  return [
    { q: "Comment savoir si un devis de travaux est trop cher ?", a: "Compare poste par poste à des prix repères plutôt que le total à un autre total. Un écart de 20\u00a0% sur une ligne s'explique souvent (accès, support, région) ; un écart de 200\u00a0% mérite une explication écrite." },
    { q: "Que doit obligatoirement contenir un devis ?", a: "L'identification de l'entreprise, le détail de chaque poste avec quantité, unité et prix unitaire, le taux de TVA, ce qui est fourni, la durée de validité et les conditions de paiement. Sans prix unitaires, un devis n'est pas comparable." },
    { q: "Un devis est-il payant ?", a: "Le plus souvent il est gratuit, mais un devis impliquant un déplacement long ou une étude technique peut être facturé. Cela doit t'être annoncé avant." },
    { q: "Quel est le poste le plus souvent oublié dans un devis ?", a: "La dépose et l'évacuation : enlever l'ancien sol, sortir les gravats, reboucher après percement. Ces postes existent bel et bien et reviennent en cours de chantier s'ils ne sont pas chiffrés au départ." },
    { q: "Peut-on négocier un devis de travaux ?", a: "On négocie plus efficacement le périmètre que le prix : retirer un poste, en réaliser un soi-même, décaler une phase. Demander « un geste » sur un total détaillé aboutit rarement." },
  ];
}


/* ── Guide : faire soi-même ou faire faire ─────────────────────────────────────
   Toutes les valeurs sont LUES dans le catalogue à l'exécution (part de MO par lot, nombre de
   postes, prix repères). Aucun chiffre en dur : un nombre figé mentirait à la première révision. */
function BodyDIY() {
  const stats = catalogueStats();
  const parLot = partMainOeuvreParLot();
  const sansF = postesSansFourniture();
  const top = parLot.slice(0, 6);
  const bas = parLot.slice(-4).reverse();
  const peinture = posteRef("Peinture des murs");
  const carrelage = posteRef("Carrelage au sol");
  const cuisine = posteRef("Cuisine complète neuve — tout compris");
  const lotsSansF = [...new Set(sansF.map((x) => x.lot))];

  return (
    <>
      <p className="lead">
        On lit partout qu&apos;on économise « environ 30&nbsp;% » en faisant ses travaux soi-même. Ce
        chiffre ne veut rien dire : l&apos;économie dépend entièrement du poste. Sur certains, la
        main-d&apos;œuvre représente les trois quarts de la facture ; sur d&apos;autres, à peine le
        tiers. Voici le calcul, lot par lot.
      </p>

      <h2>La vraie question : quelle part du prix est du geste</h2>
      <p>
        Un prix de travaux se décompose en deux choses : ce qu&apos;on achète et ce qu&apos;on fait.
        Le référentiel AVYORA porte les deux pour <strong>{stats.avecFourniture} postes sur{" "}
        {stats.postes}</strong> ({stats.pctAvec}{" "}%) : un prix fourni-posé et un prix fourniture seule.
        L&apos;écart entre les deux, c&apos;est exactement ce que tu ne paies pas si tu le fais
        toi-même.
      </p>
      <p>
        Les {stats.sansFourniture}{" "}postes restants n&apos;ont pas de prix fourniture parce
        qu&apos;il n&apos;y a rien à acheter : ce sont des prestations pures — études, diagnostics,
        démarches, raccordements. Faire soi-même n&apos;y a aucun sens.
      </p>

      <h2>La part de main-d&apos;œuvre, lot par lot</h2>
      <p>
        Part du prix fourni-posé qui correspond à la pose, calculée sur l&apos;ensemble des postes du
        lot. Plus le pourcentage est élevé, plus faire soi-même rapporte.
      </p>
      <div className="tw">
        <table>
          <thead><tr><th>Corps d&apos;état</th><th>Part main-d&apos;œuvre</th><th>Postes concernés</th></tr></thead>
          <tbody>
            {parLot.map((l) => (
              <tr key={l.lot}>
                <td>{catT("fr", "corps", l.lot)}</td>
                <td className="num">{l.partMO}&nbsp;%</td>
                <td className="num">{l.avecFourniture} / {l.postes}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">
        Calculé depuis le référentiel AVYORA, mis à jour le {PRIX_MAJ_FR} —{" "}
        <Link href="/methodologie">voir la méthode</Link>.
      </p>

      <h2>Les postes où faire soi-même rapporte le plus</h2>
      <p>
        En tête : {top.map((l, i) => <span key={l.lot}>{i > 0 ? ", " : ""}<strong>{catT("fr", "corps", l.lot).toLowerCase()}</strong> ({l.partMO}&nbsp;%)</span>)}.
        Ce sont des travaux à faible technicité et à forte intensité de temps — exactement ce
        qu&apos;un particulier motivé peut absorber.
      </p>
      <p>
        Concrètement :{" "}
        {peinture && <>la peinture des murs revient à <strong>{peinture.fp} €/m²</strong> posée contre <strong>{peinture.sm} €/m²</strong> de fournitures. </>}
        {carrelage && <>Le carrelage au sol : <strong>{carrelage.fp} €/m²</strong> posé contre <strong>{carrelage.sm} €/m²</strong> de matériaux. </>}
        Sur un logement entier, l&apos;écart se compte en milliers d&apos;euros — au prix de tes
        week-ends.
      </p>

      <h2>Ceux où ça ne rapporte presque rien</h2>
      <p>
        À l&apos;autre bout : {bas.map((l, i) => <span key={l.lot}>{i > 0 ? ", " : ""}<strong>{catT("fr", "corps", l.lot).toLowerCase()}</strong> ({l.partMO}&nbsp;%)</span>)}.
        Ici le prix est dominé par le produit, pas par la pose.
        {cuisine && <> Une cuisine complète est chiffrée <strong>{cuisine.fp} €/ml</strong> posée contre <strong>{cuisine.sm} €/ml</strong> de meubles : monter soi-même ne déplace qu&apos;une petite part du total (voir le{" "}<Link href="/prix-travaux/renovation-cuisine">prix d&apos;une rénovation de cuisine</Link>).</>}
      </p>
      <p>
        La conclusion est contre-intuitive mais solide : <strong>plus un poste est cher, moins il est
        rentable de le faire soi-même</strong>. On économise sur le temps, pas sur la matière.
      </p>

      <h2>Les lots qui engagent plus que ton budget</h2>
      <p>
        Certains travaux ne relèvent pas seulement de l&apos;arbitrage économique. Les faire
        soi-même reste possible, à condition de savoir faire, de faire vérifier ce qui doit
        l&apos;être et d&apos;accepter que ce poste sorte de la garantie décennale.
      </p>
      <ul>
        <li>
          <strong>L&apos;électricité et le gaz</strong>{" "}engagent ta sécurité et la conformité de
          l&apos;installation : une installation électrique suit la norme NF C 15-100, et une
          installation de gaz neuve ou modifiée doit être certifiée conforme avant la mise en gaz.
        </li>
        <li>
          <strong>La structure</strong>{" "}(mur porteur, charpente, toiture) : une étude est conseillée
          avant d&apos;ouvrir ou de modifier quoi que ce soit, car c&apos;est le bâtiment qui est en jeu.
        </li>
        <li>
          <strong>Une pompe à chaleur ou une climatisation</strong>{" "}se pose soi-même ; dès qu&apos;il
          faut raccorder ou charger le circuit de fluide frigorigène (modèle split), la mise en
          service demande un professionnel titulaire de l&apos;attestation de capacité.
        </li>
        <li>
          <strong>L&apos;amiante et le plomb</strong>, eux, relèvent d&apos;entreprises certifiées et
          d&apos;une évacuation réglementée : l&apos;estimateur ne les propose pas en « je le fais ».
        </li>
      </ul>
      <p>
        Ce guide ne donne volontairement aucun mode opératoire sur ces sujets.
      </p>
      <p>
        Point rarement dit : <strong>un poste que tu réalises toi-même n&apos;est couvert par
        aucune garantie décennale</strong>. Si le sinistre vient de là, tu en réponds seul, et
        ton assureur peut t&apos;opposer un défaut de couverture. Cela vaut d&apos;être vérifié
        auprès de lui avant de commencer, pas après.
      </p>
      <p className="note">
        Lots sans prix fourniture dans le référentiel, donc non basculables en « je le fais » :{" "}
        {lotsSansF.map((l) => catT("fr", "corps", l)).join(", ")}. Détail poste par poste : <Link href="/prix-poste">prix par corps d&apos;état</Link>.
      </p>

      <h2>Ce que l&apos;économie annoncée oublie</h2>
      <ul>
        <li>
          <strong>La TVA.</strong>{" "}C&apos;est le coût caché le plus systématiquement ignoré. Sur une
          facture d&apos;artisan en rénovation, les travaux relèvent d&apos;un taux réduit. Les
          matériaux que tu achètes seul sont, eux, à <strong>20&nbsp;%</strong>. L&apos;estimateur
          applique cette règle automatiquement : une partie de l&apos;économie de main-d&apos;œuvre
          est reprise par l&apos;écart de TVA.
        </li>
        <li><strong>La location de matériel.</strong> Ponceuse, échafaudage roulant, carrelette, malaxeur : facturés à la journée, ils s&apos;accumulent sur un chantier qui dure.</li>
        <li><strong>L&apos;évacuation.</strong> Benne, déchetterie, allers-retours : un artisan l&apos;inclut dans son prix, toi non.</li>
        <li><strong>Les reprises.</strong> Un travail à reprendre coûte deux fois — et un artisan appelé pour rattraper facture plus cher qu&apos;un artisan appelé dès le départ.</li>
        <li><strong>Ton temps.</strong> Il n&apos;a pas de prix au bilan, mais il en a un dans ta vie. Un logement entier repeint, c&apos;est des dizaines d&apos;heures.</li>
      </ul>

      <h2>Comment arbitrer, poste par poste</h2>
      <p>
        La bonne méthode n&apos;est pas de choisir « tout soi-même » ou « tout artisan », mais de
        trancher ligne par ligne. Trois critères suffisent : la part de main-d&apos;œuvre du poste
        (le tableau ci-dessus), ta capacité réelle à le faire proprement, et l&apos;effet sur le
        planning — un poste que tu retardes bloque les artisans qui viennent après, et{" "}
        <Link href="/guides/ordre-travaux-renovation">l&apos;ordre des travaux</Link> ne se négocie pas.
      </p>
      <p>
        L&apos;estimateur AVYORA permet exactement cet arbitrage : pour chaque poste, tu choisis
        « fait faire » ou « je le fais », et le total se recalcule avec la bonne TVA et la bonne part
        de main-d&apos;œuvre. Sur un poste de maçonnerie, de charpente, de couverture ou de
        menuiseries extérieures pris soi-même, la ligne rappelle qu&apos;il sort de la garantie
        décennale.
      </p>
      <p>
        Tu fais une partie toi-même et tu veux la faire juste du premier coup ?{" "}
        <Link href="/conseil-technique-travaux">Un conseil technique de quelqu&apos;un qui a rénové des maisons de ses mains</Link>{" "}: le bon
        matériau, la bonne méthode et ce qu&apos;il faut vérifier avant de refermer.
      </p>

      <Cta label="Comparer les deux scénarios sur ton projet" />

      <Faq items={faqDIY()} />
      <GuidesPratiques sauf="faire-soi-meme-ou-artisan" />
      <VillesLink />
    </>
  );
}

function faqDIY() {
  const s = catalogueStats();
  const parLot = partMainOeuvreParLot();
  const meilleur = parLot[0], pire = parLot[parLot.length - 1];
  return [
    { q: "Combien économise-t-on en faisant ses travaux soi-même ?", a: `Cela dépend entièrement du poste. Sur le référentiel AVYORA, la part de main-d'œuvre va d'environ ${pire.partMO}\u00a0% (${catT("fr", "corps", pire.lot).toLowerCase()}) à ${meilleur.partMO}\u00a0% (${catT("fr", "corps", meilleur.lot).toLowerCase()}). Un pourcentage unique d'économie n'a donc aucun sens : il faut raisonner poste par poste.` },
    { q: "Quels travaux peut-on faire soi-même sans risque ?", a: "La peinture, la pose de sols souples ou stratifiés, la dépose et le curage sont accessibles à un particulier soigneux. L'électricité, le gaz, la structure porteuse et la charpente restent possibles, mais ils engagent la sécurité et la conformité : un poste fait soi-même sort de la garantie décennale, une étude est conseillée pour la structure, et une installation électrique ou de gaz doit être conforme. L'amiante et le plomb relèvent d'entreprises certifiées." },
    { q: "Paie-t-on plus de TVA quand on achète les matériaux soi-même ?", a: "Oui, et c'est le coût caché le plus souvent oublié. Les travaux facturés par un artisan en rénovation relèvent d'un taux réduit, tandis que les matériaux achetés directement par un particulier sont à 20\u00a0%. Une partie de l'économie de main-d'œuvre est donc reprise par l'écart de TVA." },
    { q: "Un travail fait soi-même est-il couvert par la garantie décennale ?", a: "Non. La garantie décennale couvre l'entreprise qui a réalisé l'ouvrage : un poste que tu réalises toi-même n'est couvert par personne. En cas de sinistre lié à ce poste, tu en réponds seul. Vérifie ta situation auprès de ton assureur avant de commencer." },
    { q: "Sur quels postes faire soi-même rapporte-t-il le moins ?", a: `Sur ceux où le prix est dominé par le produit et non par la pose : ${parLot.slice(-3).map((l) => catT("fr", "corps", l.lot).toLowerCase()).join(", ")}. Plus un poste est cher à l'achat, moins le faire soi-même déplace le total.` },
    { q: "Combien de postes du référentiel peut-on basculer en « je le fais » ?", a: `${s.avecFourniture} sur ${s.postes} (${s.pctAvec}\u00a0%) portent un prix fourniture seule et peuvent donc être arbitrés. Les ${s.sansFourniture} autres sont des prestations pures — études, diagnostics, démarches, raccordements — où il n'y a rien à acheter.` },
  ];
}

/* ── Guide « calculer un budget travaux » ────────────────────────────────────
   Le chapitre qui manque à /methodologie : celle-ci explique d'où viennent les PRIX, pas d'où
   viennent les QUANTITÉS. Or c'est la moitié du calcul, et c'est la partie que personne d'autre
   ne publie — parce que personne d'autre ne calcule.
   ⚠️ Toutes les quantités affichées ici sont REJOUÉES par `autoQty()` au rendu. Aucune n'est
   écrite en dur : si une règle du moteur change, cette page change avec elle ou elle ment. */
const CTX_APPART = { ...defaultCtx(), surface: 70, surfaceSol: 70, hauteur: 2.5, niveaux: 1, pieces: 4, sdb: 1, wc: 1 };
const CTX_MAISON = { ...defaultCtx(), surface: 120, surfaceSol: 80, hauteur: 2.5, niveaux: 2, pieces: 5, sdb: 2, wc: 2 };

const REGLES: { poste: string; regle: string }[] = [
  { poste: "Peinture des murs", regle: "surface habitable × hauteur sous plafond" },
  { poste: "Peinture des plafonds", regle: "surface habitable" },
  { poste: "Ratissage léger", regle: "surface × (hauteur + 1) — les murs plus le plafond" },
  { poste: "Carrelage au sol", regle: "60\u00a0% de la surface (pièces humides et de passage)" },
  { poste: "Parquet bois", regle: "40\u00a0% de la surface (pièces de vie et chambres)" },
  { poste: "Plinthes", regle: "4 × √(surface × nombre de pièces) — le périmètre cumulé" },
  { poste: "Spots encastrés (LED)", regle: "un spot pour 2 m²" },
  { poste: "Faïence / carrelage mural", regle: "12 m² par salle de bain" },
  { poste: "Monter une cloison", regle: "35\u00a0% de la surface" },
  { poste: "Réfection couverture tuiles (dépose + écran + liteaux)", regle: "emprise au sol × 1,4 (la pente)" },
  { poste: "Enduit monocouche (machine)", regle: "4 × √emprise × hauteur × niveaux × 1,25" },
  { poste: "Gouttières & descentes", regle: "4 × √emprise + 4 × hauteur × niveaux" },
];

function BodyBudget() {
  const q = (ctx: Ctx, n: string) => autoQty(ctx, "", n, {}) ?? 0;
  const lignes = REGLES.map((r) => ({ ...r, a: q(CTX_APPART, r.poste), m: q(CTX_MAISON, r.poste) }));
  const faq = faqBudget();

  return (
    <>
      <p className="lead">
        Un devis d&apos;artisan, c&apos;est des prix unitaires multipliés par des quantités. Tout le
        monde discute les prix ; presque personne ne vérifie les quantités. C&apos;est pourtant là que
        se jouent les écarts les plus grossiers — et c&apos;est vérifiable, contrairement à un prix
        de marché.
      </p>

      <h2>Pourquoi les quantités ne se devinent pas</h2>
      <p>
        Une surface habitable ne dit presque rien des surfaces à traiter. Un logement de{" "}
        <strong>{CTX_APPART.surface} m²</strong> demande <strong>{lignes.find((l) => l.poste === "Peinture des murs")!.a} m²</strong>{" "}
        de peinture murale, parce qu&apos;on peint des murs, pas un sol. Une maison de{" "}
        <strong>{CTX_MAISON.surfaceSol} m² d&apos;emprise au sol</strong> porte{" "}
        <strong>{lignes.find((l) => l.poste.startsWith("Réfection couverture"))!.m} m²</strong>{" "}de toiture,
        parce qu&apos;un toit est incliné. Ces écarts ne sont pas des détails : ils décident du budget.
      </p>

      <h2>Les règles utilisées par AVYORA</h2>
      <p>
        Voici les règles réelles du moteur, avec ce qu&apos;elles donnent sur deux biens types : un
        appartement de {CTX_APPART.surface} m² de plain-pied, et une maison de {CTX_MAISON.surface} m²
        sur {CTX_MAISON.niveaux} niveaux ({CTX_MAISON.surfaceSol} m² au sol).
      </p>
      <div className="tw matrice">
        <table>
          <thead>
            <tr>
              <th>Poste</th><th>Règle</th>
              <th>Appart. {CTX_APPART.surface} m²</th><th>Maison {CTX_MAISON.surface} m²</th>
            </tr>
          </thead>
          <tbody>
            {lignes.map((l) => (
              <tr key={l.poste}>
                <td>{l.poste}</td>
                <td>{l.regle}</td>
                <td className="num">{l.a}</td>
                <td className="num">{l.m}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">
        Quantités en m², sauf les spots (unités) et les gouttières (mètres linéaires). Elles sont
        calculées à l&apos;affichage par le moteur AVYORA, pas recopiées : si une règle change, ce
        tableau change avec elle.
      </p>

      <h2>Surface habitable et emprise au sol ne sont pas la même chose</h2>
      <p>
        C&apos;est la confusion la plus coûteuse. La <strong>surface habitable</strong>{" "}est celle qu&apos;on
        vit : elle commande la peinture, les sols, l&apos;électricité. L&apos;<strong>emprise au sol</strong>{" "}
        est l&apos;ombre du bâtiment : elle commande la toiture et la façade. Sur une maison à étage,
        la seconde vaut à peu près la moitié de la première — et se tromper de surface sur un poste
        d&apos;enveloppe double la facture annoncée.
      </p>
      <p>
        La façade suit la même logique : ce n&apos;est pas une surface, c&apos;est un périmètre multiplié
        par une hauteur. D&apos;où la racine carrée dans la formule — un bâtiment deux fois plus grand
        au sol n&apos;a que 1,4 fois plus de murs extérieurs.
      </p>

      <h2>Les pièces comptent autant que les mètres carrés</h2>
      <ul>
        <li>
          <strong>Salles de bain</strong> — chaque suite parentale porte la sienne : le moteur compte
          les salles de bain déclarées <em>plus</em>{" "}les suites. Une faïence chiffrée sur une seule
          salle de bain alors que le logement en a deux, c&apos;est {lignes.find((l) => l.poste.startsWith("Faïence"))!.a} m²
          de carrelage mural manquants.
        </li>
        <li>
          <strong>Portes et radiateurs</strong>{" "}— un par pièce. Le nombre de pièces se déduit des
          espaces déclarés (séjour, cuisine, chambres, suites, couloir, buanderie), pas d&apos;une
          typologie « T3 » qui ne dit rien de l&apos;agencement réel.
        </li>
        <li>
          <strong>Prises réseau</strong> — une par chambre et par suite, plus une au séjour.
        </li>
        <li>
          <strong>Étanchéité de douche</strong> — calculée depuis les dimensions du receveur choisi :
          le sol du bac, le fond et les deux côtés sur deux mètres de haut. Pas un forfait.
        </li>
      </ul>

      <h2>Ce que ces règles ne savent pas</h2>
      <p>
        Elles décrivent un logement ordinaire, pas le vôtre. Elles ignorent une pièce sous comble à
        la géométrie tordue, un mur de refend qui double les linéaires, un plafond à 3,50 m dans une
        seule pièce, ou des combles perdus inaccessibles. Elles ne remplacent pas une visite : elles
        donnent un ordre de grandeur <em>justifiable</em>, et un moyen de repérer une quantité
        aberrante sur un devis reçu.
      </p>
      <p>
        C&apos;est d&apos;ailleurs leur usage le plus utile : quand un artisan annonce une quantité, tu
        peux la confronter à la règle plutôt qu&apos;à ton intuition. Un écart de 10&nbsp;% est normal ;
        un facteur deux mérite une question.
      </p>

      <Cta label="Chiffrer ton projet avec ces règles" />

      <h2>Aller plus loin</h2>
      <p>
        <Link href="/methodologie">D&apos;où viennent les prix</Link> — le pendant de cette page côté
        prix unitaires, coefficients et TVA ·{" "}
        <Link href="/guides/verifier-devis-travaux">vérifier un devis de travaux</Link> ·{" "}
        <Link href="/prix-poste">le prix de chaque corps d&apos;état</Link> ·{" "}
        <Link href="/accompagnement-achat-revente">chiffrer les travaux avant d&apos;acheter pour revendre</Link> ·{" "}
        <Link href="/estimation-budget-travaux">faire vérifier ton budget par un pro</Link>
      </p>

      <GuidesPratiques sauf="calculer-budget-travaux" />
      <Faq items={faq} />
    </>
  );
}

function faqBudget() {
  const q = (ctx: Ctx, n: string) => autoQty(ctx, "", n, {}) ?? 0;
  return [
    {
      q: "Comment calculer la surface à peindre dans un logement ?",
      a: `Les murs se calculent en multipliant la surface habitable par la hauteur sous plafond, et les plafonds valent la surface habitable. Pour un logement de ${CTX_APPART.surface} m² sous ${CTX_APPART.hauteur} m, cela donne ${q(CTX_APPART, "Peinture des murs")} m² de murs et ${q(CTX_APPART, "Peinture des plafonds")} m² de plafonds.`,
    },
    {
      q: "Quelle surface de toiture pour une maison de 80 m² au sol ?",
      a: `Environ ${q(CTX_MAISON, "Réfection couverture tuiles (dépose + écran + liteaux)")} m². La règle est l'emprise au sol multipliée par 1,4 : un toit est incliné, sa surface dépasse toujours celle qu'il couvre. Attention à ne pas utiliser la surface habitable, qui compte les étages.`,
    },
    {
      q: "Pourquoi la façade ne se calcule-t-elle pas comme une surface ?",
      a: "Parce que c'est un périmètre multiplié par une hauteur. Le moteur prend quatre fois la racine carrée de l'emprise au sol, multiplie par la hauteur et par le nombre de niveaux, puis ajoute 25\u00a0% pour les retours, pignons et débords. Un bâtiment deux fois plus grand au sol n'a que 1,4 fois plus de murs extérieurs.",
    },
    {
      q: "Ces règles remplacent-elles la visite d'un artisan ?",
      a: "Non. Elles décrivent un logement ordinaire et ignorent les particularités — géométrie complexe, murs de refend, hauteurs inhabituelles. Leur usage est de donner un ordre de grandeur justifiable, et de repérer une quantité aberrante sur un devis reçu : un écart de 10\u00a0% est normal, un facteur deux mérite une question.",
    },
  ];
}

/* ── Guide : faire le plan de sa maison (07/12/2026) ─────────────────────────── */
/* Méthode, pas de prix. Les fonctions citées sont celles de l'éditeur, telles que la page /logiciel-plan-maison
   les décrit (lib/i18n/plans.ts, « Ce que tu peux faire ») : rien de promis qu'il ne fasse pas. */
const ETAPES_PLAN = [
  { titre: "Fais un croquis à main levée", quoi: "Avant de mesurer, dessine la maison sur une feuille, pièce par pièce, sans échelle. Note chaque porte, chaque fenêtre, les arrivées d'eau, le tableau électrique.", pourquoi: "C'est sur ce croquis que tu notes les mesures. Sans lui, tu reviens avec une liste de chiffres que tu ne sais plus placer." },
  { titre: "Mesure chaque mur, pièce par pièce", quoi: "Au mètre laser ou au mètre ruban, à hauteur de plinthe. Mesure les quatre murs de chaque pièce, même quand ils semblent égaux deux à deux.", pourquoi: "Les murs d'une maison ne sont presque jamais parfaitement parallèles. Deux mesures qui diffèrent de 3 cm, c'est une information, pas une erreur." },
  { titre: "Prends les diagonales", quoi: "Dans chaque pièce, mesure les deux diagonales, d'angle à angle.", pourquoi: "Si elles sont égales, la pièce est d'équerre. Sinon, c'est elles qui te permettent de la dessiner juste." },
  { titre: "Relève l'épaisseur des murs", quoi: "Mesure-la au droit d'une porte ou d'une fenêtre, là où le mur se voit en coupe. Distingue les murs extérieurs, les cloisons et les murs porteurs.", pourquoi: "Additionner les pièces sans les murs donne une maison trop petite : l'erreur la plus fréquente d'un premier plan." },
  { titre: "Place les ouvertures", quoi: "Pour chaque porte et fenêtre : sa distance à l'angle le plus proche, sa largeur, sa hauteur et, pour une fenêtre, la hauteur de l'allège. Note le sens d'ouverture des portes.", pourquoi: "Une porte qui s'ouvre du mauvais côté condamne un mur entier pour un meuble ou une cuisine." },
  { titre: "Note la hauteur sous plafond", quoi: "Une mesure par pièce, plus sous les rampants, les poutres et les soffites.", pourquoi: "Une pièce sous les toits peut avoir une grande surface au sol et peu de surface vraiment habitable." },
  { titre: "Repère les réseaux", quoi: "Arrivées et évacuations d'eau, tableau électrique, radiateurs, chaudière, conduits de ventilation et de cheminée.", pourquoi: "Ce sont eux qui décident où la cuisine et la salle de bain peuvent aller sans gros travaux." },
];

const ERREURS_PLAN = [
  { err: "Oublier l'épaisseur des murs", cout: "Le plan est trop petit, les surfaces fausses, les meubles ne rentrent plus." },
  { err: "Mesurer une seule fois chaque pièce", cout: "Une pièce qui n'est pas d'équerre est dessinée droite : les écarts se reportent sur la pièce voisine." },
  { err: "Mesurer au plafond ou sur les meubles", cout: "Corniches et plinthes faussent la mesure ; à hauteur de plinthe, mur nu, c'est plus fiable." },
  { err: "Ne pas noter le sens des portes", cout: "Le débattement de la porte mange la place prévue pour un meuble ou un équipement." },
  { err: "Arrondir au mètre près", cout: "Une cuisine ou une douche se commande au centimètre : arrondir, c'est découvrir l'écart à la livraison." },
];

function BodyPlan() {
  return (
    <>
      <p className="lead">
        Un bon plan de maison ne demande pas d&apos;être architecte : il demande de <strong>bien mesurer</strong>,
        dans le bon ordre. Voici la méthode qu&apos;on utilise sur chantier pour relever un logement existant,
        puis comment le dessiner en 2D — sur papier ou avec{" "}
        <Link href="/logiciel-plan-maison" {...clicPlan("guide")}>un logiciel de plan de maison gratuit</Link>.
      </p>

      <h2>Le matériel</h2>
      <ul>
        <li><strong>Un mètre laser</strong> pour les longueurs et les diagonales, et un mètre ruban pour les petites cotes (allèges, épaisseurs).</li>
        <li><strong>Une feuille et un crayon</strong> pour le croquis, ou des photos de chaque pièce pour vérifier plus tard.</li>
        <li><strong>Un niveau</strong>, utile pour repérer un sol ou un plafond qui penche.</li>
      </ul>

      <h2>Relever ta maison en 7 étapes</h2>
      <ol className="etapes">
        {ETAPES_PLAN.map((e) => (
          <li key={e.titre} className="phase">
            <h3>{e.titre}</h3>
            <p><strong>Ce que tu fais :</strong> {e.quoi}</p>
            <p><strong>Pourquoi :</strong> {e.pourquoi}</p>
          </li>
        ))}
      </ol>

      <h2>Dessiner le plan 2D</h2>
      <h3>Sur papier</h3>
      <p>
        Choisis une échelle qui tient sur ta feuille : au 1/50, 1 cm sur le papier vaut 50 cm en vrai ; au 1/100, il
        vaut 1 m. Trace d&apos;abord le contour extérieur avec l&apos;épaisseur des murs, puis les cloisons, puis les
        ouvertures avec l&apos;arc d&apos;ouverture des portes. Écris les cotes le long de chaque mur et la surface
        au centre de chaque pièce.
      </p>
      <h3>Avec un logiciel</h3>
      <p>
        Un logiciel fait les calculs à ta place. Dans{" "}
        <Link href="/logiciel-plan-maison" {...clicPlan("guide")}>l&apos;éditeur de plan AVYORA</Link>, gratuit et sans compte, tu traces
        le contour puis les cloisons, chacune à son épaisseur ; chaque pièce se ferme toute seule et affiche sa
        surface. Portes et fenêtres s&apos;aimantent aux murs, et les cotes se lisent directement sur le plan. Tu as
        déjà un plan sur papier ou en image ? Importe-le en calque, cale son échelle et décalque les murs.
      </p>

      <h2>Contrôler ton plan</h2>
      <ul>
        <li><strong>Les longueurs bouclent</strong> : la somme des pièces et des murs d&apos;une façade doit retrouver la longueur extérieure mesurée.</li>
        <li><strong>Les surfaces sont plausibles</strong> : compare le total à la surface de ton acte ou de ton diagnostic, en sachant qu&apos;elles ne se mesurent pas toujours de la même façon.</li>
        <li><strong>Les pièces habitables tiennent la route</strong> : au moins une pièce principale de 9 m² avec 2,20 m sous plafond (ou 20 m³), c&apos;est le seuil du décret décence pour un logement loué. L&apos;éditeur AVYORA le vérifie pour toi, avec les dégagements conseillés.</li>
      </ul>

      <h2>Les erreurs qui faussent un plan</h2>
      <div className="tw">
      <table>
        <thead><tr><th>L&apos;erreur</th><th>Ce qu&apos;elle provoque</th></tr></thead>
        <tbody>
          {ERREURS_PLAN.map((e) => (
            <tr key={e.err}><td><strong>{e.err}</strong></td><td>{e.cout}</td></tr>
          ))}
        </tbody>
      </table>
      </div>

      <h2>Et après le plan ?</h2>
      <p>
        Un plan juste, c&apos;est la base de tout le reste : des devis comparables parce que chaque artisan chiffre
        le même dessin, des quantités justes pour ton budget (voir{" "}
        <Link href="/guides/calculer-budget-travaux">comment calculer un budget travaux</Link>), et un
        aménagement qu&apos;on a vu avant de casser. Tu fais construire ? Le plan dessiné dans l&apos;éditeur peut
        servir à <Link href="/estimation-construction-maison">estimer le coût de construction de ta maison</Link>.
      </p>
      <p>
        Pas le temps de mesurer et de dessiner ?{" "}
        <Link href="/faire-dessiner-plan-maison">Fais dessiner ton plan par un pro</Link>{" "}à partir de tes mesures
        et de tes photos.
      </p>

      <Faq items={faqPlan()} />
      <GuidesPratiques sauf="faire-plan-maison" />
    </>
  );
}

function faqPlan() {
  return [
    { q: "Comment faire le plan de sa maison soi-même ?", a: "Fais un croquis à main levée, mesure chaque mur pièce par pièce avec ses diagonales, relève l'épaisseur des murs et la position des ouvertures, puis dessine le tout à l'échelle, sur papier ou avec un logiciel de plan gratuit." },
    { q: "Quel logiciel pour faire un plan de maison gratuit ?", a: "L'éditeur de plan AVYORA est gratuit, sans compte pour dessiner, et s'ouvre dans le navigateur, sans installation : murs, pièces avec leur surface, portes, fenêtres et cotes, en 2D." },
    { q: "Quelle échelle choisir pour un plan de maison ?", a: "Le 1/50 (1 cm pour 50 cm) pour une pièce ou un petit logement, le 1/100 (1 cm pour 1 m) pour une maison entière sur une feuille. Un logiciel, lui, travaille en vraies dimensions." },
    { q: "Ce plan suffit-il pour un permis de construire ?", a: "Non. Un permis de construire demande des pièces graphiques normées (plan de situation, plan de masse, coupe, façades). Un plan 2D d'aménagement sert à concevoir, à comparer des devis et à chiffrer." },
  ];
}

const BODIES: Record<string, () => React.ReactElement> = {
  "prix-renovation-appartement": BodyAppartement,
  "prix-renovation-maison": BodyMaison,
  "ordre-travaux-renovation": BodyOrdre,
  "verifier-devis-travaux": BodyDevis,
  "faire-soi-meme-ou-artisan": BodyDIY,
  "calculer-budget-travaux": BodyBudget,
  "faire-plan-maison": BodyPlan,
};

export default async function GuidePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const g = guideBySlug(slug);
  const Body = BODIES[slug];
  if (!g || !Body) notFound();

  // Même FAQ que celle rendue par le corps (source unique) — exigence Google pour FAQPage.
  const faq = faqDuGuide(slug);

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        // Google demande une image pour le résultat enrichi Article (et pour Discover).
        // On réutilise l'image OG générée par app/opengraph-image.tsx : 1200×630, ratio 1.91:1.
        image: [`${siteUrl}/opengraph-image`],
        headline: g.h1,
        description: g.description,
        inLanguage: "fr-FR",
        author: { "@type": "Organization", name: "AVYORA" },
        publisher: { "@id": `${siteUrl}/#organization` },
        mainEntityOfPage: `${siteUrl}/guides/${g.slug}`,
        // Source de vérité de la fraîcheur des prix : lib/prix-maj.ts. Une date figée ici
        // contredisait la date affichée dans le texte visible de la page.
        datePublished: PRIX_MAJ,
        dateModified: PRIX_MAJ,
      },
      {
        "@type": "FAQPage",
        mainEntity: faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Accueil", item: `${siteUrl}/` },
          { "@type": "ListItem", position: 2, name: "Guides", item: `${siteUrl}/guides` },
          { "@type": "ListItem", position: 3, name: g.h1, item: `${siteUrl}/guides/${g.slug}` },
        ],
      },
    ],
  };

  return (
    <div className="av-guide">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <p className="mb-4 text-[13px]">
        <Link href="/guides" className="text-muted hover:text-brand-700">← Guides des prix</Link>
      </p>

      <header className="lect-hero">
      <h1>{g.h1}</h1>
      {!g.sansPrix && <p className="prixmaj">Prix mis à jour le {PRIX_MAJ_FR} · <Link href="/methodologie">d&apos;où viennent ces prix ?</Link></p>}
      </header>
      <Body />
    </div>
  );
}
