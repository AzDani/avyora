import { FEATURES } from "@/lib/features";
import { getUser } from "@/lib/auth";
import { verifierLimite } from "@/lib/ratelimit";
import { refusOrigine } from "@/lib/validation";
import { restaurerPlan } from "@/lib/plans/data";
import { planIdSchema } from "@/lib/plans/schema";
import { eteinte, erreur, repondre } from "@/lib/plans/http";

export const runtime = "nodejs";

/** 0027 : sortir un plan de la corbeille (« Annuler » des 8 s, ou « Restaurer » dans la corbeille). */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const horsSite = refusOrigine(req); // CSRF
  if (horsSite) return horsSite;
  if (!FEATURES.plans) return eteinte();
  try {
    const user = await getUser();
    if (!user) return erreur("connexion_requise");
    const { id } = await ctx.params;
    if (!planIdSchema.safeParse(id).success) return erreur("introuvable");
    if (!(await verifierLimite("plan", user.id))) return erreur("trop_de_requetes");
    if (!(await restaurerPlan(id))) return erreur("introuvable");
    return repondre({ ok: true });
  } catch {
    return erreur("erreur");
  }
}
