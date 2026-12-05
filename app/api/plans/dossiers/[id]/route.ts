import { FEATURES } from "@/lib/features";
import { getUser } from "@/lib/auth";
import { verifierLimite } from "@/lib/ratelimit";
import { refusOrigine } from "@/lib/validation";
import { renommerDossier, supprimerDossier } from "@/lib/plans/data";
import { dossierNomSchema, planIdSchema } from "@/lib/plans/schema";
import { eteinte, erreur, lireCorpsBorne, repondre } from "@/lib/plans/http";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

async function prealable(ctx: Ctx): Promise<{ id: string } | Response> {
  if (!FEATURES.plans) return eteinte();
  const user = await getUser();
  if (!user) return erreur("connexion_requise");
  const { id } = await ctx.params;
  if (!planIdSchema.safeParse(id).success) return erreur("introuvable");
  if (!(await verifierLimite("plan", user.id))) return erreur("trop_de_requetes");
  return { id };
}

/** Renommer un dossier. */
export async function PATCH(req: Request, ctx: Ctx) {
  const horsSite = refusOrigine(req); // CSRF
  if (horsSite) return horsSite;
  try {
    const p = await prealable(ctx);
    if (p instanceof Response) return p;
    const corps = await lireCorpsBorne(req, 2_000);
    if (!corps.ok) return corps.res;
    const v = dossierNomSchema.safeParse(corps.data);
    if (!v.success) return erreur("invalide");
    if (!(await renommerDossier(p.id, v.data.nom))) return erreur("introuvable");
    return repondre({ ok: true });
  } catch {
    return erreur("erreur");
  }
}

/** Supprimer un dossier : ses plans sont GARDÉS et reviennent dans « Plans seuls » (décision de Dani, 05/12/2026). */
export async function DELETE(req: Request, ctx: Ctx) {
  const horsSite = refusOrigine(req); // CSRF
  if (horsSite) return horsSite;
  try {
    const p = await prealable(ctx);
    if (p instanceof Response) return p;
    if (!(await supprimerDossier(p.id))) return erreur("introuvable");
    return new Response(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return erreur("erreur");
  }
}
