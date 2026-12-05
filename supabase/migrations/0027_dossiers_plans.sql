-- 0027 · « Tes plans » : les DOSSIERS (plusieurs lots dans un même ensemble, ex. un immeuble) et la CORBEILLE.
-- Décisions de Dani (05/12/2026) :
--   - le regroupement s'appelle « Dossier » ; un plan rangé dedans devient un lot (Lot 1, Lot 2…) ;
--   - supprimer un dossier GARDE ses plans (ils reviennent dans « Plans seuls ») : on delete set null ;
--   - supprimer un plan le met à la CORBEILLE (supprime_le), « Annuler » 8 s, effacé pour de bon après 15 jours.
-- À coller tel quel dans le SQL Editor de Supabase. Rejouable. Retour arrière : 0027_dossiers_plans_retour.sql.

-- ── 1. Les dossiers ──────────────────────────────────────────────────────────────────────────────
create table if not exists public.plan_dossiers (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nom         text not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint plan_dossiers_nom check (char_length(btrim(nom)) between 1 and 120)
);
create index if not exists plan_dossiers_owner on public.plan_dossiers(owner_id, created_at);

-- propriétaire et date de création figés ; garde-fou anti-abus : 100 dossiers par compte
create or replace function public.plan_dossiers_touch()
returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    new.owner_id   := old.owner_id;
    new.created_at := old.created_at;
  else
    perform pg_advisory_xact_lock(hashtextextended('plan_dossiers:' || new.owner_id::text, 0));
    if (select count(*) from public.plan_dossiers d where d.owner_id = new.owner_id) >= 100 then
      raise exception 'plafond_dossiers' using errcode = 'P0001';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists plan_dossiers_touch on public.plan_dossiers;
create trigger plan_dossiers_touch before insert or update on public.plan_dossiers
  for each row execute procedure public.plan_dossiers_touch();

alter table public.plan_dossiers enable row level security;
revoke all on public.plan_dossiers from anon;
revoke truncate, references, trigger on public.plan_dossiers from authenticated;
revoke insert, update on public.plan_dossiers from authenticated;
grant select, delete on public.plan_dossiers to authenticated;
grant insert (nom) on public.plan_dossiers to authenticated;
grant update (nom) on public.plan_dossiers to authenticated;

drop policy if exists plan_dossiers_select on public.plan_dossiers;
create policy plan_dossiers_select on public.plan_dossiers for select to authenticated using (owner_id = auth.uid());
drop policy if exists plan_dossiers_insert on public.plan_dossiers;
create policy plan_dossiers_insert on public.plan_dossiers for insert to authenticated with check (owner_id = auth.uid());
drop policy if exists plan_dossiers_update on public.plan_dossiers;
create policy plan_dossiers_update on public.plan_dossiers for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists plan_dossiers_delete on public.plan_dossiers;
create policy plan_dossiers_delete on public.plan_dossiers for delete to authenticated using (owner_id = auth.uid());

-- ── 2. Le plan : son dossier, son numéro de lot, sa date de mise à la corbeille ─────────────────
alter table public.floor_plans add column if not exists dossier_id  uuid references public.plan_dossiers(id) on delete set null;
alter table public.floor_plans add column if not exists lot         smallint;
alter table public.floor_plans add column if not exists supprime_le timestamptz;
alter table public.floor_plans drop constraint if exists floor_plans_lot;
alter table public.floor_plans add constraint floor_plans_lot check (lot is null or lot between 1 and 999);
create index if not exists floor_plans_dossier on public.floor_plans(dossier_id) where dossier_id is not null;
create index if not exists floor_plans_corbeille on public.floor_plans(owner_id, supprime_le) where supprime_le is not null;

-- un plan ne se range que dans un dossier du MÊME compte (la clé étrangère seule ne le garantit pas)
create or replace function public.floor_plans_dossier_proprio()
returns trigger language plpgsql as $$
begin
  if new.dossier_id is not null and not exists (
    select 1 from public.plan_dossiers d where d.id = new.dossier_id and d.owner_id = new.owner_id
  ) then
    raise exception 'dossier_inconnu' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists floor_plans_dossier_proprio on public.floor_plans;
create trigger floor_plans_dossier_proprio before insert or update of dossier_id on public.floor_plans
  for each row execute procedure public.floor_plans_dossier_proprio();

-- La session range, numérote et met à la corbeille : trois colonnes de plus dans son droit UPDATE (0004).
-- Elles ne font pas avancer la révision (floor_plans_touch ne compte que état, nom, type).
grant update (dossier_id, lot, supprime_le) on public.floor_plans to authenticated;

-- ── 3. La limite de plans ne compte pas la corbeille ────────────────────────────────────────────
-- Même fonction que 0004, une seule différence : `and f.supprime_le is null` dans le comptage. Sans elle,
-- un compte gratuit qui jette son plan ne pourrait plus en dessiner un autre avant 15 jours.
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
  select count(*) into v_n from public.floor_plans f where f.owner_id = p_owner and f.supprime_le is null;
  if v_n >= 200 then raise exception 'plafond_plans' using errcode = 'P0001'; end if;      -- garde-fou anti-abus, Pro compris
  if p_limite is not null and v_n >= p_limite then raise exception 'limite_gratuite' using errcode = 'P0001'; end if;
  insert into public.floor_plans (owner_id, nom, workflow, etat, vue, resume, apercu, schema_etat, editeur_id)
    values (p_owner, coalesce(nullif(btrim(p_nom), ''), 'Plan sans nom'), p_workflow, p_etat, p_vue,
            coalesce(p_resume, '{}'::jsonb), p_apercu, coalesce(p_schema, 0), p_editeur_id)
    returning floor_plans.id, floor_plans.revision into v_id, v_rev;
  return query select v_id, v_rev, false;
end $$;
revoke all on function public.floor_plans_creer(uuid, int, text, text, jsonb, jsonb, jsonb, jsonb, int, text) from public, anon, authenticated;
grant execute on function public.floor_plans_creer(uuid, int, text, text, jsonb, jsonb, jsonb, jsonb, int, text) to service_role;
