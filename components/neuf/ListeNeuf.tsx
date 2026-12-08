"use client";

/**
 * La liste des postes du détaillé neuf, rangée par CORPS D'ÉTAT comme la rénovation (revue rénovation /
 * neuf, chantier N10 ; décision D1). Ce que la liste range est décidé dans `lib/estimateur/liste-neuf.ts`
 * (données pures, testées) ; ici, l'affichage, avec les briques de la rénovation (`ListeLots`,
 * `TitrePhase`, `BlocLot`, `LignesLot`) :
 * - 4 grandes phases en intertitres, chaque lot UNE fois, fermé tant qu'on ne l'ouvre pas ;
 * - dans un lot présent à plusieurs étapes du chantier, ses postes sous un sous-titre d'étape ;
 * - les notes des blocs du catalogue en infobulle (N11) : sur l'icône d'information du sous-titre de leur
 *   étape, sinon sur le bouton « À savoir » en tête du lot ouvert (`notesDuLotNeuf`) ; un clic les déplie.
 *   Dans les lignes, le libellé court du poste (`nc`) ; son libellé complet et sa note sont repliés derrière
 *   l'icône de la ligne (`Row`) ;
 * - les postes qui s'excluent sur une ligne de choix : la ligne du poste retenu et ses alternatives en
 *   boutons ; un clic choisit (l'appelant coche, décoche l'autre et met la réponse à jour) ; deux
 *   alternatives cochées (un ancien projet) : les deux lignes, sous un avertissement ; une alternative
 *   qui ne va pas avec la maison (dessinateur au-delà de 150 m², couverture contraire à la toiture) est
 *   désactivée, sa raison en infobulle ;
 * - la carte « Taxes, assurance et frais » (`CarteFraisNeuf`, sous le questionnaire, près du budget) et la
 *   liste « Démarches » (gratuites, en fin de liste) : hors du compte des postes, qui ne compte que les travaux.
 * Les clés `key(lot, nom)` ne changent pas. Aucun montant écrit ici : tout vient du moteur (`htParCle`).
 */
import { Fragment, type ReactNode } from "react";
import { fmt, CustomLines, prixMasques } from "@/components/estimateur/partage";
import { ListeLots, TitrePhase, BlocLot, LignesLot, SousEtape, LigneChoix, SelecteurChoix, type OutilsListe } from "@/components/estimateur/ListeLots";
import { useLocale } from "@/components/i18n/LangProvider";
import { dictNeuf } from "@/lib/i18n/neuf";
import { dictDetail } from "@/lib/i18n/detail";
import { catT } from "@/lib/estimateur/catalog-i18n";
import {
  customLotHT, effRate, isLoc, key, visibleTask, raisonProNeuf, tauxPersoPossibles, PHASES_NEUF, ICON,
  type Ctx, type Selection, type LigneSel, type CustomLine, type Lot, type Tache, type MaisonNeuve,
} from "@/lib/estimateur";
import { INFO_PHASES } from "@/lib/estimateur/etapes-neuf";
import { badgeNeuf, lignesPersoDuLot } from "@/lib/estimateur/detaille-neuf";
import { enHT, montant, persoAffiche } from "@/lib/estimateur/tva";
import { dictTva } from "@/lib/i18n/tva";
import {
  GRANDES_PHASES_NEUF, POSTES_FRAIS_NEUF, sousTitreEtapeNeuf, CARTE_FRAIS, CARTE_DEMARCHES, elementsLotNeuf, lotsAffichesNeuf, notesDuLotNeuf, postesDesElements, postesCochesNeuf,
  alternativeMontreeNeuf, raisonIndisponibleNeuf, type PosteListeNeuf, type LigneChoixNeuf,
} from "@/lib/estimateur/liste-neuf";

/** Ce que la liste fait faire à l'écran : régler une ligne, cocher, choisir une alternative, les lignes perso. */
export interface ActionsListeNeuf {
  maj: (c: string, nom: string, patch: (s: LigneSel) => LigneSel) => void;
  cocher: (l: Lot, t: Tache) => void;
  auto: (l: Lot, t: Tache) => void;
  choisir: (p: PosteListeNeuf) => void;
  ajouterPerso: (lot: string) => void;
  majPerso: (id: string, patch: Partial<CustomLine>) => void;
  supprimerPerso: (id: string) => void;
}

interface PropsCommunes {
  ctx: Ctx; sel: Selection; maison: MaisonNeuve;
  /** HT de chaque ligne chiffrée par le moteur (`buildDevis`), par clé `key(lot, nom)`. */
  htParCle: Map<string, number>;
  open: Record<string, boolean>; onBascule: (k: string) => void;
  seulementCoches: boolean;
  actions: ActionsListeNeuf;
}

const Drapeau = () => (
  <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M3.5 14.5V2.2M3.5 2.6h8.2l-1.8 3 1.8 3H3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
  </svg>
);

/** Les lignes d'un ensemble de postes : chaque poste dans SON bloc du catalogue (le moteur le chiffre
 *  ainsi), avec ce que le neuf ajoute (badge, raison « Pro obligatoire », boutons d'une ligne de choix). */
function rangees({ ctx, sel, htParCle, actions }: Pick<PropsCommunes, "ctx" | "sel" | "htParCle" | "actions">) {
  const coche = ({ l, t }: PosteListeNeuf) => !!sel[key(l.c, t.n)]?.on;
  /* Montant de postes dans l'affichage du projet (HT ou TTC, chaque poste à son taux ; 25/11/2026). */
  const htDe = (postes: PosteListeNeuf[]) => postes.reduce((s, { l, t }) => s + montant(htParCle.get(key(l.c, t.n)) ?? 0, effRate(l, t, sel, ctx), ctx), 0);
  const rangee = (p: PosteListeNeuf, choix?: ReactNode) => (
    <LignesLot key={p.t.id} l={p.l} taches={[p.t]} ctx={ctx} sel={sel} loc={isLoc(p.l.c)} maj={actions.maj} onCocher={actions.cocher} onAuto={actions.auto}
      options={(t) => ({ badge: badgeNeuf(ctx, sel, p.l, t), proRaison: raisonProNeuf(t), choix })} />
  );
  return { coche, htDe, rangee };
}

/** La liste : les outils, les 4 grandes phases et leurs lots, puis les démarches. */
export function ListeNeuf(props: PropsCommunes & { custom: CustomLine[]; outils: OutilsListe }) {
  const { ctx, sel, maison: m, open, onBascule, seulementCoches, actions, custom, outils } = props;
  const locale = useLocale();
  const d = dictNeuf(locale).detail, dl = dictDetail(locale);
  const { coche, htDe, rangee } = rangees(props);

  const raison = (id: string) => {
    const r = raisonIndisponibleNeuf(m, id);
    return r === "architecte" ? d.architecteObligatoire : r === "toiture" ? d.selonToiture : null;
  };

  /** Une ligne de choix : le poste retenu et ses alternatives ; aucune cochée : celle que la maison
   *  désigne, décochée ; deux cochées (un ancien projet) : les deux, sous un avertissement. Le bouton
   *  « Parpaing » quand le parpaing ne porte que le garage (une ligne à part) : jamais pressé. */
  function ligneChoix(ligne: LigneChoixNeuf, membres: PosteListeNeuf[], boutons: PosteListeNeuf[]) {
    const cochees = membres.filter(coche);
    if (seulementCoches && !cochees.length) return null;
    const montrees = cochees.length ? cochees : [alternativeMontreeNeuf(m, membres)];
    const selecteur = (
      <SelecteurChoix titre={ligne.titre[locale]} onChoisir={(id) => { const p = boutons.find((x) => x.t.id === id); if (p && !raison(id)) actions.choisir(p); }}
        alternatives={boutons.map((p) => ({
          v: p.t.id, label: ligne.alternatives.find((a) => a.id === p.t.id)?.court[locale] ?? p.t.n, actif: membres.includes(p) && coche(p),
          indisponible: raison(p.t.id),
        }))} />
    );
    return (
      <LigneChoix key={ligne.cle} avertissement={cochees.length > 1 ? d.choixDoublon : undefined}>
        {montrees.map((p, i) => rangee(p, i === 0 ? selecteur : undefined))}
      </LigneChoix>
    );
  }

  /** Un lot, une seule fois : ses postes de toutes les étapes du chantier, ses lignes perso. */
  function lot(c: string) {
    const elements = elementsLotNeuf(ctx, sel, c);
    const cLines = lignesPersoDuLot(custom, c);
    const cnt = postesCochesNeuf(sel, elements) + cLines.filter((x) => x.on !== false && !x.draft).length;
    if (seulementCoches && cnt === 0) return null;
    const ouvert = !!open[c];
    const amt = htDe(postesDesElements(elements)) + persoAffiche(cLines, c, ctx);
    const notes = notesDuLotNeuf(elements);
    const traduire = (xs: string[]) => xs.map((x) => catT(locale, "notes", x));
    return (
      <BlocLot key={c} ouvert={ouvert} notes={traduire(notes.entete)} labelInfo={dl.liste.infoNote} entete={{
        icone: ICON[c] || "•", nom: catT(locale, "corps", c), cnt, ouvert, onBascule: () => onBascule(c),
        montant: cnt > 0 && !prixMasques() ? fmt(amt, locale) + " " + (enHT(ctx) ? dl.liste.ht : dictTva(locale).reglages.ttc) : "",
      }}>
        {elements.map((e) => {
          if (e.type === "etape") return <SousEtape key={"e-" + e.phase} notes={traduire(notes.etapes[e.phase] ?? [])} labelInfo={dl.liste.infoNote}>{sousTitreEtapeNeuf(e.phase)?.[locale] ?? catT(locale, "phases", e.phase)}</SousEtape>;
          if (e.type === "note") return null;           // en infobulle (N11) : sous-titre d'étape ou « À savoir » du lot
          if (e.type === "choix") return ligneChoix(e.ligne, e.membres, e.boutons);
          return seulementCoches && !coche(e.p) ? null : rangee(e.p);
        })}
        <CustomLines lines={cLines} onAdd={() => actions.ajouterPerso(c)} onUpd={actions.majPerso} onDel={actions.supprimerPerso} guideTva={d.guideTva}
          tvas={(courant) => tauxPersoPossibles(ctx, courant)} enTtc={!enHT(ctx)} />
      </BlocLot>
    );
  }

  const affiches = lotsAffichesNeuf(ctx, sel, custom);
  const ouvertDem = !!open[CARTE_DEMARCHES];
  return (
    <>
      <ListeLots outils={outils} phases={GRANDES_PHASES_NEUF.flatMap((gp, i) => {
        const lots = gp.lots.filter((c) => affiches.includes(c)).map(lot).filter(Boolean);
        return lots.length ? [{ cle: gp.nom, titre: <TitrePhase num={i + 1} nom={catT(locale, "phases", gp.nom)} />, contenu: lots }] : [];
      })} />
      {/* Les démarches du chantier, étape par étape (`INFO_PHASES`) : hors des postes, rien au total. */}
      <div className="dem-c">
        <BlocLot ouvert={ouvertDem} entete={{
          icone: "📋", nom: <>{d.demarchesT} <span className="acc-sous">· {d.demarchesSous}</span></>, cnt: 0, ouvert: ouvertDem,
          onBascule: () => onBascule(CARTE_DEMARCHES), montant: "",
        }}>
          <div className="lotnote">{d.demarchesNote}</div>
          {PHASES_NEUF.filter((ph) => INFO_PHASES[ph]?.dem.length).map((ph) => (
            <Fragment key={ph}>
              <SousEtape>{catT(locale, "phases", ph)}</SousEtape>
              <ul className="dem-l">
                {INFO_PHASES[ph].dem.map((x, i) => <li key={i}><Drapeau /><span><b>{x.quand[locale]}</b> · {x.quoi[locale]}</span></li>)}
              </ul>
            </Fragment>
          ))}
        </BlocLot>
      </div>
    </>
  );
}

/** La carte « Taxes, assurance et frais » : sous le questionnaire, près du budget ; sans TVA ni aléas,
 *  comptés dans le total, hors du compte des postes. */
export function CarteFraisNeuf(props: PropsCommunes) {
  const { ctx, open, onBascule, seulementCoches } = props;
  const locale = useLocale();
  const d = dictNeuf(locale).detail;
  const { coche, htDe, rangee } = rangees(props);
  const postes = POSTES_FRAIS_NEUF.filter(({ t }) => visibleTask(ctx, t));
  const cochees = postes.filter(coche);
  if (seulementCoches && !cochees.length) return null;
  const ouvert = !!open[CARTE_FRAIS];
  const amt = htDe(cochees);
  return (
    <div className="frais-c">
      <BlocLot ouvert={ouvert} entete={{
        icone: "🧾", nom: <>{d.fraisT} <span className="acc-sous">· {d.fraisSous}</span></>, cnt: 0, ouvert, onBascule: () => onBascule(CARTE_FRAIS),
        montant: amt > 0 && !prixMasques() ? fmt(amt, locale) : "",
      }}>
        <div className="lotnote">{d.fraisNote}</div>
        {(seulementCoches ? cochees : postes).map((p) => rangee(p))}
      </BlocLot>
    </div>
  );
}
