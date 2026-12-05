-- Retour arrière de 0027 (dossiers et corbeille de « Tes plans »). Les plans à la corbeille sont RENDUS
-- (supprime_le effacé avec la colonne), les dossiers disparaissent, les plans restent.
revoke update (dossier_id, lot, supprime_le) on public.floor_plans from authenticated;
drop trigger if exists floor_plans_dossier_proprio on public.floor_plans;
drop function if exists public.floor_plans_dossier_proprio();
drop index if exists public.floor_plans_corbeille;
drop index if exists public.floor_plans_dossier;
alter table public.floor_plans drop constraint if exists floor_plans_lot;
alter table public.floor_plans drop column if exists supprime_le;
alter table public.floor_plans drop column if exists lot;
alter table public.floor_plans drop column if exists dossier_id;
drop table if exists public.plan_dossiers;
drop function if exists public.plan_dossiers_touch();

-- floor_plans_creer redevient celle de 0004 (comptage de tous les plans)
create or replace function public.floor_plans_creer(
  p_owner uuid, p_limite int, p_nom text, p_workflow text, p_etat jsonb, p_vue jsonb,
  p_resume jsonb, p_apercu jsonb, p_schema int, p_editeur_id text)
returns table(plan_id uuid, plan_revision int, deja boolean)
language plpgsql security definer set search_path = public as $$
declare v_n int; v_id uuid; v_rev int;
begin
  perform pg_advisory_xact_lock(hashtextextended('floor_plans:' || p_owner::text, 0));
  if p_editeur_id is not null then
    select f.id, f.revision into v_id, v_rev from public.floor_plans f
      where f.owner_id = p_owner and f.editeur_id = p_editeur_id;
    if v_id is not null then
      return query select v_id, v_rev, true;
      return;
    end if;
  end if;
  select count(*) into v_n from public.floor_plans f where f.owner_id = p_owner;
  if v_n >= 200 then raise exception 'plafond_plans' using errcode = 'P0001'; end if;
  if p_limite is not null and v_n >= p_limite then raise exception 'limite_gratuite' using errcode = 'P0001'; end if;
  insert into public.floor_plans (owner_id, nom, workflow, etat, vue, resume, apercu, schema_etat, editeur_id)
    values (p_owner, coalesce(nullif(btrim(p_nom), ''), 'Plan sans nom'), p_workflow, p_etat, p_vue,
            coalesce(p_resume, '{}'::jsonb), p_apercu, coalesce(p_schema, 0), p_editeur_id)
    returning floor_plans.id, floor_plans.revision into v_id, v_rev;
  return query select v_id, v_rev, false;
end $$;
revoke all on function public.floor_plans_creer(uuid, int, text, text, jsonb, jsonb, jsonb, jsonb, int, text) from public, anon, authenticated;
grant execute on function public.floor_plans_creer(uuid, int, text, text, jsonb, jsonb, jsonb, jsonb, int, text) to service_role;
