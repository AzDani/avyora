/**
 * D83 (04/12/2026) · « rendu archi », étape 3 : les matières choisies sur un Plan final arrivent dans
 * l'estimation de la construction. « Le plan décide, tu valides dans l'estimation. »
 *
 * - Sols : le sol choisi dans chaque pièce habitable, avec ses m² (`MaisonNeuve.sols`). Une pièce restée
 *   sans choix : carrelage dans une pièce d'eau, une cuisine, une entrée, une buanderie ou un cellier ;
 *   ailleurs, le sol sec de l'estimation. Plusieurs sols secs sur le plan : ils coexistent.
 * - Faïence : les m² mesurés remplacent la déduction (12 m² par salle de bain) ; une salle de bain restée
 *   sans choix garde ses 12 m².
 * - Une maison sans plan, ou un plan sans aucun sol choisi, se chiffre au centime comme avant.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  buildDevis, catalogueDe, presetMaison, presetNeuf, maisonComplete, geometrieNeuf, quantitesNeuf, decisionsNeuf, exclusifsDe,
  solsSecsDuPlan, solsSecsFiges, POSTE_NEUF, type MaisonNeuve, type Selection, type SolsPlan,
} from "@/lib/estimateur";
import { appliquerFinitionNeuf, cocherPosteNeuf } from "@/lib/estimateur/presets-neuf";
import { elementsLotNeuf } from "@/lib/estimateur/liste-neuf";
import { etatDepuisPreset, changerReponseNeuf, choisirNeuf } from "@/lib/estimateur/detaille-neuf";
import { planNeufSchema, extraitPlanNeuf, maisonDepuisPlan, encoderFragmentPlan, lirePlanNeuf, type MaisonDuPlan } from "@/lib/estimateur/plan-neuf";
import { entreeRapideNeufSchema } from "@/lib/estimateur/rapide-serveur";

const lire = (f: string) => JSON.parse(readFileSync(path.join(__dirname, "fixtures", f), "utf8"));
const MAISON94 = lire("plan-final-contrat.json");
const copie = <T>(v: T): T => JSON.parse(JSON.stringify(v));
type Piece = { id: string; type: string; area: number; floor?: string; faienceM2?: number | null; horsHabitable?: boolean; exterieur?: boolean };
const pieces = (c: { detailNiveaux: { rooms: Piece[] }[] }) => c.detailNiveaux.flatMap((n) => n.rooms);

function maison(c: Record<string, unknown>): MaisonDuPlan {
  const r = maisonDepuisPlan(planNeufSchema.parse(extraitPlanNeuf(c)));
  if (r.refus) throw new Error("refus " + r.refus);
  return r;
}
const SOLS = (s: Partial<SolsPlan>): SolsPlan => ({ carrelage: 0, betonCire: 0, stratifie: 0, parquet: 0, souple: 0, moquette: 0, libre: 0, ...s });
const BASE: Partial<MaisonNeuve> = { surface: 100, niveaux: "pp", codePostal: "45000" };
const ID = {
  carrelage: "rev-carrelage-au-sol", beton: "rev-beton-cire-resine", stratifie: "rev-sol-stratifie-imitation-bois", parquet: "rev-parquet-bois",
  souple: "rev-sol-souple-pvc-lino", moquette: "rev-moquette", faience: "rev-faience-carrelage-mural", peinture: "pei-peinture-murs-plaques-neuves",
};
const cle = (id: string) => { const p = POSTE_NEUF.get(id)!; return p.c + "|" + p.n; };
const coche = (sel: Selection, id: string) => !!sel[cle(id)]?.on;
const Q = (m: Partial<MaisonNeuve>) => quantitesNeuf(maisonComplete(m));
const ttc = (m: Partial<MaisonNeuve>, finition: "standard" | "premium" = "standard") => {
  const { ctx, sel } = presetMaison(m, { finition });
  return buildDevis(catalogueDe(ctx), ctx, sel).totaux.ttc;
};

describe("D83 · du plan à la maison : les sols", () => {
  it("le plan type Maison 94 m² : parquet 67,01 m², carrelage 26,65 m², rien de « libre »", () => {
    const m = maison(MAISON94);
    expect(m.maison.sols).toEqual(SOLS({ carrelage: 26.65, parquet: 67.01 }));
    expect(m.repris).toContain("sols");
    expect(m.maison.faience).toBeUndefined();
    expect(m.repris).not.toContain("faience");
  });

  it("aucun sol choisi : pas de sols repris, la maison se chiffre comme sans eux (60 % carrelés, 40 % de sol sec)", () => {
    const c = copie(MAISON94);
    for (const r of pieces(c)) r.floor = "À définir";
    const m = maison(c);
    expect(m.maison.sols).toBeUndefined();
    expect(m.repris).not.toContain("sols");
    const avec = maison(MAISON94).maison;
    const sans = { ...avec };
    delete sans.sols;
    expect(m.maison).toEqual(sans);
  });

  it("une pièce sans choix : carrelage dans une pièce d'eau, une cuisine, une entrée ; « libre » ailleurs", () => {
    const c = copie(MAISON94);
    const P = pieces(c);
    const sdb = P.find((r) => r.type === "sdb")!, sejour = P.find((r) => r.type === "sejour")!, chambre = P.find((r) => r.type === "chambre")!;
    sdb.floor = "À définir"; sejour.floor = "À définir"; chambre.floor = "Moquette";
    const s = maison(c).maison.sols!;
    expect(s.carrelage).toBeCloseTo(26.65, 2);                           // la salle de bain reste carrelée
    expect(s.libre).toBeCloseTo(sejour.area, 2);
    expect(s.moquette).toBeCloseTo(chambre.area, 2);
    expect(s.parquet).toBeCloseTo(67.01 - sejour.area - chambre.area, 2);
  });

  it("les six sols de l'éditeur ont chacun leur revêtement ; un garage ou une terrasse ne comptent pas", () => {
    const c = copie(MAISON94);
    const P = pieces(c).filter((r) => !r.horsHabitable && !r.exterieur);
    const noms = ["Carrelage", "Béton ciré", "Stratifié", "Parquet", "Vinyle / PVC", "Moquette"];
    P.forEach((r, i) => { r.floor = noms[i % noms.length]; });
    c.detailNiveaux[0].rooms.push({ id: "pg", type: "garage", area: 30, horsHabitable: true, exterieur: false, floor: "Carrelage" });
    const s = maison(c).maison.sols!;
    const somme = Object.values(s).reduce((t, x) => t + x, 0);
    expect(somme).toBeCloseTo(P.reduce((t, r) => t + r.area, 0), 1);     // le garage carrelé n'y est pas
    for (const k of ["carrelage", "betonCire", "stratifie", "parquet", "souple", "moquette"] as const) expect(s[k]).toBeGreaterThan(0);
    expect(s.libre).toBe(0);
  });

  it("un sol inconnu (décrit en rénovation) n'est pas un choix : l'extrait ne le porte pas", () => {
    const c = copie(MAISON94);
    for (const r of pieces(c)) r.floor = "Tomettes anciennes";
    const x = extraitPlanNeuf(c) as { detailNiveaux: { rooms: Record<string, unknown>[] }[] };
    expect(x.detailNiveaux[0].rooms.every((r) => !("floor" in r))).toBe(true);
    expect(maison(c).maison.sols).toBeUndefined();
  });

  it("le schéma refuse un sol hors liste et une faïence hors bornes ; le lien reste court", () => {
    const x = extraitPlanNeuf(MAISON94) as { detailNiveaux: { rooms: Record<string, unknown>[] }[] };
    expect(planNeufSchema.safeParse(x).success).toBe(true);
    const mauvais = copie(x); mauvais.detailNiveaux[0].rooms[0].floor = "<script>";
    expect(planNeufSchema.safeParse(mauvais).success).toBe(false);
    const trop = copie(x); trop.detailNiveaux[0].rooms[0].faienceM2 = 5000;
    expect(planNeufSchema.safeParse(trop).success).toBe(false);
    expect(encoderFragmentPlan(x).length).toBeLessThan(4000);
    const lu = lirePlanNeuf(encoderFragmentPlan(x));
    expect("maison" in lu && lu.maison?.sols?.parquet).toBe(67.01);
  });
});

describe("D83 · du plan à la maison : la faïence", () => {
  const avecFaience = (regler: (sdb: Piece, P: Piece[]) => void) => {
    const c = copie(MAISON94);
    const P = pieces(c);
    regler(P.find((r) => r.type === "sdb")!, P);
    return maison(c);
  };

  it("une salle de bain qui a décidé : ses m² remplacent les 12 m² déduits", () => {
    const m = avecFaience((sdb) => { sdb.faienceM2 = 21.4; });
    expect(m.maison.faience).toBe(21.4);
    expect(m.repris).toContain("faience");
    expect(geometrieNeuf(maisonComplete(m.maison)).faience).toBe(21.4);
    expect(Q(m.maison)[ID.faience]).toBe(21.4);
  });

  it("« Aucune » (0 m²) est une décision : pas de faïence, la ligne se décoche, les murs se peignent", () => {
    const m = avecFaience((sdb) => { sdb.faienceM2 = 0; });
    expect(m.maison.faience).toBe(0);
    const sans = { ...m.maison }; delete sans.faience;
    expect(Q(m.maison)[ID.faience]).toBe(0);
    expect(Q(m.maison)[ID.peinture]).toBeCloseTo(Q(sans)[ID.peinture] + 12, 2);
    expect(decisionsNeuf(maisonComplete(m.maison))[ID.faience].on).toBe(false);
    expect(decisionsNeuf(maisonComplete(sans))[ID.faience].on).toBe(true);
  });

  it("deux salles de bain, une seule a décidé : ses m², plus 12 m² pour l'autre", () => {
    // une chambre devient une salle d'eau : deux salles de bain pour le moteur
    const m = avecFaience((sdb, P) => { P.find((r) => r.type === "chambre")!.type = "sde"; sdb.faienceM2 = 20; });
    expect(m.maison.sdb).toBe(2);
    expect(m.maison.faience).toBe(32);
    const toutes = avecFaience((sdb, P) => { const sde = P.find((r) => r.type === "chambre")!; sde.type = "sde"; sde.faienceM2 = 7.5; sdb.faienceM2 = 20; });
    expect(toutes.maison.faience).toBe(27.5);
  });

  it("sans aucune décision : pas de faïence reprise, 12 m² par salle de bain comme avant", () => {
    const m = maison(MAISON94);
    expect(Q(m.maison)[ID.faience]).toBe(12);
  });

  it("un autre nombre de salles de bain oublie la faïence mesurée ; une autre surface la garde", () => {
    const m = avecFaience((sdb) => { sdb.faienceM2 = 21.4; });
    const e = etatDepuisPreset(presetMaison(m.maison, {}), "pros");
    expect(e.maison.faience).toBe(21.4);
    expect(changerReponseNeuf(e, "surface", 120).maison.faience).toBe(21.4);
    expect(changerReponseNeuf(e, "sdb", 2).maison.faience).toBeUndefined();
    expect(changerReponseNeuf(e, "suites", 1).maison.faience).toBeUndefined();
  });
});

describe("D83 · le moteur : quantités des sols", () => {
  it("sans sols : rien ne bouge (60 % / 40 %), avec ou sans les nouveaux champs", () => {
    const q = Q(BASE);
    expect(q[ID.carrelage]).toBe(60); expect(q[ID.beton]).toBe(60);
    for (const id of [ID.stratifie, ID.parquet, ID.souple, ID.moquette]) expect(q[id]).toBe(40);
    expect(maisonComplete(BASE).sols).toBeUndefined();
    expect(maisonComplete(BASE).faience).toBeUndefined();
  });

  it("un seul sol sec choisi : ses m² plus les pièces sans choix ; les deux autres alternatives portent la même surface", () => {
    const q = Q({ ...BASE, sols: SOLS({ carrelage: 30, parquet: 50, libre: 20 }) });
    expect(q[ID.carrelage]).toBe(30);
    expect(q[ID.beton]).toBe(30);                                        // option : à la place du carrelage
    for (const id of [ID.stratifie, ID.parquet, ID.souple]) expect(q[id]).toBe(70);
    expect(q[ID.moquette]).toBe(70);                                     // option : à la place du sol sec
  });

  it("deux sols secs choisis : chacun ses m², le plus grand prend les pièces sans choix", () => {
    const q = Q({ ...BASE, sols: SOLS({ carrelage: 25, parquet: 40, stratifie: 20, libre: 10, moquette: 5 }) });
    expect(q[ID.parquet]).toBe(50); expect(q[ID.stratifie]).toBe(20); expect(q[ID.souple]).toBe(0);
    expect(q[ID.moquette]).toBe(5); expect(q[ID.carrelage]).toBe(25);
  });

  it("béton ciré choisi : ses m² à lui, le carrelage garde les siens", () => {
    const q = Q({ ...BASE, sols: SOLS({ carrelage: 10, betonCire: 50, stratifie: 40 }) });
    expect(q[ID.beton]).toBe(50); expect(q[ID.carrelage]).toBe(10);
  });

  it("une autre surface garde la répartition du plan (les m² suivent la surface chiffrée)", () => {
    const sols = SOLS({ carrelage: 30, parquet: 70 });
    const q = Q({ ...BASE, surface: 150, sols });
    expect(q[ID.carrelage]).toBe(45); expect(q[ID.parquet]).toBe(105);
    // le rapide : la surface de la question passe par-dessus celle du plan, les sols restent
    const p = presetNeuf({ surface: 150, niveaux: "pp", codePostal: "45000", finition: "standard", qui: "pros" }, { ...BASE, sols });
    expect((p.ctx.neuf as MaisonNeuve).sols).toEqual(sols);
    expect(coche(p.sel, ID.parquet)).toBe(true);
  });

  it("des sols illisibles sont ignorés (texte, négatif, somme nulle, tableau) ; la faïence est bornée", () => {
    for (const sols of ["parquet", [1, 2], { parquet: -3 }, { parquet: "12" }, SOLS({}), { parquet: Number.NaN }] as unknown[]) {
      expect(maisonComplete({ ...BASE, sols: sols as SolsPlan }).sols).toBeUndefined();
    }
    expect(maisonComplete({ ...BASE, sols: { parquet: 40 } as SolsPlan }).sols).toEqual(SOLS({ parquet: 40 }));
    expect(maisonComplete({ ...BASE, faience: 9999 }).faience).toBe(400);
    expect(maisonComplete({ ...BASE, faience: -4 }).faience).toBe(0);
    expect(maisonComplete({ ...BASE, faience: "12" as unknown as number }).faience).toBeUndefined();
  });
});

describe("D83 · le moteur : ce qui est coché", () => {
  it("parquet choisi sur le plan : parquet coché, stratifié non, en standard comme en premium", () => {
    const m = { ...BASE, sols: SOLS({ carrelage: 30, parquet: 70 }) };
    for (const finition of ["standard", "premium"] as const) {
      const { sel } = presetMaison(m, { finition });
      expect(coche(sel, ID.parquet)).toBe(true);
      expect(coche(sel, ID.stratifie)).toBe(false);
      expect(coche(sel, ID.carrelage)).toBe(true);
    }
  });

  it("stratifié choisi sur le plan : le premium ne le remplace pas par du parquet", () => {
    const m = { ...BASE, sols: SOLS({ carrelage: 30, stratifie: 70 }) };
    const { sel } = presetMaison(m, { finition: "premium" });
    expect(coche(sel, ID.stratifie)).toBe(true);
    expect(coche(sel, ID.parquet)).toBe(false);
    expect(solsSecsFiges(m)).toBe(true);
    // en changeant de finition dans le détaillé non plus
    const e = etatDepuisPreset(presetMaison(m, { finition: "standard" }), "pros");
    const p = changerReponseNeuf(e, "$finition", "premium");
    expect(coche(p.sel, ID.stratifie)).toBe(true);
    expect(coche(p.sel, ID.parquet)).toBe(false);
  });

  it("aucun sol sec choisi (une salle de bain carrelée seulement) : la finition choisit encore, comme sans plan", () => {
    const m = { ...BASE, sols: SOLS({ carrelage: 40, libre: 60 }) };
    expect(solsSecsFiges(m)).toBe(false);
    expect(coche(presetMaison(m, { finition: "standard" }).sel, ID.stratifie)).toBe(true);
    const premium = presetMaison(m, { finition: "premium" }).sel;
    expect(coche(premium, ID.parquet)).toBe(true);
    expect(coche(premium, ID.stratifie)).toBe(false);
  });

  it("tout carrelé : aucun sol sec coché, même en premium (pas de ligne vide)", () => {
    const m = { ...BASE, sols: SOLS({ carrelage: 100 }) };
    for (const finition of ["standard", "premium"] as const) {
      const { sel } = presetMaison(m, { finition });
      for (const id of [ID.stratifie, ID.parquet, ID.souple, ID.moquette]) expect(coche(sel, id)).toBe(false);
      expect(coche(sel, ID.carrelage)).toBe(true);
    }
  });

  it("deux sols secs sur le plan : les deux sont cochés, ils ne s'excluent plus ; le troisième se coche sans les décocher", () => {
    const m = maisonComplete({ ...BASE, sols: SOLS({ carrelage: 30, parquet: 40, stratifie: 30 }) });
    expect(solsSecsDuPlan(m)).toEqual([ID.stratifie, ID.parquet]);
    expect(exclusifsDe(ID.parquet, m)).toEqual([]);
    expect(exclusifsDe(ID.parquet)).toEqual([ID.stratifie, ID.souple]);
    expect(exclusifsDe("mac-chape-liquide", m)).toEqual(["mac-chape-traditionnelle"]);   // les autres groupes ne bougent pas
    const { ctx, sel } = presetMaison(m, { finition: "premium" });
    expect(coche(sel, ID.parquet)).toBe(true);
    expect(coche(sel, ID.stratifie)).toBe(true);
    const plus = cocherPosteNeuf(sel, ID.souple, true, "pros", m);
    expect([ID.parquet, ID.stratifie, ID.souple].every((id) => coche(plus, id))).toBe(true);
    // la liste : trois lignes à part, plus de ligne de choix « Sols des pièces sèches »
    const lot = POSTE_NEUF.get(ID.parquet)!.c;
    const elements = elementsLotNeuf(ctx, sel, lot);
    expect(elements.some((x) => x.type === "choix" && x.ligne.cle === "sols")).toBe(false);
    const postes = elements.flatMap((x) => (x.type === "poste" ? [x.p.t.id] : []));
    expect(postes).toEqual(expect.arrayContaining([ID.stratifie, ID.parquet, ID.souple]));
    // choisir une ligne dans le détaillé ne décoche pas l'autre
    const e = etatDepuisPreset({ ctx, sel }, "pros");
    const p = POSTE_NEUF.get(ID.souple)!;
    const apres = choisirNeuf(e, { c: p.c } as Parameters<typeof choisirNeuf>[1], p.t);
    expect([ID.parquet, ID.stratifie, ID.souple].every((id) => coche(apres.sel, id))).toBe(true);
  });

  it("un seul sol sec : la ligne de choix reste, en choisir un autre décoche le premier (tu valides dans l'estimation)", () => {
    const m = maisonComplete({ ...BASE, sols: SOLS({ carrelage: 30, parquet: 70 }) });
    const { ctx, sel } = presetMaison(m, {});
    const lot = POSTE_NEUF.get(ID.parquet)!.c;
    expect(elementsLotNeuf(ctx, sel, lot).some((x) => x.type === "choix" && x.ligne.cle === "sols")).toBe(true);
    const autre = cocherPosteNeuf(sel, ID.souple, true, "pros", m);
    expect(coche(autre, ID.souple)).toBe(true);
    expect(coche(autre, ID.parquet)).toBe(false);
  });

  it("béton ciré et moquette suivent le plan ; sans plan, ce sont des options que rien ne coche", () => {
    const m = { ...BASE, sols: SOLS({ betonCire: 40, moquette: 30, stratifie: 30 }) };
    const { sel } = presetMaison(m, {});
    expect(coche(sel, ID.beton)).toBe(true);
    expect(coche(sel, ID.moquette)).toBe(true);
    expect(coche(sel, ID.carrelage)).toBe(false);                        // aucun m² carrelé : pas de ligne vide
    const d = decisionsNeuf(maisonComplete(BASE));
    expect(d[ID.beton]).toBeUndefined();
    expect(d[ID.moquette]).toBeUndefined();
  });

  it("le total suit les sols du plan : le plan type Maison 94 m² (parquet 67 m²) coûte plus que le même sans sols choisis", () => {
    const m = maison(MAISON94).maison;
    const sans = { ...m }; delete sans.sols;
    expect(ttc(m)).toBeGreaterThan(ttc(sans));
    expect(ttc(m) - ttc(sans)).toBeLessThan(0.03 * ttc(sans));          // une affaire de sols, pas de gros œuvre
  });

  it("appliquerFinitionNeuf sans maison : comme avant (le premium pose le parquet)", () => {
    const { sel } = presetMaison(BASE, { finition: "standard" });
    const p = appliquerFinitionNeuf(sel, "premium", "standard", "pros");
    expect(coche(p, ID.parquet)).toBe(true);
    expect(coche(p, ID.stratifie)).toBe(false);
  });
});

describe("D83 · le calcul côté serveur accepte les sols et la faïence d'un plan", () => {
  it("la base d'un plan passe le schéma du rapide ; des sols hors bornes sont refusés", () => {
    const m = maison(MAISON94).maison;
    const entree = { nature: "neuf", locale: "fr", R: { surface: 94, niveaux: "pp", codePostal: "45000", finition: "standard", qui: "pros" }, base: { ...m, codePostal: "45000", faience: 18.2 } };
    const ok = entreeRapideNeufSchema.safeParse(entree);
    expect(ok.success).toBe(true);
    expect(ok.success && ok.data.base?.sols?.parquet).toBe(67.01);
    expect(ok.success && ok.data.base?.faience).toBe(18.2);
    expect(entreeRapideNeufSchema.safeParse({ ...entree, base: { ...entree.base, sols: { ...m.sols, parquet: -1 } } }).success).toBe(false);
    expect(entreeRapideNeufSchema.safeParse({ ...entree, base: { ...entree.base, faience: 4000 } }).success).toBe(false);
  });
});
