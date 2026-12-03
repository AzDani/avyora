/**
 * Durcissement du 03/12/2026 : admin confirmé seulement, secret des crons à temps constant, contrôle d'origine (CSRF),
 * deuxième serrure sur chaque page admin.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
vi.mock("server-only", () => ({}));
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import type { User } from "@supabase/supabase-js";
import { estAdmin } from "@/lib/auth";
import { cronAutorise, secretsEgaux } from "@/lib/cron";
import { refusOrigine } from "@/lib/validation";

afterEach(() => { vi.unstubAllEnvs(); });

describe("estAdmin : adresse de la liste ET confirmée", () => {
  const u = (o: Partial<User>) => ({ id: "a", email: "admin@exemple.fr", app_metadata: {}, user_metadata: {}, ...o }) as unknown as User;
  it("non confirmée : pas admin ; confirmée : admin ; hors liste : jamais", () => {
    vi.stubEnv("ADMIN_EMAILS", "admin@exemple.fr");
    expect(estAdmin(u({}))).toBe(false);
    expect(estAdmin(u({ email_confirmed_at: "" }))).toBe(false);
    expect(estAdmin(u({ email_confirmed_at: "2026-12-01T10:00:00Z" }))).toBe(true);
    expect(estAdmin(u({ email: "autre@exemple.fr", email_confirmed_at: "2026-12-01T10:00:00Z" }))).toBe(false);
    expect(estAdmin(null)).toBe(false);
  });
});

describe("secret des crons", () => {
  it("égalité stricte, longueurs différentes ou valeur absente = refus", () => {
    expect(secretsEgaux("Bearer s3cret", "Bearer s3cret")).toBe(true);
    expect(secretsEgaux("Bearer s3cre", "Bearer s3cret")).toBe(false);
    expect(secretsEgaux("Bearer s3creT", "Bearer s3cret")).toBe(false);
    expect(secretsEgaux(null, "Bearer s3cret")).toBe(false);
    expect(secretsEgaux("", "")).toBe(false);
  });
  it("cronAutorise : sans CRON_SECRET, personne ne passe", () => {
    const req = (auth?: string) => new Request("https://x/api/cron/chatel", { headers: auth ? { authorization: auth } : {} });
    expect(cronAutorise(req("Bearer "), "")).toBe(false);
    expect(cronAutorise(req(), undefined)).toBe(false);
    expect(cronAutorise(req("Bearer s3cret"), "s3cret")).toBe(true);
    expect(cronAutorise(req("Bearer faux"), "s3cret")).toBe(false);
  });
});

describe("contrôle d'origine (CSRF)", () => {
  const req = (origin?: string) => new Request("https://getavyora.fr/api/projects", { method: "POST", headers: origin ? { origin } : {} });
  it("même origine ou sans Origin : accepté ; autre site : 403", async () => {
    expect(refusOrigine(req())).toBeNull();
    expect(refusOrigine(req("https://getavyora.fr"))).toBeNull();
    const r = refusOrigine(req("https://pirate.example"));
    expect(r?.status).toBe(403);
    expect(await r?.json()).toEqual({ error: "Origine refusée." });
    expect(refusOrigine(req("null"))?.status).toBe(403);
  });
  it("l'adresse publique du site (NEXT_PUBLIC_SITE_URL) est acceptée aussi", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.getavyora.fr");
    expect(refusOrigine(req("https://www.getavyora.fr"))).toBeNull();
    expect(refusOrigine(req("https://getavyora.fr.pirate.example"))?.status).toBe(403);
  });
  it("chaque route d'écriture à session par cookie le vérifie (sauf webhook Stripe, crons et presence)", () => {
    const routes: string[] = [];
    const parcourir = (d: string) => {
      for (const n of readdirSync(d)) {
        const p = path.join(d, n);
        if (statSync(p).isDirectory()) parcourir(p);
        else if (n === "route.ts") routes.push(p);
      }
    };
    parcourir("app/api");
    const exemptes = [/stripe[\\/]webhook/, /[\\/]cron[\\/]/, /[\\/]presence[\\/]/];
    const ecritures = routes.filter((f) => /export async function (POST|PATCH|PUT|DELETE)\b/.test(readFileSync(f, "utf8")) && !exemptes.some((e) => e.test(f)));
    expect(ecritures.length).toBeGreaterThan(10);
    for (const f of ecritures) {
      const src = readFileSync(f, "utf8");
      const n = (src.match(/export async function (POST|PATCH|PUT|DELETE)\b/g) ?? []).length;
      expect((src.match(/refusOrigine\(/g) ?? []).length, f).toBe(n);
    }
  });
});

describe("deuxième serrure sur les pages admin", () => {
  it("chaque page.tsx sous app/admin garde l'accès elle-même (le layout ne rejoue pas en RSC partiel)", () => {
    const pages: string[] = [];
    const parcourir = (d: string) => {
      for (const n of readdirSync(d)) {
        const p = path.join(d, n);
        if (statSync(p).isDirectory()) parcourir(p);
        else if (n === "page.tsx") pages.push(p);
      }
    };
    parcourir("app/admin");
    expect(pages.length).toBeGreaterThan(15);
    for (const p of pages) expect(readFileSync(p, "utf8"), p).toMatch(/if \(!\(await getAdmin\(\)\)\) notFound\(\);/);
  });
  it("les lectures service_role de lib/data/admin.ts refusent un non-admin", () => {
    const src = readFileSync("lib/data/admin.ts", "utf8");
    for (const f of ["listInscrits", "getProjetAdmin", "listPlansAdmin", "getPlanAdmin", "listDemandesAccompagnement"]) {
      const debut = src.indexOf(f.startsWith("list") && f !== "listPlansAdmin" ? `export const ${f}` : `export async function ${f}`);
      expect(debut, f).toBeGreaterThan(-1);
      expect(src.slice(debut, debut + 400), f).toContain("await exigerAdminLecture();");
    }
  });
});
