/**
 * L'éditeur de plan SANS COMPTE (08/12/2026, décision de Dani : on dessine sans compte, il en faut un pour enregistrer).
 * La page servie à un visiteur sans session (/plan/libre, réécrit depuis /plan) ne porte AUCUN prix : les tables de
 * prix de l'éditeur ont chaque nombre à 0, la table de finition est vide, les euros s'affichent en cadenas. Le reste du
 * script est intact et se compile.
 */
import { describe, it, expect, vi } from "vitest";
import { Script } from "node:vm";

vi.mock("server-only", () => ({}));

const scripts = (html: string) =>
  [...html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g)].map((m) => m[2]);

describe("Éditeur sans prix (/plan/libre)", () => {
  it("chaque script se compile", async () => {
    const { editeurHebergeSansPrix } = await import("@/lib/editeur/heberger");
    const html = await editeurHebergeSansPrix();
    const corps = scripts(html);
    expect(corps.length).toBeGreaterThan(1);
    for (const c of corps) expect(() => new Script(c)).not.toThrow();
  });

  it("aucun prix des tables ne reste ; les clés, oui", async () => {
    const { editeurHeberge, editeurHebergeSansPrix, TABLES_PRIX_EDITEUR } = await import("@/lib/editeur/heberger");
    const plein = await editeurHeberge();
    const libre = await editeurHebergeSansPrix();
    expect(plein).toContain("baignoire:960");
    expect(libre).not.toContain("baignoire:960");
    expect(libre).toContain("baignoire:0");
    for (const nom of TABLES_PRIX_EDITEUR) {
      expect(libre.includes(`\nconst ${nom}={`)).toBe(true);
      // Exécutée, la table n'a plus que des zéros.
      const i = libre.indexOf(`\nconst ${nom}={`) + `\nconst ${nom}=`.length;
      let p = 0, j = i;
      for (; j < libre.length; j++) { if (libre[j] === "{" || libre[j] === "[") p++; if (libre[j] === "}" || libre[j] === "]") { p--; if (p === 0) break; } }
      const valeur = new Script("(" + libre.slice(i, j + 1) + ")").runInNewContext({});
      const nombres: number[] = [];
      const parcourir = (v: unknown) => { if (typeof v === "number") nombres.push(v); else if (v && typeof v === "object") Object.values(v).forEach(parcourir); };
      parcourir(valeur);
      expect(nombres.length, nom).toBeGreaterThan(0);
      expect(nombres.every((n) => n === 0), nom).toBe(true);
    }
    expect(libre).toContain("const FINITION_PRIX={}");
    expect(libre).toContain("window.AVYORA_SANS_PRIX=true;");
    expect(plein).not.toContain("AVYORA_SANS_PRIX=true");
  });

  it("les euros s'affichent en cadenas", async () => {
    const { editeurHebergeSansPrix } = await import("@/lib/editeur/heberger");
    const libre = await editeurHebergeSansPrix();
    expect(libre).toContain("const fmtEur=x=>window.AVYORA_SANS_PRIX?'🔒':milliers(");
    expect(libre).toContain("const eur=n=>window.AVYORA_SANS_PRIX?'🔒':milliers(");
  });
});
