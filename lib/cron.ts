import { timingSafeEqual } from "node:crypto";

/**
 * Compare deux secrets à temps constant (pas d'indice par la durée de la réponse). Longueurs différentes, valeur
 * absente ou secret attendu vide = refus.
 */
export function secretsEgaux(recu: string | null | undefined, attendu: string | null | undefined): boolean {
  if (!recu || !attendu) return false;
  const a = Buffer.from(recu, "utf8");
  const b = Buffer.from(attendu, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Vercel Cron envoie « Authorization: Bearer <CRON_SECRET> ». Sans CRON_SECRET, personne ne passe. */
export function cronAutorise(req: Request, secret: string | undefined = process.env.CRON_SECRET): boolean {
  return !!secret && secretsEgaux(req.headers.get("authorization"), `Bearer ${secret}`);
}
