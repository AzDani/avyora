import { supabaseServer } from "@/lib/supabase/server";
import { getUser } from "@/lib/auth";

/**
 * Couche d'accès « projets » — Supabase, scopée par utilisateur via la RLS
 * (supabaseServer = session cookie → auth.uid()). Estimateur uniquement : CRUD projet.
 */

export type Projet = {
  id: string;
  nom: string;
  type_bien: string;
  surface: number;
  code_postal: string;
  reponses: Record<string, unknown>;
  archived: boolean;
  created_at: string;
};

/**
 * Plafond de projets par compte, archivés compris : bien au-delà d'un vrai usage, il borne la table pendant la bêta.
 * La base le tient aussi (trigger `projects_plafond`, migration 0005), y compris pour un appel direct à PostgREST.
 */
export const MAX_PROJETS = 200;

/** Le compte a atteint MAX_PROJETS : la route répond 409 avec un message clair (jamais le texte de Postgres). */
export class PlafondProjets extends Error {
  constructor() {
    super("plafond_projets");
    this.name = "PlafondProjets";
  }
}

export async function listProjets(archived: boolean): Promise<Projet[]> {
  const sb = await supabaseServer();
  const user = await getUser();
  if (!user) return [];
  // Seulement SES projets : le partage n'existe pas encore, un projet d'autrui n'a rien à faire dans « Mes projets » (test de sécurité du 03/12/2026).
  const { data, error } = await sb
    .from("projects")
    .select("id, nom, type_bien, surface, code_postal, reponses, archived, created_at")
    .eq("owner_id", user.id)
    .eq("archived", archived)
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as Projet[];
}

export async function getProjet(id: string): Promise<Projet | null> {
  const sb = await supabaseServer();
  const { data } = await sb
    .from("projects")
    .select("id, nom, type_bien, surface, code_postal, reponses, archived, created_at")
    .eq("id", id)
    .maybeSingle();
  return (data as Projet) ?? null;
}

export async function createProjet(input: {
  nom: string;
  typeBien?: string;
  surface: number;
  codePostal: string;
  reponses: unknown;
}): Promise<string | null> {
  const user = await getUser();
  if (!user) return null; // funnel anonyme = rattachement à l'inscription
  const sb = await supabaseServer();
  /* Projets DONT le compte est propriétaire (la RLS montre aussi ceux où il est membre). */
  const { count } = await sb.from("projects").select("id", { count: "exact", head: true }).eq("owner_id", user.id);
  if ((count ?? 0) >= MAX_PROJETS) throw new PlafondProjets();
  const { data, error } = await sb
    .from("projects")
    .insert({
      owner_id: user.id,
      nom: input.nom,
      type_bien: input.typeBien ?? "appartement",
      surface: Number(input.surface),
      code_postal: String(input.codePostal),
      reponses: input.reponses ?? {},
    })
    .select("id")
    .single();
  if (error) {
    /* Deux créations simultanées passées toutes deux sous le comptage : le trigger tranche. */
    if (String(error.message ?? "").includes("plafond_projets")) throw new PlafondProjets();
    throw new Error(error.message);
  }
  return data.id as string;
}

export async function updateProjet(
  id: string,
  patch: { nom: string; typeBien?: string; surface: number; codePostal: string; reponses: unknown }
): Promise<void> {
  const sb = await supabaseServer();
  const { error } = await sb
    .from("projects")
    .update({
      nom: String(patch.nom).trim(),
      type_bien: patch.typeBien ?? "appartement",
      surface: Number(patch.surface),
      code_postal: String(patch.codePostal),
      reponses: patch.reponses ?? {},
      derniere_activite_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

/** Renommage seul (n'altère pas l'estimation). */
export async function renameProjet(id: string, nom: string): Promise<void> {
  const sb = await supabaseServer();
  const { error } = await sb
    .from("projects")
    .update({ nom: String(nom).trim(), derniere_activite_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function setArchived(id: string, archived: boolean): Promise<void> {
  const sb = await supabaseServer();
  const { error } = await sb
    .from("projects")
    .update({ archived, statut: archived ? "archive" : "en_cours" })
    .eq("id", id);
  if (error) throw new Error(error.message);
}
