import EnTeteAdmin from "@/components/admin/EnTeteAdmin";
import VueEnsemble from "@/components/admin/marketing/VueEnsemble";
import { postesMarketing } from "@/lib/bureaux/donnees";
import { ErreurJournal, lireJournal, type JournalAgents } from "@/lib/data/journal";
import { ErreurProspection, lireProspection } from "@/lib/data/prospection";
import { lireSeo } from "@/lib/data/seo";
import type { ResumeProspection } from "@/lib/prospection/statuts";
import type { ResumeSeo } from "@/lib/seo/resume";
import { notFound } from "next/navigation";
import { getAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Marketing · Admin" };

/**
 * Marketing (28/11/2026) : une catégorie à trois sous-pages, comme les trois bureaux de la salle Marketing des bureaux 3D :
 * Prospection (/admin/marketing/prospection), SEO (/admin/marketing/seo) et Réseaux (/admin/marketing/reseaux). Ici, la vue
 * d'ensemble : l'état de chaque agent, tiré de son journal et des vrais chiffres (le même calcul que les bureaux 3D). Une
 * lecture qui échoue n'empêche pas d'afficher le reste.
 */
export default async function AdminMarketing() {
  if (!(await getAdmin())) notFound(); // 2e serrure : le layout ne rejoue pas sur une requête RSC partielle
  let journal: JournalAgents | null = null, sansTableJournal = false;
  let prospection: ResumeProspection | null = null, sansTableProspection = false;
  let seo: ResumeSeo | null = null;
  await Promise.all([
    lireJournal().then((x) => { journal = x; }).catch((e) => { sansTableJournal = e instanceof ErreurJournal && e.migrationAbsente; }),
    lireProspection().then((x) => { prospection = x; }).catch((e) => { sansTableProspection = e instanceof ErreurProspection && e.migrationAbsente; }),
    lireSeo().then((x) => { seo = x; }).catch(() => {}),
  ]);
  const postes = postesMarketing({ journal, sansTableJournal, prospection, sansTableProspection, seo, maintenant: new Date() });
  return (
    <>
      <EnTeteAdmin titre="Marketing" texte="Trois agents, comme les trois bureaux de la salle Marketing : Prospection écrit aux pros du bâtiment, SEO suit Google, Réseaux prépare tes vidéos et tes publications. Rien ne part et rien ne se publie sans toi." />
      <VueEnsemble postes={postes} />
    </>
  );
}
