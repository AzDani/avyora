import { z } from "zod";
import { FEATURES } from "@/lib/features";
import { getUser } from "@/lib/auth";
import { verifierLimite } from "@/lib/ratelimit";
import { refusOrigine } from "@/lib/validation";
import { PLANS_LISTE_MAX, rangerPlans } from "@/lib/plans/data";
import { planIdSchema } from "@/lib/plans/schema";
import { eteinte, erreur, lireCorpsBorne, repondre } from "@/lib/plans/http";

export const runtime = "nodejs";

const corpsSchema = z.object({
  ids: z.array(planIdSchema).min(1).max(PLANS_LISTE_MAX),
  dossier: planIdSchema.nullable(),
});

/** 0027 : range des plans dans un dossier (lots numérotés à la suite), ou les remet dans « Plans seuls » (`dossier: null`). */
export async function POST(req: Request) {
  const horsSite = refusOrigine(req); // CSRF
  if (horsSite) return horsSite;
  if (!FEATURES.plans) return eteinte();
  try {
    const user = await getUser();
    if (!user) return erreur("connexion_requise");
    if (!(await verifierLimite("plan", user.id))) return erreur("trop_de_requetes");
    const corps = await lireCorpsBorne(req, 8_000);
    if (!corps.ok) return corps.res;
    const v = corpsSchema.safeParse(corps.data);
    if (!v.success) return erreur("invalide");
    const n = await rangerPlans([...new Set(v.data.ids.map((x) => x.toLowerCase()))], v.data.dossier);
    if (n < 0) return erreur("introuvable");
    return repondre({ ranges: n });
  } catch {
    return erreur("erreur");
  }
}
