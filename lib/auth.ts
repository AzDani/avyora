import { cache } from "react";
import type { User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { journaliser } from "@/lib/audit";
import { PLANS_MAX_BETA, betaActive } from "@/lib/beta";

/**
 * Utilisateur authentifié courant (server components / route handlers), ou null.
 * Passe par la session cookie → RLS. À utiliser pour gater l'accès et scoper les données.
 *
 * Enveloppé dans cache() de React : la coque appelle getUser() deux fois (AuthNav pour la nav
 * desktop, MobileNav pour la nav mobile), et chaque page protégée l'appelle encore. Sans
 * mémoïsation, un même rendu payait plusieurs allers-retours vers l'auth Supabase, en série
 * avant l'envoi du HTML. cache() déduplique à l'échelle d'UNE requête — aucun partage entre
 * utilisateurs, donc aucun risque de fuite de session.
 */
export const getUser = cache(async () => {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.getUser();
  if (error) return null;
  return data.user;
});

/**
 * Allow-list d'administrateurs (emails), configurée via ADMIN_EMAILS (séparés par des virgules).
 * Les tables globales (référentiel de prix, questionnaire) sont partagées entre tous les tenants :
 * seul un admin doit pouvoir les modifier. Sans ADMIN_EMAILS défini → personne n'est admin (fail-safe).
 * L'adresse doit aussi être CONFIRMÉE : un compte créé sur l'adresse admin sans l'avoir prouvée n'est pas admin.
 */
export function estAdmin(user: User | null): boolean {
  if (!user?.email || !user.email_confirmed_at) return false;
  const allow = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return allow.includes(user.email.toLowerCase());
}

export async function getAdmin() {
  const user = await getUser();
  return estAdmin(user) ? user : null;
}

/**
 * Abonné (payant ou accès manuel) : le statut Pro d'avant la bêta, qui reste après elle.
 * Ordre : plan Stripe (`app_metadata.plan === 'pro'`, posé par le webhook) → allow-list PRO_EMAILS
 * (accès manuel) → admins Pro d'office. Sans rien → free (fail-safe). Sert aussi à reconnaître, pendant
 * la bêta, celui qui a un abonnement à gérer (Mon compte, Tarifs).
 */
/**
 * Un abonnement Stripe à GÉRER (portail de résiliation) : plan payant posé par le webhook ET client Stripe connu.
 * Différent d'`estAbonne`, qui compte aussi les admins et l'accès manuel (PRO_EMAILS) : eux ont les droits Pro sans
 * rien à résilier. Revue du 12/11/2026 : le compte admin voyait « AVYORA Pro · Gérer / résilier mon abonnement » avec
 * un vieil identifiant client des tests Stripe, et le portail répondait une erreur.
 */
export function aUnAbonnementStripe(user: User | null): boolean {
  if (!user) return false;
  const m = (user.app_metadata ?? {}) as { plan?: string; stripe_customer_id?: unknown };
  return m.plan === "pro" && typeof m.stripe_customer_id === "string" && m.stripe_customer_id.startsWith("cus_");
}

export function estAbonne(user: User | null): boolean {
  if (!user) return false;
  if (estAdmin(user)) return true;
  const plan = (user.app_metadata as { plan?: string } | undefined)?.plan;
  if (plan === "pro") return true;
  const allow = (process.env.PRO_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return !!user.email && allow.includes(user.email.toLowerCase());
}

/**
 * Droits Pro — l'estimateur détaillé, l'export PDF, la sauvegarde illimitée, le suivi, les plans (sans
 * limite pour un abonné, {@link limitePlans}). Un abonné les a toujours ; PENDANT LA BÊTA (lib/beta.ts, jusqu'à la fin du 31/12/2026 heure de
 * Paris), tout utilisateur connecté DONT L'ADRESSE EST CONFIRMÉE les a aussi : c'est l'adresse qu'on voulait.
 * La confirmation est obligatoire côté Supabase, mais on ne s'en remet pas à ce seul réglage : un compte non
 * confirmé ou anonyme (si l'un des deux réglages basculait) n'a pas les droits de la bêta. Après la bêta, sans
 * redéploiement, on retombe sur `estAbonne` : exactement le comportement d'avant. Anonyme → jamais Pro.
 */
export function estPro(user: User | null, maintenant: Date = new Date()): boolean {
  if (!user) return false;
  return estAbonne(user) || (betaActive(maintenant) && !!user.email_confirmed_at && !user.is_anonymous);
}

/**
 * Les plans qu'un compte peut enregistrer : la limite que `POST /api/plans` passe à la fonction SQL. Sans limite pour
 * un abonné (`null` ; le plafond SQL de 200 vaut pour tous) ; pendant la bêta, {@link PLANS_MAX_BETA} pour un inscrit
 * qui a les droits sans abonnement (contre-examen R4 : pas de quoi remplir la base avec des comptes gratuits) ; 1
 * sinon (la limite gratuite d'avant).
 */
export function limitePlans(user: User, maintenant: Date = new Date()): number | null {
  if (estAbonne(user)) return null;
  return estPro(user, maintenant) ? PLANS_MAX_BETA : 1;
}

/**
 * Garde pour les route handlers admin : renvoie une réponse 401/403 à retourner tel quel,
 * ou null si l'appelant est bien administrateur. Génériques (pas de fuite d'info).
 */
export async function gardeAdmin(): Promise<NextResponse | null> {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });
  if (!estAdmin(user)) {
    await journaliser("acces_refuse", { userId: user.id, email: user.email, payload: { cible: "admin" } });
    return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
  }
  return null;
}
