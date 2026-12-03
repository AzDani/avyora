-- 0026 · Durcissement après le test de sécurité du 03/12/2026 (accord de Daniel).
--
-- Le test n'a trouvé AUCUNE fuite. Il a trouvé des portes d'écriture restées ouvertes depuis les débuts (0001), que le site
-- n'utilise pas : un compte connecté pouvait, en appelant l'API de Supabase directement, remplir la base (pièces, devis,
-- scénarios, tâches… sans limite de taille) ou ajouter n'importe quel autre compte comme membre de son projet.
--
-- Ce que le site fait encore et qui CONTINUE de marcher : lire ces tables (export « Mes données »), le carnet d'artisans
-- personnel (lib/data/artisans.ts), les projets, les dépenses, les plans. L'écriture par le serveur (service_role) et par les
-- déclencheurs n'est pas touchée.
--
-- Annulation : 0026_durcissement_ecritures_retour.sql.

-- 1) Les tables enfants des projets et les invitations/membres : lecture seule pour les comptes (l'export les lit encore).
revoke insert, update, delete, truncate, references, trigger
  on public.rooms, public.documents, public.tasks, public.quotes, public.scenarios,
     public.notifications, public.project_invitations, public.project_members
  from anon, authenticated;

-- 2) Membres d'un projet : plus d'ajout par le propriétaire en direct (il pouvait y mettre le compte de n'importe qui).
--    La lecture (pm_access) reste ; le partage, quand il existera, passera par le serveur.
drop policy if exists pm_owner on public.project_members;

-- 3) Le profil est créé par le déclencheur d'inscription (security definer) ; le site ne l'écrit jamais depuis le navigateur.
revoke insert, update, delete, truncate, references, trigger on public.profiles from anon, authenticated;

-- 4) Le carnet d'artisans personnel reste écrivable par son propriétaire, mais borné (comme projects et expenses en 0005).
alter table public.artisans drop constraint if exists artisans_longueurs;
alter table public.artisans add constraint artisans_longueurs check (
  char_length(nom) between 1 and 200 and char_length(corps_etat) <= 100
  and coalesce(char_length(telephone), 0) <= 30 and coalesce(char_length(email), 0) <= 320
  and coalesce(char_length(ville), 0) <= 120 and coalesce(char_length(note), 0) <= 2000) not valid;

create or replace function public.artisans_plafond() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if (select count(*) from public.artisans where owner_id = new.owner_id) >= 500 then
    raise exception 'plafond_artisans' using errcode = 'P0001';
  end if;
  return new;
end; $$;
revoke all on function public.artisans_plafond() from public, anon, authenticated;
drop trigger if exists artisans_plafond on public.artisans;
create trigger artisans_plafond before insert on public.artisans for each row execute function public.artisans_plafond();

-- 5) Le journal de sécurité : personne d'autre que le serveur ne le lit ni ne l'écrit.
drop policy if exists activity_access on public.activity_log;
revoke all on public.activity_log from anon, authenticated;

-- 6) Les tables de l'admin et le moteur de prix : déjà fermées par la RLS, on retire aussi les droits restés par défaut
--    (TRUNCATE, que la RLS ne bloque pas), comme pour reseau_* et stripe_events.
revoke all on public.admin_charges, public.admin_rendez_vous, public.admin_claude_releves, public.admin_agents_appels,
  public.admin_prospects, public.admin_seo_releves, public.admin_seo_rapports, public.admin_agents_journal,
  public.admin_routine_ceo, public.admin_reseaux_contenus
  from anon, authenticated;
-- moteur_prix (0002) n'existe pas dans toutes les bases : on ne la touche que si elle est là.
do $$ begin
  if to_regclass('public.moteur_prix') is not null then
    execute 'revoke all on public.moteur_prix from anon, authenticated';
  end if;
end $$;
