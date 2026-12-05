"use client";

import { useState } from "react";
import Link from "next/link";
import { useLocale } from "@/components/i18n/LangProvider";
import ApercuPlan from "@/components/plans/ApercuPlan";
import { formatsPlans, type DictPlans } from "@/lib/i18n/plans";
import type { ApercuMur } from "@/lib/plans/apercu";
import { FEATURES } from "@/lib/features";

/** La carte d'un plan de « Tes plans », et la liste des estimations nées de lui (sortie de TesPlans, 0027). */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* ─── Une carte de plan ──────────────────────────────────────────────────────── */

export function CartePlan({
  t,
  nom,
  workflow,
  murs,
  m2,
  pieces,
  date,
  ouvert,
  etiquette,
  coche,
  choisi,
  children,
}: {
  t: DictPlans;
  nom: string;
  workflow: "final_plan" | "renovation";
  murs: ApercuMur[] | null;
  m2: number;
  pieces: number;
  date?: string;
  ouvert?: boolean;
  /** 0027 : « Lot 2 » dans un dossier */
  etiquette?: string;
  /** 0027 : la case du mode « Sélectionner », posée en haut à gauche de la vignette */
  coche?: React.ReactNode;
  choisi?: boolean;
  children?: React.ReactNode;
}) {
  const locale = useLocale();
  const f = formatsPlans(locale);
  const ligne = [pieces > 0 && m2 > 0 ? t.commun.m2(f.m2(m2)) : "", pieces > 0 ? t.commun.pieces(pieces) : ""]
    .filter(Boolean)
    .join(" · ");
  return (
    <li className={`card relative flex min-w-0 flex-col overflow-hidden${choisi ? " ring-2 ring-brand-500" : ""}`}>
      {coche}
      <div className="flex h-28 items-center justify-center border-b border-line bg-surface-2 p-3">
        {murs && murs.length ? (
          <ApercuPlan murs={murs} className="h-full w-full" />
        ) : (
          <span className="flex flex-col items-center gap-1.5 text-faint">
            <svg width="26" height="26" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M2.5 7.2 8 2.6l5.5 4.6V13a.8.8 0 0 1-.8.8H3.3a.8.8 0 0 1-.8-.8V7.2Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
              <path d="M6.3 13.8V9.6h3.4v4.2" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
            </svg>
            <span className="text-[12px]">{t.commun.planVide}</span>
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-4">
        {etiquette && <span className="badge-brand w-fit">{etiquette}</span>}
        <p className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="truncate font-semibold text-ink" title={nom}>
            {nom}
          </span>
          {ouvert && <span className="text-[12px] text-faint">· {t.hub.ouvert}</span>}
        </p>
        <p className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
          {/* D89 · rénovation éteinte : un seul type de plan, pas de pastille « Plan final » (Dani, 05/12/2026) */}
          {(workflow !== "final_plan" || FEATURES.planRenovation) && (
            <span className={workflow === "final_plan" ? "badge-brand" : "chip"}>
              {workflow === "final_plan" ? t.commun.typeFinal : t.commun.typeReno}
            </span>
          )}
          {ligne && <span className="data">{ligne}</span>}
        </p>
        {date && <p className="text-[12px] text-faint">{t.commun.modifie(f.date(date))}</p>}
        {children && <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">{children}</div>}
      </div>
    </li>
  );
}

/* ─── Les estimations nées d'un plan (chargées à la demande) ─────────────────── */

type Estim = { id: string; nature: "neuf" | "renovation"; created_at: string };

export function Estimations({ t, planId, n }: { t: DictPlans; planId: string; n: number }) {
  const locale = useLocale();
  const f = formatsPlans(locale);
  const [etat, setEtat] = useState<"ferme" | "charge" | "erreur" | Estim[]>("ferme");
  const ouvrir = async () => {
    if (Array.isArray(etat)) {
      setEtat("ferme");
      return;
    }
    setEtat("charge");
    try {
      const r = await fetch(`/api/plans/${encodeURIComponent(planId)}`, { headers: { Accept: "application/json" } });
      const j = r.ok ? ((await r.json()) as { estimations?: unknown }) : null;
      const l = Array.isArray(j?.estimations) ? (j!.estimations as Record<string, unknown>[]) : null;
      if (!l) throw new Error("estimations");
      setEtat(
        l
          .filter((e) => typeof e.id === "string" && UUID.test(e.id))
          .map((e) => ({
            id: e.id as string,
            nature: e.nature === "neuf" ? "neuf" : "renovation",
            created_at: typeof e.created_at === "string" ? e.created_at : "",
          })),
      );
    } catch {
      setEtat("erreur");
    }
  };
  return (
    <div className="w-full">
      <button
        type="button"
        className="text-[13px] font-medium text-brand-700 hover:underline"
        aria-expanded={Array.isArray(etat)}
        onClick={() => void ouvrir()}
      >
        {t.hub.estimations(n)}
      </button>
      {etat === "charge" && <p className="mt-1 text-[12px] text-faint">{t.hub.estimationsChargement}</p>}
      {etat === "erreur" && <p className="mt-1 text-[12px] text-muted">{t.hub.estimationsErreur}</p>}
      {Array.isArray(etat) && (
        <ul className="mt-1 space-y-1">
          {etat.map((e) => (
            <li key={e.id}>
              <Link href={`/projets/${encodeURIComponent(e.id)}`} className="text-[13px] text-ink hover:text-brand-700">
                {(e.nature === "neuf" ? t.hub.estimationNeuf : t.hub.estimationReno) +
                  (e.created_at ? ` · ${f.date(e.created_at)}` : "")}{" "}
                →
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
