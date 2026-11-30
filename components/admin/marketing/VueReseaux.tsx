import BoutonCopier from "@/components/admin/marketing/BoutonCopier";
import MarquerPublie from "@/components/admin/marketing/MarquerPublie";
import TexteMarkdown from "@/components/admin/marketing/TexteMarkdown";
import { jourParis } from "@/lib/journal/regles.mjs";
import { NOMS_PLATEFORMES, NOMS_STATS, NOMS_STATUTS, NOMS_TYPES, STATS, organiser, peutMarquerPublie, type Contenu, type EpisodeEtExtraits } from "@/lib/reseaux/regles.mjs";

/**
 * Ce que l'Agent Réseaux a préparé (/admin/marketing/reseaux), pensé pour le TÉLÉPHONE : Daniel publie depuis son téléphone.
 * En tête, la vidéo à tourner ; puis ce qui sort cette semaine (légende, hashtags et commentaire à copier), ce qui est prêt
 * sans date, et ce qui est publié (avec les chiffres lus sur les captures). Le site ne publie rien : « Marquer publié »
 * note seulement que Daniel l'a fait.
 */
export default function VueReseaux({ contenus, migrationAbsente, maintenant = new Date() }: { contenus: Contenu[] | null; migrationAbsente: boolean; maintenant?: Date }) {
  if (!contenus)
    return (
      <Encart>
        {migrationAbsente
          ? "Migration 0023 à appliquer : la table des contenus de l'Agent Réseaux n'existe pas encore. Applique-la dans le SQL Editor de Supabase ; l'agent y rangera ensuite ses épisodes et ses publications."
          : "La lecture des contenus a échoué. Recharge la page dans une minute."}
      </Encart>
    );
  if (!contenus.length) return <Encart>Rien pour l&apos;instant : l&apos;agent range ici ses épisodes et ses publications à sa tournée du lundi.</Encart>;
  const o = organiser(contenus, maintenant), auj = jourParis(maintenant);
  return (
    <div className="space-y-8">
      <section aria-labelledby="a-tourner">
        <h2 id="a-tourner" className="mb-3 text-[18px] font-semibold text-ink">À tourner</h2>
        {o.aTourner ? <CarteATourner e={o.aTourner} /> : <Encart>Aucun épisode à tourner : tout est tourné. L&apos;agent proposera les suivants.</Encart>}
        {o.suivants.length > 0 && (
          <p className="mt-2 text-[13px] text-muted">Ensuite : {o.suivants.map((c) => court(c.titre)).join(" · ")}</p>
        )}
        {o.auMontage.length > 0 && (
          <div className="mt-3 rounded-2xl border border-line bg-surface p-4">
            <p className="text-[13px] font-semibold text-ink">Au montage</p>
            <ul className="mt-1 space-y-1 text-[13.5px] text-muted">
              {o.auMontage.map(({ episode, extraits }) => <li key={episode.cle}>{court(episode.titre)} · {extraits.length} extrait{extraits.length > 1 ? "s" : ""} à couper</li>)}
            </ul>
          </div>
        )}
      </section>

      <section aria-labelledby="cette-semaine">
        <h2 id="cette-semaine" className="mb-1 text-[18px] font-semibold text-ink">Cette semaine</h2>
        <p className="mb-3 text-[13px] text-muted">Ce qui sort dans les 7 jours. Copie, colle dans l&apos;appli, publie, puis « Marquer publié ».</p>
        {o.semaine.length === 0 ? <Encart>Rien de prévu cette semaine pour l&apos;instant.</Encart> : (
          <ul className="space-y-3">{o.semaine.map((c) => <li key={c.cle}><CartePublication c={c} jour={jourTexte(c.prevu_le!, auj)} enRetard={c.enRetard} /></li>)}</ul>
        )}
      </section>

      {o.reponses.length > 0 && (
        <section aria-labelledby="communautes">
          <h2 id="communautes" className="mb-1 text-[18px] font-semibold text-ink">Répondre aux communautés</h2>
          <p className="mb-3 text-[13px] text-muted">Des questions repérées sur les forums et les groupes. Ouvre la question, copie la réponse, publie depuis ton compte, puis « Marquer publié ».</p>
          <ul className="space-y-3">{o.reponses.map((c) => <li key={c.cle}><CarteReponse c={c} /></li>)}</ul>
        </section>
      )}

      {o.prets.length > 0 && (
        <section aria-labelledby="prets">
          <h2 id="prets" className="mb-1 text-[18px] font-semibold text-ink">Prêt à publier</h2>
          <p className="mb-3 text-[13px] text-muted">Sans date : à glisser quand tu veux.</p>
          <ul className="space-y-3">{o.prets.map((c) => <li key={c.cle}><CartePublication c={c} /></li>)}</ul>
        </section>
      )}

      <section aria-labelledby="publies">
        <h2 id="publies" className="mb-3 text-[18px] font-semibold text-ink">Publié</h2>
        {o.publies.length === 0 ? <Encart>Rien de publié pour l&apos;instant.</Encart> : (
          <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
            {o.publies.map((c) => (
              <li key={c.cle} className="p-4">
                <p className="text-[14px] font-semibold text-ink">{c.titre}</p>
                <p className="text-[12.5px] text-muted">{NOMS_TYPES[c.type]}{c.publie_le ? ` · publié le ${dateFr(c.publie_le)}` : ""}{c.plateformes.length ? ` · ${c.plateformes.map((p) => NOMS_PLATEFORMES[p]).join(", ")}` : ""}</p>
                <Stats c={c} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Encart({ children }: { children: React.ReactNode }) {
  return <p className="rounded-2xl border border-line bg-surface p-4 text-[14px] text-muted">{children}</p>;
}

/** « L1. « J'étais de l'autre côté du devis » (…) · 8 à 10 min » → « L1. « J'étais de l'autre côté du devis » » */
const court = (titre: string) => titre.replace(/\s*\(.*?\)\s*/g, " ").replace(/\s·\s\d.*$/, "").trim();
const dateFr = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" });
function jourTexte(jour: string, auj: string) {
  const d = new Date(jour + "T12:00:00Z"), demain = new Date(Date.parse(auj + "T12:00:00Z") + 864e5).toISOString().slice(0, 10);
  const long = d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  return jour === auj ? `Aujourd'hui · ${long}` : jour === demain ? `Demain · ${long}` : long.charAt(0).toUpperCase() + long.slice(1);
}

function Puces({ c }: { c: Contenu }) {
  return (
    <ul className="mt-1.5 flex flex-wrap gap-1.5" aria-label="Où le publier">
      <li className="rounded-full bg-surface-2 px-2.5 py-0.5 text-[12px] font-semibold text-muted">{NOMS_TYPES[c.type]}</li>
      {c.plateformes.map((p) => <li key={p} className="rounded-full border border-line px-2.5 py-0.5 text-[12px] text-muted">{NOMS_PLATEFORMES[p]}</li>)}
    </ul>
  );
}

function BlocACopier({ titre, texte, aCopier, quoi }: { titre: string; texte: React.ReactNode; aCopier: string; quoi: string }) {
  return (
    <div className="mt-3 rounded-xl border border-line p-3">
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <p className="text-[12.5px] font-semibold text-muted">{titre}</p>
        <BoutonCopier texte={aCopier} quoi={quoi} />
      </div>
      <div className="whitespace-pre-line break-words text-[14px] leading-relaxed text-ink">{texte}</div>
    </div>
  );
}

function TitresYoutube({ c }: { c: Contenu }) {
  if (!c.titres_youtube.length) return null;
  return (
    <div className="mt-3">
      <p className="text-[12.5px] font-semibold text-muted">Titres YouTube au choix</p>
      <ul className="mt-1 space-y-1.5">
        {c.titres_youtube.map((t, i) => (
          <li key={i} className="flex items-center justify-between gap-3 rounded-xl border border-line p-2.5 pl-3">
            <span className="min-w-0 text-[14px] text-ink">{t}</span>
            <BoutonCopier texte={t} quoi={`le titre ${i + 1}`} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function CarteATourner({ e }: { e: EpisodeEtExtraits }) {
  const { episode: c, extraits } = e;
  return (
    <article className="rounded-2xl border border-brand-600/40 bg-surface p-4">
      <p className="text-[12.5px] font-semibold text-brand-700">Le prochain épisode</p>
      <h3 className="mt-0.5 text-[16px] font-semibold text-ink">{c.titre}</h3>
      <Puces c={c} />
      <TitresYoutube c={c} />
      {c.corps && (
        <details className="mt-3 rounded-xl border border-line">
          <summary className="flex min-h-11 cursor-pointer items-center px-3 text-[14px] font-semibold text-brand-700">Le script</summary>
          <div className="border-t border-line px-3 pb-3"><TexteMarkdown texte={c.corps} /></div>
        </details>
      )}
      {extraits.length > 0 && (
        <div className="mt-3">
          <p className="text-[12.5px] font-semibold text-muted">Les extraits à couper ensuite ({extraits.length})</p>
          <ul className="mt-1 space-y-1.5">
            {extraits.map((x) => (
              <li key={x.cle} className="rounded-xl border border-line">
                {x.corps ? (
                  <details>
                    <summary className="flex min-h-11 cursor-pointer items-center px-3 text-[13.5px] text-ink">{x.titre}</summary>
                    <div className="border-t border-line px-3 pb-3"><TexteMarkdown texte={x.corps} /></div>
                  </details>
                ) : <p className="px-3 py-2.5 text-[13.5px] text-ink">{x.titre}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}

function CartePublication({ c, jour, enRetard }: { c: Contenu; jour?: string; enRetard?: boolean }) {
  const legende = [c.legende, c.hashtags].filter(Boolean).join("\n\n");
  return (
    <article className="rounded-2xl border border-line bg-surface p-4">
      {jour && (
        <p className="flex flex-wrap items-center gap-2 text-[13px] font-semibold text-ink">
          <span>{jour}{c.heure ? ` · ${c.heure}` : ""}</span>
          {enRetard && <span className="rounded-full bg-[#fff4e5] px-2 py-0.5 text-[11.5px] text-[#b54708]">en retard</span>}
        </p>
      )}
      <h3 className={(jour ? "mt-1 " : "") + "text-[15.5px] font-semibold text-ink"}>{c.titre}</h3>
      <Puces c={c} />
      <p className="mt-1.5 text-[12.5px] text-muted">{NOMS_STATUTS[c.statut]}{c.fichier ? " · fichier : " : ""}{c.fichier && <span className="break-all font-medium text-ink">{c.fichier}</span>}</p>
      {legende && <BlocACopier titre="Légende et hashtags" quoi="la légende" aCopier={legende} texte={<>{c.legende}{c.hashtags && <span className="mt-2 block text-brand-700">{c.hashtags}</span>}</>} />}
      {c.commentaire_epingle && <BlocACopier titre="Commentaire à épingler" quoi="le commentaire" aCopier={c.commentaire_epingle} texte={c.commentaire_epingle} />}
      <TitresYoutube c={c} />
      {c.corps && (
        <details className="mt-3 rounded-xl border border-line">
          <summary className="flex min-h-11 cursor-pointer items-center px-3 text-[14px] font-semibold text-brand-700">{c.type === "carrousel" ? "Le texte des slides" : "Le script"}</summary>
          <div className="border-t border-line px-3 pb-3"><TexteMarkdown texte={c.corps} /></div>
        </details>
      )}
      {peutMarquerPublie(c.statut) && <div className="mt-3"><MarquerPublie cle={c.cle} titre={c.titre} /></div>}
    </article>
  );
}

/** Une réponse aux communautés : la question (extrait et lien), la réponse à copier. Le site ne publie rien. */
function CarteReponse({ c }: { c: Contenu }) {
  return (
    <article className="rounded-2xl border border-line bg-surface p-4">
      <h3 className="text-[15.5px] font-semibold text-ink">{c.titre}</h3>
      {c.legende && <blockquote className="mt-2 border-l-2 border-line pl-3 text-[13.5px] italic leading-relaxed text-muted">{c.legende}</blockquote>}
      {c.lien && (
        <a href={c.lien} target="_blank" rel="noopener noreferrer nofollow" className="mt-2 inline-flex min-h-11 items-center text-[14px] font-semibold text-brand-700 underline-offset-2 hover:underline">
          Ouvrir la question ↗
        </a>
      )}
      {c.corps && <BlocACopier titre="Ta réponse" quoi="la réponse" aCopier={c.corps} texte={c.corps} />}
      {c.commentaire_epingle && <p className="mt-2 text-[12.5px] text-muted">{c.commentaire_epingle}</p>}
      {peutMarquerPublie(c.statut) && <div className="mt-3"><MarquerPublie cle={c.cle} titre={c.titre} /></div>}
    </article>
  );
}

const nf = new Intl.NumberFormat("fr-FR");
function Stats({ c }: { c: Contenu }) {
  const lignes = Object.entries(c.stats);
  if (!lignes.length) return <p className="mt-1 text-[12.5px] text-faint">Pas encore de chiffres (envoie les captures à l&apos;agent 48 h après).</p>;
  return (
    <ul className="mt-2 space-y-1">
      {lignes.map(([p, s]) => (
        <li key={p} className="text-[13px] text-muted">
          <b className="text-ink">{NOMS_PLATEFORMES[p as keyof typeof NOMS_PLATEFORMES]}</b>
          {" · "}
          {STATS.filter((k) => s[k] != null).map((k) => `${k === "retention_pct" || k === "duree_moyenne_s" ? String(s[k]).replace(".", ",") : nf.format(s[k]!)} ${NOMS_STATS[k]}`).join(" · ")}
          {s.releve_le && <span className="text-faint"> (relevé le {new Date(s.releve_le + "T12:00:00Z").toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" })})</span>}
        </li>
      ))}
    </ul>
  );
}
