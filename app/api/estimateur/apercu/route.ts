import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { verifierLimite, clientIp } from "@/lib/ratelimit";
import { refusOrigine } from "@/lib/validation";
import { calculApercuDetaille } from "@/lib/estimateur/apercu-detaille";

/**
 * L'aperçu d'une estimation DÉTAILLÉE pour un visiteur sans compte (08/12/2026, décision de Dani) : l'écran envoie ses
 * réponses (contexte, postes cochés, lignes perso), il reçoit une fourchette arrondie et les grands postes en %
 * (`lib/estimateur/apercu.ts`). Jamais un prix de ligne. Un compte n'en a pas besoin (il calcule sur place avec le
 * barème) : il reçoit la même chose.
 *
 * Plafond `apercu` par IP (un compte : par compte) : assez pour remplir un détaillé, pas pour relever le barème poste
 * par poste.
 */
export async function POST(req: Request) {
  const horsSite = refusOrigine(req); // CSRF
  if (horsSite) return horsSite;
  const user = await getUser();
  if (!(await verifierLimite("apercu", user ? `u:${user.id}` : `ip:${await clientIp()}`))) {
    return NextResponse.json({ error: "Trop de requêtes. Réessaie dans un instant." }, { status: 429 });
  }
  let brut: unknown;
  try {
    const texte = await req.text();
    if (texte.length > 200_000) return NextResponse.json({ error: "Requête trop grande" }, { status: 413 });
    brut = JSON.parse(texte);
  } catch {
    return NextResponse.json({ error: "JSON illisible" }, { status: 400 });
  }
  const r = calculApercuDetaille(brut);
  if (!r.ok) return NextResponse.json({ error: "Paramètres invalides" }, { status: 400 });
  return NextResponse.json({ apercu: r.apercu }, { headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" } });
}
