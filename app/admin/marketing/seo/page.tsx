import EnTeteAdmin from "@/components/admin/EnTeteAdmin";
import PassagesAgent from "@/components/admin/marketing/PassagesAgent";
import SectionSeo from "@/components/admin/marketing/SectionSeo";
import { ErreurJournal, lirePassages } from "@/lib/data/journal";
import { ErreurSeo, lireSeo } from "@/lib/data/seo";
import type { EntreeJournal } from "@/lib/journal/regles.mjs";
import type { ResumeSeo } from "@/lib/seo/resume";
import { notFound } from "next/navigation";
import { getAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "SEO · Marketing · Admin" };

/**
 * L'Agent SEO (28/11/2026) : le dernier relevé Search Console et la santé des pages (migration 0020), son dernier rapport du
 * lundi avec les points proposés, et ses 7 derniers passages (journal, migration 0021). Lecture seule : le « go » sur une
 * proposition se donne à l'agent ; seul « Marquer comme lu » écrit (le rapport sort alors des priorités).
 */
export default async function AdminSeo() {
  if (!(await getAdmin())) notFound(); // 2e serrure : le layout ne rejoue pas sur une requête RSC partielle
  let seo: ResumeSeo | null = null, sansTable = false;
  let passages: EntreeJournal[] | null = null, sansJournal = false;
  await Promise.all([
    lireSeo().then((x) => { seo = x; }).catch((e) => { sansTable = e instanceof ErreurSeo && e.migrationAbsente; }),
    lirePassages("seo", 7).then((x) => { passages = x; }).catch((e) => { sansJournal = e instanceof ErreurJournal && e.migrationAbsente; }),
  ]);
  return (
    <>
      <EnTeteAdmin titre="SEO" texte="Chaque matin, l'Agent SEO relève Search Console et vérifie les pages du sitemap ; chaque lundi, il écrit le classement et les points d'amélioration. Il ne change rien sur le site sans ton go." />
      <SectionSeo r={seo} migrationAbsente={sansTable} entete={false} />
      <PassagesAgent nom="Agent SEO" passages={passages} migrationAbsente={sansJournal} />
    </>
  );
}
