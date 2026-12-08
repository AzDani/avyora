import { FEATURES } from "@/lib/features";
import { editeurHebergeSansPrix } from "@/lib/editeur/heberger";

/**
 * L'éditeur de plan d'un visiteur SANS COMPTE (08/12/2026, décision de Dani : on dessine sans compte, il en faut un pour
 * enregistrer). Le proxy réécrit `/plan` vers ici quand il n'y a pas de session (l'adresse affichée reste /plan). Même
 * éditeur, rendu au build, mais SANS AUCUN PRIX dans la page (`retirerPrixEditeur`) : le budget se voit avec un compte.
 */
export const dynamic = "force-static";

export async function GET() {
  if (!FEATURES.plans) return new Response("Not found", { status: 404 });
  return new Response(await editeurHebergeSansPrix(), {
    headers: { "Content-Type": "text/html; charset=utf-8", "X-Robots-Tag": "noindex" },
  });
}
