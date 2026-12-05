"use client";

import { useCallback, useEffect, useState } from "react";
import { CartePlan, Estimations } from "@/components/plans/CartePlan";
import { useLocale } from "@/components/i18n/LangProvider";
import { formatsPlans, type DictPlans } from "@/lib/i18n/plans";
import type { ApercuMur } from "@/lib/plans/apercu";
import { clicPlan } from "@/lib/plans/mesure";

/**
 * 0027 · « Tes plans » d'un compte : les DOSSIERS (plusieurs lots d'un même ensemble, ex. un immeuble), les plans
 * seuls, et la CORBEILLE. Décisions de Dani (05/12/2026) : le regroupement s'appelle « Dossier » ; supprimer un
 * dossier garde ses plans ; supprimer un plan le met à la corbeille, avec « Annuler » pendant 8 s, et il y reste
 * 15 jours. Chaque geste appelle l'API puis recharge la liste (`onRecharger`) : l'écran montre toujours la base.
 */

export type CarteCompte = {
  id: string;
  nom: string;
  workflow: "final_plan" | "renovation";
  resume: { m2?: number; pieces?: number } | null;
  apercu: ApercuMur[] | null;
  updated_at: string;
  estimations: number;
  revision: number;
  dossier_id: string | null;
  lot: number | null;
};
export type DossierCompte = { id: string; nom: string };
export type CorbeilleCompte = { id: string; nom: string; supprime_le: string };

const VISIBLES = 3;
const ANNULER_MS = 8000;
const CORBEILLE_JOURS = 15;

type Rep = { ok: boolean; status: number; j: Record<string, unknown> | null };
async function appel(url: string, method: string, corps?: unknown): Promise<Rep> {
  try {
    const r = await fetch(url, {
      method,
      headers: { Accept: "application/json", ...(corps !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: corps !== undefined ? JSON.stringify(corps) : undefined,
      cache: "no-store",
    });
    let j: Record<string, unknown> | null = null;
    try {
      j = r.status === 204 ? null : ((await r.json()) as Record<string, unknown>);
    } catch {
      j = null;
    }
    return { ok: r.ok, status: r.status, j };
  } catch {
    return { ok: false, status: 0, j: null };
  }
}
const urlPlan = (id: string) => `/api/plans/${encodeURIComponent(id)}`;

type Dlg =
  | { k: "ranger"; ids: string[] }
  | { k: "renommerPlan"; p: CarteCompte }
  | { k: "renommerDossier"; d: DossierCompte }
  | { k: "supprimer"; ids: string[] }
  | { k: "supprimerDossier"; d: DossierCompte; n: number }
  | { k: "effacer"; p: CorbeilleCompte };
type Menu = { id: string; x: number; y: number };
type Toast = { msg: string; annuler?: () => void; n: number };

export default function GestionPlans({
  t,
  plans,
  dossiers,
  corbeille,
  onRecharger,
}: {
  t: DictPlans;
  plans: CarteCompte[];
  dossiers: DossierCompte[];
  corbeille: CorbeilleCompte[];
  onRecharger: () => Promise<void>;
}) {
  const g = t.gestion;
  const f = formatsPlans(useLocale());
  const [sel, setSel] = useState<Set<string> | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [dlg, setDlg] = useState<Dlg | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [tous, setTous] = useState(false);
  const [occupe, setOccupe] = useState(false);

  useEffect(() => {
    if (!toast) return;
    const h = setTimeout(() => setToast(null), ANNULER_MS);
    return () => clearTimeout(h);
  }, [toast]);
  useEffect(() => {
    if (!menu && !dlg) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMenu(null);
      setDlg(null);
    };
    const fermer = () => setMenu(null);
    document.addEventListener("keydown", esc);
    window.addEventListener("scroll", fermer, { passive: true });
    window.addEventListener("resize", fermer);
    return () => {
      document.removeEventListener("keydown", esc);
      window.removeEventListener("scroll", fermer);
      window.removeEventListener("resize", fermer);
    };
  }, [menu, dlg]);

  const dire = useCallback((msg: string, annuler?: () => void) => setToast({ msg, annuler, n: Date.now() }), []);
  /* un geste : l'API, puis la liste rechargée, puis le message */
  const geste = useCallback(
    async (fn: () => Promise<string | null>, annuler?: () => void) => {
      setOccupe(true);
      setDlg(null);
      setMenu(null);
      let msg: string | null = null;
      try {
        msg = await fn();
      } catch {
        msg = null;
      }
      await onRecharger();
      setOccupe(false);
      dire(msg ?? g.echec, msg ? annuler : undefined);
    },
    [onRecharger, dire, g.echec],
  );

  const restaurer = (ids: string[]) =>
    void geste(async () => {
      const r = await Promise.all(ids.map((id) => appel(`${urlPlan(id)}/restaurer`, "POST")));
      return r.some((x) => x.ok) ? g.restaure : null;
    });
  const supprimer = (ids: string[]) =>
    void geste(
      async () => {
        const r = await Promise.all(ids.map((id) => appel(urlPlan(id), "DELETE")));
        const n = r.filter((x) => x.ok).length;
        setSel(null);
        return n ? g.misCorbeille(n) : null;
      },
      () => restaurer(ids),
    );
  const ranger = (ids: string[], dossier: string | null, nouveau: string) =>
    void geste(async () => {
      let id = dossier,
        nom = dossiers.find((d) => d.id === dossier)?.nom ?? "";
      if (nouveau) {
        const c = await appel("/api/plans/dossiers", "POST", { nom: nouveau });
        const d = c.j?.dossier as DossierCompte | undefined;
        if (!c.ok || !d?.id) return null;
        id = d.id;
        nom = d.nom;
      }
      if (!ids.length) return nom ? `${g.nouveauDossier} : ${nom}` : null;
      const r = await appel("/api/plans/ranger", "POST", { ids, dossier: id });
      setSel(null);
      if (!r.ok) return null;
      return id ? g.ranges(ids.length, nom) : g.sorti;
    });
  const renommerPlan = (p: CarteCompte, nom: string) =>
    void geste(async () => {
      const r = await appel(urlPlan(p.id), "PATCH", { revision: p.revision, nom });
      if (r.status === 409) return g.conflit;
      return r.ok ? g.renomme : null;
    });
  const dupliquer = (p: CarteCompte) =>
    void geste(async () => {
      const l = await appel(urlPlan(p.id), "GET");
      if (!l.ok || !l.j) return null;
      const nom = g.copie(p.nom).slice(0, 120);
      const c = await appel("/api/plans", "POST", { nom, etat: l.j.etat, ...(l.j.vue ? { vue: l.j.vue } : {}), resume: l.j.resume ?? null });
      if (c.status === 402 || c.status === 409) return g.limite;
      return c.ok ? g.duplique : null;
    });
  const renommerDossier = (d: DossierCompte, nom: string) =>
    void geste(async () => ((await appel(`/api/plans/dossiers/${encodeURIComponent(d.id)}`, "PATCH", { nom })).ok ? g.renomme : null));
  const supprimerDossier = (d: DossierCompte) =>
    void geste(async () => ((await appel(`/api/plans/dossiers/${encodeURIComponent(d.id)}`, "DELETE")).ok ? g.dossierSupprime : null));
  const effacer = (p: CorbeilleCompte) =>
    void geste(async () => ((await appel(`${urlPlan(p.id)}?definitif=1`, "DELETE")).ok ? g.efface : null));

  const ouvrirMenu = (id: string, e: React.MouseEvent<HTMLButtonElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    setMenu((m) => (m?.id === id ? null : { id, x: Math.max(12, Math.min(b.right - 240, window.innerWidth - 252)), y: b.bottom + 6 }));
  };
  const basculer = (id: string) =>
    setSel((s) => {
      const n = new Set(s ?? []);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const groupes = dossiers.map((d) => ({ d, l: plans.filter((p) => p.dossier_id === d.id).sort((a, b) => (a.lot ?? 999) - (b.lot ?? 999)) }));
  const seuls = plans.filter((p) => !p.dossier_id || !dossiers.some((d) => d.id === p.dossier_id));
  const visibles = tous || sel ? seuls : seuls.slice(0, VISIBLES);
  const planDuMenu = menu ? plans.find((p) => p.id === menu.id) : undefined;
  const dossierDuMenu = menu ? dossiers.find((d) => "d:" + d.id === menu.id) : undefined;

  const carte = (p: CarteCompte, dansDossier: boolean) => {
    const nom = p.nom.trim() || t.commun.sansNom;
    const choisi = !!sel?.has(p.id);
    return (
      <CartePlan
        key={p.id}
        t={t}
        nom={nom}
        workflow={p.workflow}
        murs={p.apercu}
        m2={p.resume?.m2 ?? 0}
        pieces={p.resume?.pieces ?? 0}
        date={p.updated_at}
        etiquette={dansDossier && p.lot ? g.lot(p.lot) : undefined}
        choisi={choisi}
        coche={
          sel ? (
            <button
              type="button"
              role="checkbox"
              aria-checked={choisi}
              aria-label={g.choisir(nom)}
              onClick={() => basculer(p.id)}
              className={`absolute left-2.5 top-2.5 z-10 grid h-7 w-7 place-items-center rounded-lg border-2 border-brand-600 text-[14px] font-bold ${choisi ? "bg-brand-600 text-white" : "bg-surface"}`}
            >
              {choisi ? "✓" : ""}
            </button>
          ) : undefined
        }
      >
        <a href={`/plan?id=${encodeURIComponent(p.id)}`} className="btn btn-outline py-2" aria-label={t.hub.ouvrirAria(nom)} {...clicPlan("vitrine_haut")}>
          {t.hub.ouvrir}
        </a>
        {p.estimations > 0 && <Estimations t={t} planId={p.id} n={p.estimations} />}
        {!sel && (
          <button
            type="button"
            className="btn btn-ghost ml-auto h-10 w-10 p-0 text-[20px] leading-none"
            aria-label={g.actions(nom)}
            aria-haspopup="menu"
            aria-expanded={menu?.id === p.id}
            onClick={(e) => ouvrirMenu(p.id, e)}
          >
            ⋯
          </button>
        )}
      </CartePlan>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        {plans.length > 0 && (
          <button type="button" className="btn btn-outline py-2" onClick={() => setSel((s) => (s ? null : new Set()))} aria-pressed={!!sel}>
            {sel ? g.terminer : g.selectionner}
          </button>
        )}
        <button type="button" className="btn btn-outline py-2" onClick={() => setDlg({ k: "ranger", ids: [] })}>
          + {g.nouveauDossier}
        </button>
      </div>

      {groupes.map(({ d, l }) => {
        const m2 = l.reduce((s, p) => s + (p.resume?.m2 ?? 0), 0);
        return (
          <section key={d.id} className="rounded-2xl border-2 border-brand-200 bg-brand-50 p-3 sm:p-4" aria-label={d.nom}>
            <div className="mb-3 flex flex-wrap items-center gap-2 px-1">
              <h3 className="text-[17px] font-semibold tracking-tight text-ink">{d.nom}</h3>
              <span className="chip data">
                {g.lots(l.length)}
                {m2 > 0 ? ` · ${t.commun.m2(f.m2(m2))}` : ""}
              </span>
              <button
                type="button"
                className="btn btn-ghost ml-auto h-10 w-10 p-0 text-[20px] leading-none"
                aria-label={g.actionsDossier(d.nom)}
                aria-haspopup="menu"
                aria-expanded={menu?.id === "d:" + d.id}
                onClick={(e) => ouvrirMenu("d:" + d.id, e)}
              >
                ⋯
              </button>
            </div>
            {l.length ? (
              <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{l.map((p) => carte(p, true))}</ul>
            ) : (
              <p className="px-1 text-[14px] text-muted">{g.dossierVide}</p>
            )}
          </section>
        );
      })}

      {seuls.length > 0 && (
        <div className="space-y-3">
          {dossiers.length > 0 && <h3 className="text-[16px] font-semibold text-ink">{g.plansSeuls}</h3>}
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{visibles.map((p) => carte(p, false))}</ul>
          {!sel && seuls.length > VISIBLES && (
            <button type="button" className="btn btn-ghost py-2" onClick={() => setTous((x) => !x)} aria-expanded={tous}>
              {tous ? t.hub.voirMoins : t.hub.voirTous(seuls.length)}
            </button>
          )}
        </div>
      )}

      {sel && sel.size > 0 && (
        <div className="sticky bottom-3 z-20 mx-auto flex max-w-xl flex-wrap items-center gap-2 rounded-2xl bg-brand-900 px-4 py-2.5 text-white shadow-lg">
          <b className="flex-1 font-semibold">{g.choisis(sel.size)}</b>
          <button type="button" className="btn border border-white/30 bg-transparent py-1.5 text-white" disabled={occupe} onClick={() => setDlg({ k: "ranger", ids: [...sel] })}>
            {g.mettreDossier.replace("…", "")}
          </button>
          <button type="button" className="btn btn-danger py-1.5" disabled={occupe} onClick={() => setDlg({ k: "supprimer", ids: [...sel] })}>
            {g.supprimer}
          </button>
        </div>
      )}

      {corbeille.length > 0 && (
        <details className="rounded-2xl border border-line bg-surface-2 p-4">
          <summary className="cursor-pointer text-[15px] font-semibold text-ink">{g.corbeille(corbeille.length)}</summary>
          <p className="mt-1 text-[13px] text-muted">{g.corbeilleNote}</p>
          <ul className="mt-3 divide-y divide-line">
            {corbeille.map((p) => {
              const fin = new Date(new Date(p.supprime_le).getTime() + CORBEILLE_JOURS * 86_400_000).toISOString();
              return (
                <li key={p.id} className="flex flex-wrap items-center gap-2 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-ink">{p.nom.trim() || t.commun.sansNom}</span>
                    <span className="text-[12px] text-faint">{g.effaceLe(f.date(fin))}</span>
                  </span>
                  <button type="button" className="btn btn-outline py-1.5" disabled={occupe} onClick={() => restaurer([p.id])}>
                    {g.restaurer}
                  </button>
                  <button type="button" className="btn btn-ghost py-1.5 text-danger" disabled={occupe} onClick={() => setDlg({ k: "effacer", p })}>
                    {g.effacer}
                  </button>
                </li>
              );
            })}
          </ul>
        </details>
      )}

      {menu && (
        <>
          <div className="fixed inset-0 z-40" aria-hidden="true" onClick={() => setMenu(null)} />
          <div role="menu" className="card fixed z-50 w-[240px] p-1.5 shadow-lg" style={{ left: menu.x, top: menu.y }}>
            {planDuMenu && (
              <>
                <ItemMenu onClick={() => setDlg({ k: "renommerPlan", p: planDuMenu })}>{g.renommer}</ItemMenu>
                <ItemMenu onClick={() => dupliquer(planDuMenu)}>{g.dupliquer}</ItemMenu>
                <hr className="my-1 border-line" />
                {planDuMenu.dossier_id && dossiers.some((d) => d.id === planDuMenu.dossier_id) ? (
                  <ItemMenu onClick={() => ranger([planDuMenu.id], null, "")}>{g.sortirDossier}</ItemMenu>
                ) : (
                  <ItemMenu onClick={() => setDlg({ k: "ranger", ids: [planDuMenu.id] })}>{g.mettreDossier}</ItemMenu>
                )}
                <hr className="my-1 border-line" />
                <ItemMenu danger onClick={() => setDlg({ k: "supprimer", ids: [planDuMenu.id] })}>
                  {g.supprimer}
                </ItemMenu>
              </>
            )}
            {dossierDuMenu && (
              <>
                <ItemMenu onClick={() => setDlg({ k: "renommerDossier", d: dossierDuMenu })}>{g.renommerDossier}</ItemMenu>
                <hr className="my-1 border-line" />
                <ItemMenu
                  danger
                  onClick={() => setDlg({ k: "supprimerDossier", d: dossierDuMenu, n: plans.filter((p) => p.dossier_id === dossierDuMenu.id).length })}
                >
                  {g.supprimerDossier}
                </ItemMenu>
              </>
            )}
          </div>
        </>
      )}

      {dlg && (
        <Dialogue onFermer={() => setDlg(null)}>
          {dlg.k === "ranger" && <DlgRanger g={g} ids={dlg.ids} dossiers={dossiers} occupe={occupe} onFermer={() => setDlg(null)} onRanger={ranger} />}
          {dlg.k === "renommerPlan" && (
            <DlgNom g={g} titre={g.titreRenommerPlan} valeur={dlg.p.nom} onFermer={() => setDlg(null)} onOk={(n) => renommerPlan(dlg.p, n)} />
          )}
          {dlg.k === "renommerDossier" && (
            <DlgNom g={g} titre={g.titreRenommerDossier} valeur={dlg.d.nom} onFermer={() => setDlg(null)} onOk={(n) => renommerDossier(dlg.d, n)} />
          )}
          {dlg.k === "supprimer" && (
            <DlgConfirme
              titre={g.titreSupprimer(
                dlg.ids.length === 1 ? g.lePlan(plans.find((p) => p.id === dlg.ids[0])?.nom ?? "") : g.lesPlans(dlg.ids.length),
              )}
              texte={g.texteSupprimer}
              non={g.garder}
              oui={g.supprimer}
              onFermer={() => setDlg(null)}
              onOk={() => supprimer(dlg.ids)}
            />
          )}
          {dlg.k === "supprimerDossier" && (
            <DlgConfirme
              titre={g.titreSupprimerDossier(dlg.d.nom)}
              texte={g.texteSupprimerDossier(dlg.n)}
              non={g.garder}
              oui={g.supprimerLeDossier}
              onFermer={() => setDlg(null)}
              onOk={() => supprimerDossier(dlg.d)}
            />
          )}
          {dlg.k === "effacer" && (
            <DlgConfirme
              titre={g.titreEffacer(dlg.p.nom)}
              texte={g.texteEffacer}
              non={g.garder}
              oui={g.effacer}
              onFermer={() => setDlg(null)}
              onOk={() => effacer(dlg.p)}
            />
          )}
        </Dialogue>
      )}

      {toast && (
        <div
          role="status"
          key={toast.n}
          className="fixed bottom-5 left-1/2 z-50 flex max-w-[calc(100%-32px)] -translate-x-1/2 items-center gap-4 rounded-xl bg-brand-900 py-2.5 pl-4 pr-3 text-[15px] text-white shadow-lg"
        >
          <span>{toast.msg}</span>
          {toast.annuler && (
            <button
              type="button"
              className="font-semibold text-brand-200 hover:text-white"
              onClick={() => {
                const a = toast.annuler;
                setToast(null);
                a?.();
              }}
            >
              {g.annuler}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

type G = DictPlans["gestion"];

function ItemMenu({ children, onClick, danger }: { children: React.ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={`block w-full rounded-lg px-3 py-2 text-left text-[15px] ${danger ? "text-danger hover:bg-danger-soft" : "text-ink hover:bg-brand-50"}`}
    >
      {children}
    </button>
  );
}

function Dialogue({ children, onFermer }: { children: React.ReactNode; onFermer: () => void }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={(e) => e.target === e.currentTarget && onFermer()}>
      <div role="dialog" aria-modal="true" className="card w-full max-w-md p-5 shadow-xl">
        {children}
      </div>
    </div>
  );
}

function DlgConfirme(p: { titre: string; texte: string; non: string; oui: string; onFermer: () => void; onOk: () => void }) {
  return (
    <>
      <h3 className="text-[19px] font-semibold tracking-tight text-ink">{p.titre}</h3>
      <p className="mt-2 text-[15px] text-muted">{p.texte}</p>
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" className="btn btn-outline py-2" onClick={p.onFermer}>
          {p.non}
        </button>
        <button type="button" className="btn btn-danger py-2" autoFocus onClick={p.onOk}>
          {p.oui}
        </button>
      </div>
    </>
  );
}

function DlgNom({ g, titre, valeur, onFermer, onOk }: { g: G; titre: string; valeur: string; onFermer: () => void; onOk: (nom: string) => void }) {
  const [nom, setNom] = useState(valeur);
  const propre = nom.trim().replace(/[<>]/g, "").slice(0, 120);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (propre) onOk(propre);
      }}
    >
      <h3 className="text-[19px] font-semibold tracking-tight text-ink">{titre}</h3>
      <label htmlFor="gp-nom" className="mt-3 block text-[14px] font-medium text-ink">
        {g.nom}
      </label>
      <input id="gp-nom" className="input mt-1 w-full" value={nom} maxLength={120} autoFocus onChange={(e) => setNom(e.target.value)} />
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" className="btn btn-outline py-2" onClick={onFermer}>
          {g.annuler}
        </button>
        <button type="submit" className="btn btn-primary py-2" disabled={!propre}>
          {g.renommer}
        </button>
      </div>
    </form>
  );
}

function DlgRanger({
  g,
  ids,
  dossiers,
  occupe,
  onFermer,
  onRanger,
}: {
  g: G;
  ids: string[];
  dossiers: DossierCompte[];
  occupe: boolean;
  onFermer: () => void;
  onRanger: (ids: string[], dossier: string | null, nouveau: string) => void;
}) {
  const [choix, setChoix] = useState<string>(ids.length && dossiers.length ? dossiers[0].id : "nouveau");
  const [nom, setNom] = useState("");
  const propre = nom.trim().replace(/[<>]/g, "").slice(0, 120);
  const ok = choix !== "nouveau" || !!propre;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) onRanger(ids, choix === "nouveau" ? null : choix, choix === "nouveau" ? propre : "");
      }}
    >
      <h3 className="text-[19px] font-semibold tracking-tight text-ink">{ids.length ? g.titreRanger : g.nouveauDossier}</h3>
      {ids.length > 0 && <p className="mt-1 text-[15px] text-muted">{g.texteRanger(ids.length)}</p>}
      {ids.length > 0 && (
        <div className="mt-3 space-y-2">
          {dossiers.map((d) => (
            <label key={d.id} className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 ${choix === d.id ? "border-brand-500 bg-brand-50" : "border-line"}`}>
              <input type="radio" name="gp-dossier" checked={choix === d.id} onChange={() => setChoix(d.id)} />
              <span className="truncate">{d.nom}</span>
            </label>
          ))}
          <label className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 ${choix === "nouveau" ? "border-brand-500 bg-brand-50" : "border-line"}`}>
            <input type="radio" name="gp-dossier" checked={choix === "nouveau"} onChange={() => setChoix("nouveau")} />
            {g.nouveauDossier}
          </label>
        </div>
      )}
      {choix === "nouveau" && (
        <>
          <label htmlFor="gp-dossier-nom" className="mt-3 block text-[14px] font-medium text-ink">
            {g.nomDossier}
          </label>
          <input
            id="gp-dossier-nom"
            className="input mt-1 w-full"
            value={nom}
            maxLength={120}
            placeholder={g.exempleDossier}
            autoFocus
            onChange={(e) => setNom(e.target.value)}
          />
        </>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" className="btn btn-outline py-2" onClick={onFermer}>
          {g.annuler}
        </button>
        <button type="submit" className="btn btn-primary py-2" disabled={!ok || occupe}>
          {ids.length ? g.ranger : g.nouveauDossier}
        </button>
      </div>
    </form>
  );
}
