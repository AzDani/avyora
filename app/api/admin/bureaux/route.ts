import { NextResponse } from "next/server";
import { gardeAdmin } from "@/lib/auth";
import { listInscrits, listPlansAdmin, listDemandesAccompagnement } from "@/lib/data/admin";
import { compteAModerer, listArtisansAdmin, listDemandesDevisAdmin } from "@/lib/data/reseau";
import { lireEnLigne, lireJournee } from "@/lib/presence";
import { aujourdhuiParis } from "@/lib/reseau/candidature";
import { construireBureaux } from "@/lib/bureaux/donnees";
import { mesurerServeurs } from "@/lib/bureaux/serveurs";
import { entreesStripe, listCharges, listRendezVous } from "@/lib/data/gestion";
import { appelsDuMois, dernierReleve } from "@/lib/data/claude";
import { ErreurProspection, lireProspection } from "@/lib/data/prospection";
import { ErreurSeo, lireSeo } from "@/lib/data/seo";
import { ErreurJournal, lireJournal } from "@/lib/data/journal";
import { lireRoutine } from "@/lib/data/routine";
import { bilanSentinelle } from "@/lib/data/securite";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Le contenu des pièces des bureaux virtuels (réservé admin), relu chaque minute par la page. Les inscrits sont le
 * socle : s'ils ne se lisent pas, la réponse est une erreur. Chaque autre source qui échoue vaut null : seule sa
 * pièce passe « lecture impossible » (lib/bureaux/donnees.ts). Lecture seule : rien n'est écrit ici.
 */
export async function GET() {
  const refus = await gardeAdmin();
  if (refus) return refus;
  try {
    const maintenant = new Date();
    let echecsClaude = 0;
    const pasLu = () => { echecsClaude++; return null; };
    let sansTableProspection = false, sansTableSeo = false, sansTableJournal = false;
    const [inscrits, plans, demandes, artisans, devis, avisAModerer, enLigne, journee, serveurs, charges, entrees, rendezVous, releveClaude, appelsClaude, prospection, seo, journal, routine, securite] = await Promise.all([
      listInscrits(),
      listPlansAdmin().catch(() => null),
      listDemandesAccompagnement().catch(() => null),
      listArtisansAdmin().catch(() => null),
      listDemandesDevisAdmin().catch(() => null),
      compteAModerer().catch(() => null),
      lireEnLigne().catch(() => null),
      lireJournee(aujourdhuiParis(maintenant)).catch(() => null),
      mesurerServeurs(maintenant.getTime()).catch(() => null),
      listCharges().catch(() => null),
      entreesStripe(maintenant.getTime()).catch(() => null),
      listRendezVous(0, 2).catch(() => null),
      dernierReleve().catch(pasLu),
      appelsDuMois(maintenant).catch(pasLu),
      lireProspection(maintenant).catch((e) => { sansTableProspection = e instanceof ErreurProspection && e.migrationAbsente; return null; }),
      lireSeo().catch((e) => { sansTableSeo = e instanceof ErreurSeo && e.migrationAbsente; return null; }),
      lireJournal(maintenant).catch((e) => { sansTableJournal = e instanceof ErreurJournal && e.migrationAbsente; return null; }),
      // la routine du CEO (migration 0022) : absente ou illisible, la ligne s'affiche sans case
      lireRoutine(maintenant).catch(() => null),
      // l'Agent Sentinelle : le journal de sécurité des 30 derniers jours (illisible = la salle Sécurité le dit)
      bilanSentinelle(maintenant).catch(() => null),
    ]);
    const donnees = construireBureaux({ inscrits, plans, demandes, artisans, devis, avisAModerer, enLigne, journee, serveurs, charges, entrees, rendezVous, cleClaude: !!process.env.ANTHROPIC_API_KEY, releveClaude, appelsClaude, sansTablesClaude: echecsClaude === 2, prospection, sansTableProspection, seo, sansTableSeo, journal, sansTableJournal, routine, securite, maintenant });
    return NextResponse.json(donnees, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[admin/bureaux] lecture impossible :", e);
    return NextResponse.json({ error: "Lecture impossible" }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
