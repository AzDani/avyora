import { FEATURES } from "@/lib/features";
import { getUser } from "@/lib/auth";
import { verifierLimite } from "@/lib/ratelimit";
import { refusOrigine } from "@/lib/validation";
import { creerDossier } from "@/lib/plans/data";
import { dossierNomSchema } from "@/lib/plans/schema";
import { eteinte, erreur, lireCorpsBorne, repondre } from "@/lib/plans/http";

export const runtime = "nodejs";

/** 0027 : créer un dossier de « Tes plans » (plusieurs lots d'un même ensemble). */
export async function POST(req: Request) {
  const horsSite = refusOrigine(req); // CSRF
  if (horsSite) return horsSite;
  if (!FEATURES.plans) return eteinte();
  try {
    const user = await getUser();
    if (!user) return erreur("connexion_requise");
    if (!(await verifierLimite("plan", user.id))) return erreur("trop_de_requetes");
    const corps = await lireCorpsBorne(req, 2_000);
    if (!corps.ok) return corps.res;
    const v = dossierNomSchema.safeParse(corps.data);
    if (!v.success) return erreur("invalide");
    const d = await creerDossier(v.data.nom);
    if (d === "plafond") return erreur("plafond");
    return repondre({ dossier: d }, 201);
  } catch {
    return erreur("erreur");
  }
}
