import { quandTournee } from "@/lib/bureaux/donnees";
import type { EntreeJournal, EtatLigne } from "@/lib/journal/regles.mjs";

/**
 * Les derniers passages d'un agent (journal admin_agents_journal, migration 0021), sur les pages Marketing · SEO et Réseaux :
 * le résumé de chaque tournée, puis le détail (ce qu'il a fait, ses chiffres, ce qui t'attendait) à déplier. Lecture seule.
 */
const PASTILLE: Record<EtatLigne, string> = { critique: "bg-[#d92d20]", attention: "bg-[#f79009]", bon: "bg-[#12b76a]", vide: "bg-line-strong" };

export default function PassagesAgent({ nom, passages, migrationAbsente, maintenant = new Date() }: { nom: string; passages: EntreeJournal[] | null; migrationAbsente: boolean; maintenant?: Date }) {
  return (
    <section aria-labelledby="passages-agent" className="mt-10">
      <h2 id="passages-agent" className="mb-1 text-[18px] font-semibold text-ink">Le journal de l&apos;{nom}</h2>
      <p className="mb-4 text-[13.5px] text-muted">Ses 7 derniers passages, écrits à la fin de chaque tournée (les mêmes que dans les bureaux 3D).</p>
      {!passages ? (
        <p className="rounded-2xl border border-line bg-surface p-4 text-[14px] text-muted">
          {migrationAbsente ? "Migration 0021 à appliquer : le journal des tournées n'existe pas encore." : "Le journal n'a pas pu être lu. Recharge la page dans une minute."}
        </p>
      ) : passages.length === 0 ? (
        <p className="rounded-2xl border border-line bg-surface p-4 text-[14px] text-muted">Pas encore de passage : l&apos;agent écrira ici après sa première tournée.</p>
      ) : (
        <ol className="space-y-2">
          {passages.map((e) => {
            const chiffres = Object.entries(e.chiffres);
            const detail = e.faits.length || chiffres.length || e.attend.length;
            return (
              <li key={e.le} className="rounded-2xl border border-line bg-surface p-4">
                <p className="text-[12.5px] font-semibold text-muted first-letter:uppercase">{quandTournee(e.le, maintenant)}</p>
                <p className="mt-1 text-[14px] text-ink">{e.resume}</p>
                {detail ? (
                  <details className="mt-2 group">
                    <summary className="inline-flex min-h-9 cursor-pointer items-center text-[13px] font-semibold text-brand-700">Le détail</summary>
                    {e.faits.length > 0 && <Lignes titre="Ce qu'il a fait" lignes={e.faits} />}
                    {chiffres.length > 0 && (
                      <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Ses chiffres">
                        {chiffres.map(([k, v]) => <li key={k} className="rounded-full border border-line px-2.5 py-1 text-[12.5px] text-muted">{k} · <b className="num text-ink">{String(v)}</b></li>)}
                      </ul>
                    )}
                    {e.attend.length > 0 && <Lignes titre="Ce qui t'attendait" lignes={e.attend} />}
                    {e.prochaine && <p className="mt-2 text-[12.5px] text-muted">Prochaine tournée : {e.prochaine}</p>}
                  </details>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

function Lignes({ titre, lignes }: { titre: string; lignes: [string, EtatLigne][] }) {
  return (
    <div className="mt-2">
      <p className="text-[12.5px] font-semibold text-muted">{titre}</p>
      <ul className="mt-1 space-y-1">
        {lignes.map(([t, etat], i) => (
          <li key={i} className="flex items-start gap-2 text-[13.5px] text-ink"><span aria-hidden="true" className={"mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full " + PASTILLE[etat]} />{t}</li>
        ))}
      </ul>
    </div>
  );
}
