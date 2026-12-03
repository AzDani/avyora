import { z } from "zod";
import { NextResponse } from "next/server";
import { FEATURES } from "@/lib/features";
import { octetsJsonb, texteIrrecevable } from "@/lib/plans/jsonb";

/**
 * Schémas de validation des entrées API (défense contre injections/malformations/débordements).
 * `reponses` = objet libre du questionnaire : on borne sa taille sérialisée plutôt que chaque champ
 * (le moteur ignore les champs inconnus). Toutes les chaînes sont bornées.
 */
const reponses = z
  .record(z.string(), z.unknown())
  // Une construction neuve porte la description complète de la maison et ~90 postes : jusqu'à
  // 80 000 caractères, seulement quand le neuf est ouvert (FEATURES.neuf) : flag éteint, le serveur
  // se comporte comme avant le neuf. La rénovation garde sa borne de 40 000.
  .refine((r) => JSON.stringify(r).length <= (FEATURES.neuf && reponsesNeuf(r) ? 80_000 : 40_000), "réponses trop volumineuses")
  // Ce que Postgres refuse de ranger en jsonb (caractère nul, moitié de paire UTF-16) : un 400 ici plutôt qu'une
  // erreur de la base au moment d'écrire.
  .refine((r) => Number.isFinite(octetsJsonb(r)), "réponses irrecevables");

/** Les `reponses` d'un projet tiennent dans la borne des routes (taille, caractères acceptés par jsonb). */
export function reponsesDansLaBorne(r: unknown): boolean {
  return reponses.safeParse(r).success;
}

/** Un nom de projet : borné, et sans caractère que Postgres refuse (text n'accepte pas le caractère nul). */
const nomProjet = z.string().trim().min(1).max(120).refine((s) => !texteIrrecevable(s), "nom irrecevable");

/** Un projet neuf : `ctx.nature === "neuf"` ET la description de la maison (`ctx.neuf`, un objet). */
function reponsesNeuf(r: unknown): boolean {
  const ctx = (r as { ctx?: unknown } | null)?.ctx;
  if (!ctx || typeof ctx !== "object") return false;
  const c = ctx as { nature?: unknown; neuf?: unknown };
  return c.nature === "neuf" && !!c.neuf && typeof c.neuf === "object" && !Array.isArray(c.neuf);
}

export const projetCreateSchema = z.object({
  nom: nomProjet,
  typeBien: z.string().max(40).optional(),
  surface: z.coerce.number().positive().max(1_000_000),
  codePostal: z.string().regex(/^\d{5}$/),
  reponses,
});

export const projetPatchSchema = z.union([
  z.object({ archived: z.boolean() }),
  z.object({
    nom: nomProjet,
    typeBien: z.string().max(40).optional(),
    surface: z.coerce.number().positive().max(1_000_000),
    codePostal: z.string().regex(/^\d{5}$/),
    reponses,
  }),
  // Renommage seul (le nom auto « Rénovation — … » peut être remplacé par un libellé libre).
  z.object({ nom: nomProjet }).strict(),
]);

export const pieceSchema = z.object({
  pieceId: z.union([z.string(), z.number()]).optional(),
  nom: z.string().trim().min(1).max(80),
  typePiece: z.string().max(40).optional(),
  longueur: z.coerce.number().positive().max(1000),
  largeur: z.coerce.number().positive().max(1000),
  hauteur: z.coerce.number().positive().max(20).optional(),
  portes: z.coerce.number().int().min(0).max(100).optional(),
  fenetres: z.coerce.number().int().min(0).max(100).optional(),
  carrelageSol: z.boolean().optional(),
  faience: z.boolean().optional(),
});

export const depenseSchema = z.object({
  corpsEtat: z.string().trim().min(1).max(60),
  libelle: z.string().trim().min(1).max(200),
  // 5 M€ au plus : la colonne `montant` est un real (float4), exact au centime jusqu'à ~130 000 €, à l'euro au-delà.
  // Au moins 1 centime : le montant est arrondi au centime avant l'écriture, et la base refuse 0 (CHECK de 0005).
  montant: z.coerce.number().min(0.01).max(5_000_000),
  /** fp fourni-posé (matériaux + main-d'œuvre), mo main-d'œuvre seule, mat matériaux seuls (budget réel, 25/11/2026). */
  nature: z.enum(["fp", "mo", "mat"]).default("fp"),
  /** TVA de la facture (25/11/2026) : son taux, et son montant seulement pour une facture à plusieurs taux
   *  (sinon le serveur la recalcule depuis le montant TTC). Absents : TVA non renseignée. */
  tauxTva: z.enum(["0", "5.5", "10", "20", "multi"]).optional(),
  tva: z.coerce.number().min(0).max(5_000_000).optional(),
});

/** Le budget « Matériel et outillage » fixé par l'utilisateur (null : revenir à celui de l'estimation). */
export const budgetMaterielSchema = z.object({
  montant: z.union([z.coerce.number().min(0).max(1_000_000), z.null()]),
});

/** Suivi de chantier (POST /api/projects/[id]/statut) : clé « corps|nom » bornée, 0 à démarrer, 1 en cours, 2 terminé. */
export const statutTacheSchema = z.object({
  key: z.string().min(1).max(200),
  state: z.union([z.literal(0), z.literal(1), z.literal(2)]),
});
/** Au plus autant de statuts qu'un projet peut porter de tâches, avec une large marge. */
export const MAX_STATUTS = 2000;

export const chantierStatutSchema = z.object({
  taskId: z.union([z.string(), z.number()]).transform(String),
  statut: z.enum(["a_faire", "en_cours", "fait"]),
});

export const artisanSchema = z.object({
  nom: z.string().trim().min(1).max(120),
  corpsEtat: z.string().max(60).optional(),
  telephone: z.string().max(40).optional(),
  email: z.string().max(200).optional(),
  ville: z.string().max(120).optional(),
  note: z.string().max(2000).optional(),
});

/** Parse + valide. Renvoie {ok:true,data} ou {ok:false,res} (400 générique, sans fuite d'info). */
export function valider<T>(
  schema: z.ZodType<T>,
  body: unknown
): { ok: true; data: T } | { ok: false; res: NextResponse } {
  const r = schema.safeParse(body);
  if (!r.success) {
    return { ok: false, res: NextResponse.json({ error: "Données invalides." }, { status: 400 }) };
  }
  return { ok: true, data: r.data };
}

/**
 * Contrat émis par l'éditeur de plan. C'est une entrée qui traverse une frontière : elle est
 * validée comme telle, même si elle vient de notre propre maquette.
 *
 * Le numéro de version est vérifié AVANT la forme : c'est à ça qu'il sert. Un contrat d'une
 * autre version majeure n'est pas « invalide », il est produit par une version du logiciel que
 * ce code ne sait pas lire — et le message le dit, au lieu du « Données invalides. » générique.
 *
 * Le volume est borné à 1,5 Mo sérialisé : une géométrie sur plusieurs niveaux avec sa
 * traçabilité pèse quelques centaines de kilo-octets ; au-delà, c'est autre chose.
 */
export const MAJEURE_CONTRAT_PLAN = 1;
export const planImportSchema = z
  .object({
    contrat: z.string().optional(),
    plan: z.object({ id: z.string().nullable().optional(), nom: z.string().max(200).optional() }).optional(),
  })
  .loose()
  // Les trois contrôles sont séparés pour que le message dise LEQUEL a échoué : « Données
  // invalides » n'apprendrait rien à quelqu'un dont le plan vient d'une autre version.
  .refine((c) => typeof c.contrat === "string" && /^\d+\.\d+\.\d+$/.test(c.contrat),
    { message: "numéro de contrat absent ou malformé — ce fichier ne vient pas de l'éditeur de plan" })
  .refine((c) => typeof c.contrat !== "string" || !/^\d+\.\d+\.\d+$/.test(c.contrat)
    || Number(c.contrat.split(".")[0]) === MAJEURE_CONTRAT_PLAN,
    { message: `ce plan vient d'une autre version de l'éditeur (contrat ${MAJEURE_CONTRAT_PLAN}.x attendu)` })
  .refine((c) => JSON.stringify(c).length <= 1_500_000, { message: "plan trop volumineux" });

/** Lit le JSON du body sans jeter (retourne null si invalide → la validation échouera proprement). */
export async function jsonBody(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

/**
 * CSRF (routes à session par cookie) : refuse (403) une requête dont l'en-tête `Origin` existe et n'est pas le site
 * (l'origine de la requête, ou NEXT_PUBLIC_SITE_URL). Sans `Origin` (outils, anciens navigateurs) : acceptée.
 * Renvoie la réponse à retourner telle quelle, ou null.
 */
export function refusOrigine(req: Request): NextResponse | null {
  const origine = req.headers.get("origin");
  if (!origine || origine === new URL(req.url).origin) return null;
  try {
    if (process.env.NEXT_PUBLIC_SITE_URL && origine === new URL(process.env.NEXT_PUBLIC_SITE_URL).origin) return null;
  } catch { /* URL du site mal formée : seule l'origine de la requête compte */ }
  return NextResponse.json({ error: "Origine refusée." }, { status: 403 });
}
