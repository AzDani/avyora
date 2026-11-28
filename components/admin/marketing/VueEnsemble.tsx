import Link from "next/link";
import type { PosteMarketing } from "@/lib/bureaux/donnees";
import type { AgentJournal } from "@/lib/journal/regles.mjs";

/**
 * La vue d'ensemble de Marketing (/admin/marketing) : une carte par agent, comme les trois bureaux de la salle Marketing des
 * bureaux 3D (mêmes données : lib/bureaux/donnees.ts, postesMarketing). Le résumé de son dernier passage, ce qui t'attend, et
 * le lien vers sa sous-page.
 */
const AGENTS: { id: AgentJournal; nom: string; sur: string; couleur: string }[] = [
  { id: "prospection", nom: "Prospection", sur: "E-mails et messages Instagram aux pros du bâtiment", couleur: "#4f46e5" },
  { id: "seo", nom: "SEO", sur: "Classement Google et santé des pages", couleur: "#30a46c" },
  { id: "reseaux", nom: "Réseaux", sur: "Vidéos YouTube, extraits, publications et carrousels", couleur: "#d9486e" },
];
const ETATS: Record<PosteMarketing["etat"], { mot: string; classe: string }> = {
  attend: { mot: "T'attend", classe: "bg-[#fff4e5] text-[#b54708]" },
  travail: { mot: "Au travail", classe: "bg-[#e7f6ee] text-[#0b7a53]" },
  repos: { mot: "Au repos", classe: "bg-surface-2 text-muted" },
  creer: { mot: "À créer", classe: "bg-surface-2 text-faint" },
};

export default function VueEnsemble({ postes }: { postes: Record<AgentJournal, PosteMarketing> }) {
  return (
    <ul className="grid gap-3 md:grid-cols-3">
      {AGENTS.map((a) => {
        const p = postes[a.id], etat = ETATS[p.etat], attend = p.attend.filter((l) => l[1] !== "vide");
        return (
          <li key={a.id}>
            <Link href={p.lien} className="group flex h-full flex-col rounded-2xl border border-line bg-surface p-4 transition-colors hover:border-brand-600">
              <span className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ background: a.couleur }} />
                  <span className="text-[16px] font-semibold text-ink">{a.nom}</span>
                </span>
                <span className={"rounded-full px-2 py-0.5 text-[11.5px] font-semibold " + etat.classe}>{etat.mot}</span>
              </span>
              <span className="mt-0.5 block text-[12.5px] text-muted">{a.sur}</span>
              <span className="mt-3 block text-[13.5px] text-ink">{p.resume}</span>
              {p.tournee && <span className="mt-1 block text-[12px] text-faint">Dernier passage {p.tournee}</span>}
              <span className="mt-3 block text-[12.5px] font-semibold text-muted">Ce qui t&apos;attend</span>
              {attend.length === 0 ? <span className="mt-0.5 block text-[13px] text-muted">Rien pour l&apos;instant.</span> : (
                <span className="mt-1 block space-y-1">
                  {attend.slice(0, 3).map((l) => (
                    <span key={l[0]} className="flex items-start gap-2 text-[13px] text-ink">
                      <span aria-hidden="true" className={"mt-[6px] h-1.5 w-1.5 shrink-0 rounded-full " + (l[1] === "critique" ? "bg-[#d92d20]" : l[1] === "attention" ? "bg-[#f79009]" : "bg-[#12b76a]")} />
                      {l[0]}
                    </span>
                  ))}
                  {attend.length > 3 && <span className="block text-[12.5px] text-muted">Et {attend.length - 3} autre{attend.length - 3 > 1 ? "s" : ""}</span>}
                </span>
              )}
              <span className="mt-auto pt-4 text-[13.5px] font-semibold text-brand-700 group-hover:underline">Ouvrir {a.nom} →</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
