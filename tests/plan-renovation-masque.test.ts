/**
 * D82 · le « Projet rénovation » de l'éditeur de plan MIS DE CÔTÉ (décision de Dani du 04/12/2026) : le site ne propose
 * plus que le plan simple (« Plan final »), le temps de retravailler la rénovation (Avant travaux / Travaux / Après
 * travaux). Interrupteur `FEATURES.planRenovation`, ÉTEINT par défaut (NEXT_PUBLIC_FEATURE_PLAN_RENOVATION=1 le rallume).
 *
 * Ce fichier décrit le site tel qu'il est en ligne (éteint) ; `plans-points-entree.test.ts` et `beta.test.ts` décrivent
 * le site quand la rénovation est ouverte (leur montage l'allume).
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { createElement, type ReactNode } from "react";
import { prerender } from "react-dom/static";
import { dict } from "@/lib/i18n/dictionaries";
import { dictPlans } from "@/lib/i18n/plans";
import { COLONNE_PRO, DROITS_EDITEUR } from "@/lib/plans/droits";

type Locale = "fr" | "en";
const LOCALES = ["fr", "en"] as const;
const vide = () => null;
const PRO = { id: "u-pro", email: "alex@exemple.fr", user_metadata: { nom: "Alex" }, app_metadata: { plan: "pro" } };
const estPro = (u: unknown) => !!u && (u as { app_metadata?: { plan?: string } }).app_metadata?.plan === "pro";
const echap = (s: string) => s.replace(/&/g, "&amp;").replace(/'/g, "&#x27;").replace(/"/g, "&quot;");
const RENO = /projet rénovation|renovation project|type=renovation/i;

const MOCKS = ["@/lib/features", "@/lib/i18n/server", "@/lib/auth", "next/navigation", "server-only"];

/** `reno` : undefined = la valeur réelle de l'interrupteur (éteint, sans variable d'environnement). */
async function charger(locale: Locale, { user = null as unknown, reno = undefined as boolean | undefined, beta = false } = {}) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://getavyora.fr");
  vi.stubEnv("NEXT_PUBLIC_FEATURE_PLAN_RENOVATION", "");
  vi.stubEnv("NEXT_PUBLIC_BETA", beta ? "1" : "0");
  vi.stubEnv("NEXT_PUBLIC_BETA_FIN", beta ? "2099-12-31" : "");
  vi.doMock("@/lib/features", async (orig) => {
    const m = await orig<typeof import("@/lib/features")>();
    return { ...m, FEATURES: { ...m.FEATURES, neuf: true, plans: true, ...(reno === undefined ? {} : { planRenovation: reno }) } };
  });
  vi.doMock("@/lib/i18n/server", () => ({ getLocale: async () => locale, getT: async () => ({ locale, t: dict(locale) }) }));
  vi.doMock("@/lib/auth", () => ({ getUser: async () => user, estPro, estAbonne: estPro, aUnAbonnementStripe: estPro, estAdmin: () => false }));
  vi.doMock("next/navigation", async (orig) => {
    const m = await orig<typeof import("next/navigation")>();
    const routeur = { push: vide, replace: vide, refresh: vide, back: vide, forward: vide, prefetch: vide };
    return { ...m, useRouter: () => routeur, usePathname: () => "/", useSearchParams: () => new URLSearchParams() };
  });
  vi.doMock("server-only", () => ({}));
  const { LangProvider } = await import("@/components/i18n/LangProvider");
  return async (el: ReactNode) => {
    const { prelude } = await prerender(createElement(LangProvider, { locale, children: el }));
    return await new Response(prelude).text();
  };
}

afterEach(() => {
  for (const m of MOCKS) vi.doUnmock(m);
  vi.unstubAllEnvs();
});

describe("D82 · l'interrupteur", () => {
  it("éteint par défaut ; NEXT_PUBLIC_FEATURE_PLAN_RENOVATION=1 le rallume", async () => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_FEATURE_PLAN_RENOVATION", "");
    expect((await import("@/lib/features")).FEATURES.planRenovation).toBe(false);
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_FEATURE_PLAN_RENOVATION", "1");
    expect((await import("@/lib/features")).FEATURES.planRenovation).toBe(true);
  });
});

describe("D82 · l'éditeur hébergé (/plan)", () => {
  async function page(reno?: boolean) {
    await charger("fr", { reno });
    return (await import("@/lib/editeur/heberger")).editeurHeberge();
  }

  it("éteint : window.AVYORA_RENO=false, posé avant le script de l'éditeur ; allumé : rien n'est posé", async () => {
    const out = await page();
    const iReno = out.indexOf("window.AVYORA_RENO=false;");
    expect(iReno).toBeGreaterThan(out.indexOf("window.AVYORA_PRO=false;"));
    expect(out.indexOf('<script type="text/plain" id="avyora-editeur">')).toBeGreaterThan(iReno);
    expect(out.match(/window\.AVYORA_RENO=false;/g)).toHaveLength(1);
    expect(await page(true)).not.toContain("window.AVYORA_RENO=false;");
  });

  it("l'éditeur lit cette valeur : renoDispo() et proReno() gardent chaque porte d'entrée de la rénovation", async () => {
    const out = await page();
    expect(out).toContain("function renoDispo(){return window.AVYORA_RENO!==false;}");
    expect(out).toContain("function proReno(){return isPro()&&renoDispo();}");
    expect(out).toContain("function typeNouveau(){return proReno()?workflowDe(state):WORKFLOW_FINAL;}");
    expect(out).toContain("function typeAccueil(){return proReno()?WORKFLOW_RENO:WORKFLOW_FINAL;}");
    expect(out).toContain("if(firstVisit){if(proReno())openModal('welcome');");
  });
});

describe("D82 · l'écran de choix", () => {
  async function choix(locale: Locale, nature: "reno" | "neuf", reno?: boolean) {
    const rendre = await charger(locale, { user: PRO, reno });
    const Choix = (await import("@/components/ChoixEstimation")).default;
    return rendre(await Choix({ isPro: true, nature, connecte: true }));
  }

  it("rénovation : plus de bandeau « Partir de mon plan », aucun lien vers le plan rénovation ; les deux cartes restent", async () => {
    for (const locale of LOCALES) {
      const h = await choix(locale, "reno");
      expect(h).not.toContain('class="plan-band"');
      expect(h).not.toMatch(RENO);
      expect(h).toContain('<div class="grid">');
      /* rallumé : le bandeau revient, tel qu'il était */
      expect(await choix(locale, "reno", true)).toContain('href="/plan?type=renovation"');
    }
  });

  it("construction neuve : le bandeau du Plan final ne bouge pas", async () => {
    for (const locale of LOCALES) {
      const h = await choix(locale, "neuf");
      expect(h).toContain('class="plan-band"');
      expect(h).toContain('href="/plan?type=final"');
      expect(h).toContain(echap(dictPlans(locale).choix.neufTexte));
      expect(h).not.toMatch(RENO);
    }
  });
});

describe("D82 · la vitrine /logiciel-plan-maison", () => {
  async function vitrine(locale: Locale, beta: boolean, reno?: boolean) {
    const rendre = await charger(locale, { reno, beta });
    const mod = await import("@/app/logiciel-plan-maison/page");
    return rendre(await mod.default());
  }

  it("ni « Tu rénoves », ni droit propre à la rénovation dans la colonne Pro, ni promesse dans la FAQ (JSON-LD compris)", async () => {
    for (const locale of LOCALES) {
      for (const beta of [false, true]) {
        const v = dictPlans(locale).vitrine;
        const h = await vitrine(locale, beta);
        expect(h).not.toContain(echap(v.renoverTitre));
        expect(h).not.toContain(echap(v.renoverTexte));
        expect(h).not.toMatch(RENO);
        const pro = h.slice(h.indexOf('data-colonne="pro"'));
        const lignes = pro.slice(0, pro.indexOf("</ul>")).match(/<li/g) ?? [];
        expect(lignes).toHaveLength(2);
        /* le dossier PDF sans filigrane reste promis ; « Tu fais construire » aussi */
        expect(h).toContain(echap(v.proListe[1].charAt(0).toUpperCase() + v.proListe[1].slice(1)));
        expect(h).toContain(echap(v.construireTexte));
        expect(h).toContain('href="/plan?type=final"'); // sans compte depuis le 08/12/2026
      }
    }
  });

  it("rallumé : la vitrine d'avant (« Tu rénoves », les cinq droits Pro)", async () => {
    const v = dictPlans("fr").vitrine;
    const h = await vitrine("fr", false, true);
    expect(h).toContain(echap(v.renoverTexte));
    const pro = h.slice(h.indexOf('data-colonne="pro"'));
    expect(pro.slice(0, pro.indexOf("</ul>")).match(/<li/g)).toHaveLength(COLONNE_PRO.length);
  });
});

describe("D82 · la page Tarifs", () => {
  async function tarifs(locale: Locale, beta: boolean, sp: Record<string, string> = {}) {
    const rendre = await charger(locale, { beta });
    const Tarifs = (await import("@/app/tarifs/page")).default;
    return rendre(await Tarifs({ searchParams: Promise.resolve(sp) }));
  }

  it("la puce « Éditeur de plan » et l'encart « Tu viens de l'éditeur » ne promettent plus le projet rénovation", async () => {
    for (const locale of LOCALES) {
      for (const beta of [false, true]) {
        for (const sp of [{}, { source: "editeur-plan" }, { source: "choix-plan" }] as Record<string, string>[]) {
          const h = await tarifs(locale, beta, sp);
          expect(h).not.toMatch(RENO);
          expect(h).not.toContain(echap(DROITS_EDITEUR.detailPro));
          expect(h).not.toContain(echap(DROITS_EDITEUR.suiviPro));
        }
      }
    }
    /* la puce garde ses deux autres droits, mot pour mot */
    const h = await tarifs("fr", false);
    expect(h).toContain(echap(`Éditeur de plan : ${DROITS_EDITEUR.plansPro} ; ${DROITS_EDITEUR.exportPlanFinalPro.split(",")[0]}`));
  });

  it("venu de l'écran de choix (?source=choix-plan) : l'inscription ramène à l'éditeur, plus à ?type=renovation", async () => {
    const h = await tarifs("fr", true, { source: "choix-plan" });
    expect(h).toContain("next=%2Fplan&amp;");
    expect(h).not.toContain("type%3Drenovation");
  });
});

describe("D82 · les mots de l'éditeur ne bougent pas", () => {
  it("les listes de lib/plans/droits.ts restent la copie de DROITS ; seul l'affichage est filtré", async () => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_FEATURE_PLAN_RENOVATION", "");
    const D = await import("@/lib/plans/droits");
    expect(D.COLONNE_PRO).toHaveLength(5);
    expect(D.COLONNE_PRO.map((_, i) => D.droitProAffiche(i))).toEqual([true, true, false, false, false]);
    expect(D.puceTarifsAffichee("Éditeur de plan : " + D.PUCE_TARIFS.join(" ; "))).toBe(`Éditeur de plan : ${D.PUCE_TARIFS[0]} ; ${D.PUCE_TARIFS[2]}`);
    expect(D.sansProjetReno("les plans enregistrés sans limite, le projet rénovation chiffré et le dossier PDF")).toBe("les plans enregistrés sans limite et le dossier PDF");
    expect(D.sansProjetReno("unlimited saved plans, the priced renovation project and the PDF file")).toBe("unlimited saved plans and the PDF file");
  });
});
