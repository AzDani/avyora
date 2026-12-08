"use client";

/**
 * L'aperçu d'une estimation pour un visiteur SANS COMPTE (décision de Dani du 08/12/2026) : la fourchette arrondie
 * calculée par le serveur (`lib/estimateur/apercu.ts`) et ses grands postes en % du total. Aucun prix de ligne.
 */
import type { ApercuAnonyme } from "@/lib/estimateur/apercu";
import { useLocale } from "@/components/i18n/LangProvider";
import { catT } from "@/lib/estimateur/catalog-i18n";
import { dictCompteEstimation } from "@/lib/i18n/compte-estimation";
import { euroAvant, euroApres } from "@/lib/i18n/nombres";
import { CountUp } from "./CountUp";

export function FourchetteApercu({ apercu }: { apercu: ApercuAnonyme | null }) {
  const locale = useLocale();
  const nf = locale === "en" ? "en-US" : "fr-FR";
  if (!apercu) return <>—</>;
  return (
    <>{euroAvant(locale)}<CountUp value={apercu.bas} nf={nf} />{euroApres(locale)}<span style={{ opacity: .55 }}> – </span>{euroAvant(locale)}<CountUp value={apercu.haut} nf={nf} />{euroApres(locale)}</>
  );
}

/** « Gros postes : Électricité 32 % · Plomberie 20 % · … » (texte, une ligne). */
export function texteGrandsPostes(apercu: ApercuAnonyme | null, locale: string, n = 3): string {
  if (!apercu || !apercu.postes.length) return "";
  const tc = dictCompteEstimation(locale === "en" ? "en" : "fr");
  const pct = (v: number) => (locale === "en" ? `${v}%` : `${v} %`);
  return tc.postes + " : " + apercu.postes.slice(0, n).map((p) => `${catT(locale, "corps", p.corps)} ${pct(p.part)}`).join(" · ");
}

export function GrandsPostes({ apercu, n }: { apercu: ApercuAnonyme | null; n?: number }) {
  const locale = useLocale();
  const t = texteGrandsPostes(apercu, locale, n);
  return t ? <div className="postes-apercu">{t}</div> : null;
}
