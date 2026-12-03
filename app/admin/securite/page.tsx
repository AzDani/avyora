import { notFound } from "next/navigation";
import EnTeteAdmin from "@/components/admin/EnTeteAdmin";
import { getAdmin } from "@/lib/auth";
import { adminsConfigures, lireEvenementsSecu } from "@/lib/data/securite";
import { analyser, masquerIp, type EtatConstat, type EvenementSecu } from "@/lib/securite/sentinelle";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sécurité · Admin" };

/**
 * La salle Sécurité de l'admin (03/12/2026) : le bilan de l'Agent Sentinelle (lib/securite/sentinelle.ts) et les derniers
 * événements du journal de sécurité. Lecture seule. Garde admin DANS la page (en plus du layout et du proxy).
 */
const LIBELLES: Record<string, string> = {
  connexion_reussie: "Connexion", connexion_echouee: "Mot de passe raté", inscription: "Inscription", inscription_echouee: "Inscription refusée",
  deconnexion: "Déconnexion", reset_demande: "Mot de passe oublié", lien_acces_demande: "Lien d'accès demandé", mot_de_passe_change: "Mot de passe changé",
  mot_de_passe_neutralise: "Mot de passe neutralisé", arrivee_a_verifier: "Lien ouvert ailleurs", arrivee_refusee: "« Ce n'est pas moi »",
  compte_supprime: "Compte supprimé", export_donnees: "Export des données", action_admin: "Action admin", acces_refuse: "Admin refusé",
  bareme_charge: "Barème chargé", candidature_artisan: "Candidature artisan", demande_devis: "Demande de devis", reponse_devis: "Réponse d'artisan",
  demande_accompagnement: "Demande d'accompagnement", plan_lien_echoue: "Plan non relié",
};
/** Ce qui compte pour la sécurité, en rouge ou orange dans la liste. */
const SENSIBLES = new Set(["connexion_echouee", "acces_refuse", "arrivee_refusee", "inscription_echouee", "mot_de_passe_change", "compte_supprime"]);
const COULEURS: Record<EtatConstat, string> = { critique: "border-[#f2c4c0] bg-[#fdf1f0] text-[#b42318]", attention: "border-[#f5dcae] bg-[#fdf6e9] text-[#9a5b00]", bon: "border-line bg-surface text-ink" };
const heure = (iso: string) => new Date(iso).toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default async function AdminSecurite() {
  if (!(await getAdmin())) notFound();
  const maintenant = new Date();
  const evenements: EvenementSecu[] | null = await lireEvenementsSecu(maintenant).catch(() => null);
  const b = evenements ? analyser(evenements, adminsConfigures(), maintenant) : null;
  const derniers = (evenements ?? []).filter((e) => e.type !== "action_admin").sort((x, y) => (x.le < y.le ? 1 : -1)).slice(0, 60);

  return (
    <>
      <EnTeteAdmin titre="Sécurité" texte="Ce que l'Agent Sentinelle voit dans le journal de sécurité du site : mots de passe devinés, tentatives sur l'admin, copie du barème, robots. Il prévient, il ne bloque rien." />

      {!b ? (
        <p className="mb-6 rounded-2xl border border-line bg-surface p-4 text-[14px] text-muted">Le journal de sécurité ne se lit pas pour l'instant. Recharge la page dans une minute.</p>
      ) : (
        <>
          <section aria-label="État" className={"mb-6 rounded-2xl border p-4 " + COULEURS[b.niveau === "alerte" ? "critique" : b.niveau === "attention" ? "attention" : "bon"]}>
            <p className="text-[15px] font-semibold">{b.niveau === "alerte" ? "Alerte : quelque chose se passe en ce moment" : b.niveau === "attention" ? "À surveiller" : "Calme : rien d'anormal ces dernières 24 h"}</p>
            <p className="mt-1 text-[13px] opacity-80">{b.dernier ? `Dernier événement : ${heure(b.dernier)}` : "Aucun événement sur 30 jours"}</p>
          </section>

          <section aria-label="Dernières 24 h" className="mb-6 grid gap-3 sm:grid-cols-3">
            <Tuile titre="Mots de passe ratés (24 h)" valeur={String(b.chiffres.connexionsRatees)} detail={`${b.chiffres.connexionsReussies} connexion(s) réussie(s)`} />
            <Tuile titre="Tentatives sur l'admin (24 h)" valeur={String(b.chiffres.accesRefuses)} detail="Comptes connectés sans droit, bloqués" />
            <Tuile titre="Événements relus (24 h)" valeur={String(b.chiffres.evenements)} detail={`${b.chiffres.inscriptions} inscription(s) · ${b.chiffres.baremes} chargement(s) du barème`} />
          </section>

          {b.constats.length > 0 && (
            <>
              <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-[0.06em] text-faint">Ce que la Sentinelle a vu</h2>
              <ul className="mb-6 grid gap-2">
                {b.constats.map((c, i) => (
                  <li key={i} className={"rounded-2xl border p-4 " + COULEURS[c.etat]}>
                    <p className="text-[14px] font-semibold">{c.titre}</p>
                    <p className="mt-1 text-[13px] opacity-85">{c.detail}</p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}

      <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-[0.06em] text-faint">Le journal (60 derniers événements, hors actions admin)</h2>
      <div className="mb-6 overflow-x-auto rounded-2xl border border-line bg-surface">
        <table className="w-full text-left text-[13px]">
          <thead className="text-faint"><tr><th className="px-4 py-2 font-semibold">Quand</th><th className="px-4 py-2 font-semibold">Quoi</th><th className="px-4 py-2 font-semibold">Qui</th><th className="px-4 py-2 font-semibold">Adresse</th></tr></thead>
          <tbody className="divide-y divide-line">
            {derniers.length === 0 && <tr><td colSpan={4} className="px-4 py-3 text-muted">Rien sur 30 jours.</td></tr>}
            {derniers.map((e, i) => (
              <tr key={i} className={SENSIBLES.has(e.type) ? "text-[#9a5b00]" : ""}>
                <td className="num whitespace-nowrap px-4 py-2">{heure(e.le)}</td>
                <td className="px-4 py-2">{LIBELLES[e.type] ?? e.type}</td>
                <td className="max-w-[16rem] truncate px-4 py-2">{e.email ?? (e.userId ? "compte connecté" : "—")}</td>
                <td className="num whitespace-nowrap px-4 py-2">{e.ip ? masquerIp(e.ip) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-[12.5px] text-muted">
        Ce que la Sentinelle ne voit pas : les attaques arrêtées par Vercel avant d'arriver au site, et les appels faits directement au service de connexion de Supabase.
        En cas d'attaque en cours : Vercel → Firewall → « Attack Challenge Mode ».
      </p>
    </>
  );
}

function Tuile({ titre, valeur, detail }: { titre: string; valeur: string; detail: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      <p className="text-[12.5px] font-semibold text-muted">{titre}</p>
      <p className="num mt-1 text-[24px] font-semibold text-ink">{valeur}</p>
      <p className="mt-1 text-[12.5px] text-muted">{detail}</p>
    </div>
  );
}
