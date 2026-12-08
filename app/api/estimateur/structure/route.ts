import { NextResponse } from "next/server";
import { sansPrix, sourcesCatalogue } from "@/lib/estimateur/catalogue-neuf";

/**
 * La STRUCTURE du catalogue, sans aucun prix (08/12/2026, décision de Dani : les estimateurs détaillés s'ouvrent sans
 * compte). Lots, postes, libellés, unités et options, pour que l'écran du détaillé se dessine et calcule ses quantités ;
 * tous les prix sont à zéro. Les montants d'un visiteur sans compte viennent de `POST /api/estimateur/apercu`
 * (fourchette arrondie, grands postes en %). Le barème lui-même reste réservé aux comptes (`/api/estimateur/bareme`).
 */
export async function GET() {
  const s = sourcesCatalogue();
  if (!s) return NextResponse.json({ error: "Catalogue indisponible" }, { status: 503 });
  return NextResponse.json(
    { reno: sansPrix(s.reno), neuf: sansPrix(s.neuf) },
    { headers: { "Cache-Control": "public, max-age=3600", "X-Robots-Tag": "noindex" } },
  );
}
