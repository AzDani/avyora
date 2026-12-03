-- Annulation de 0026 (à n'utiliser qu'en cas de problème) : rend les droits d'avant.
grant insert, update, delete
  on public.rooms, public.documents, public.tasks, public.quotes, public.scenarios,
     public.notifications, public.project_invitations, public.project_members, public.profiles
  to authenticated;
create policy pm_owner on public.project_members for all
  using (exists(select 1 from public.projects p where p.id = project_id and p.owner_id = auth.uid()))
  with check (exists(select 1 from public.projects p where p.id = project_id and p.owner_id = auth.uid()));
alter table public.artisans drop constraint if exists artisans_longueurs;
drop trigger if exists artisans_plafond on public.artisans;
drop function if exists public.artisans_plafond();
create policy activity_access on public.activity_log for select using (public.peut_acceder_projet(project_id));
grant select on public.activity_log to authenticated;
