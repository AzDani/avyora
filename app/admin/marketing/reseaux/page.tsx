import EnTeteAdmin from "@/components/admin/EnTeteAdmin";
import PassagesAgent from "@/components/admin/marketing/PassagesAgent";
import VueReseaux from "@/components/admin/marketing/VueReseaux";
import { ErreurJournal, lirePassages } from "@/lib/data/journal";
import { ErreurReseaux, lireReseaux } from "@/lib/data/reseaux";
import type { EntreeJournal } from "@/lib/journal/regles.mjs";
import type { Contenu } from "@/lib/reseaux/regles.mjs";
import { notFound } from "next/navigation";
import { getAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Réseaux · Marketing · Admin" };

/**
 * L'Agent Réseaux (28/11/2026) : ce qu'il a préparé (table de la migration 0023, importée depuis le Mac avec
 * scripts/reseaux.mjs), lisible et copiable depuis le téléphone, puis ses 7 derniers passages (journal, migration 0021).
 * Sans la migration 0023 : un message calme, le journal reste affiché.
 */
export default async function AdminReseaux() {
  if (!(await getAdmin())) notFound(); // 2e serrure : le layout ne rejoue pas sur une requête RSC partielle
  let contenus: Contenu[] | null = null, sansTable = false;
  let passages: EntreeJournal[] | null = null, sansJournal = false;
  await Promise.all([
    lireReseaux().then((x) => { contenus = x; }).catch((e) => { sansTable = e instanceof ErreurReseaux && e.migrationAbsente; }),
    lirePassages("reseaux", 7).then((x) => { passages = x; }).catch((e) => { sansJournal = e instanceof ErreurJournal && e.migrationAbsente; }),
  ]);
  return (
    <>
      <EnTeteAdmin titre="Réseaux" texte="L'Agent Réseaux prépare tes vidéos et tes publications ; toi, tu tournes, tu montes et tu publies. Ici, tout est prêt à copier depuis ton téléphone. Le site ne publie rien." />
      <VueReseaux contenus={contenus} migrationAbsente={sansTable} />
      <PassagesAgent nom="Agent Réseaux" passages={passages} migrationAbsente={sansJournal} />
    </>
  );
}
