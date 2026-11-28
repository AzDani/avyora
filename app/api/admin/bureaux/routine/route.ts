import { NextResponse } from "next/server";
import { gardeAdmin } from "@/lib/auth";
import { cocherRoutine } from "@/lib/actions/routine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * La case de la routine du CEO, cochée dans les bureaux 3D (28/11/2026). La scène est un script simple, pas une page React :
 * elle poste ici `{ cle }`, et ce point d'entrée passe la main à l'action admin `cocherRoutine` (lib/actions/routine.ts), qui
 * refait sa propre garde. Réservé à l'admin, et seulement depuis le site lui-même (même origine).
 */
export async function POST(request: Request) {
  const refus = await gardeAdmin();
  if (refus) return refus;
  const origine = request.headers.get("origin");
  if (origine && origine !== new URL(request.url).origin) return NextResponse.json({ ok: false, message: "Origine refusée." }, { status: 403 });
  const corps = (await request.json().catch(() => null)) as { cle?: unknown } | null;
  const f = new FormData();
  f.set("cle", typeof corps?.cle === "string" ? corps.cle : "");
  const r = await cocherRoutine(null, f);
  return NextResponse.json(r, { status: r.ok ? 200 : 400, headers: { "Cache-Control": "no-store" } });
}
