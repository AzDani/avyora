-- Retour de 0021 : supprime le journal des agents (rien d'irremplaçable : l'historique des tournées) et retire la prospection
-- Instagram de admin_prospects.
-- ATTENTION : les prospects Instagram SANS e-mail sont supprimés (l'e-mail redevient obligatoire). Si l'un d'eux a dit STOP,
-- note son @compte avant, pour ne jamais lui réécrire. Les prospects « createur » sont supprimés aussi (cible inconnue avant 0021).
-- La salle Marketing affiche alors « migration 0021 à appliquer » sur les bureaux des agents.
drop table if exists public.admin_agents_journal;

delete from public.admin_prospects where email is null or cible = 'createur';
drop index if exists public.admin_prospects_instagram_unique;
alter table public.admin_prospects drop constraint if exists admin_prospects_createur_instagram;
alter table public.admin_prospects drop constraint if exists admin_prospects_cible_check;
alter table public.admin_prospects add constraint admin_prospects_cible_check check (cible in ('artisan', 'agence', 'architecte', 'societe'));
alter table public.admin_prospects drop constraint if exists admin_prospects_email_ou_instagram;
alter table public.admin_prospects drop constraint if exists admin_prospects_instagram_check;
alter table public.admin_prospects drop constraint if exists admin_prospects_canal_check;
alter table public.admin_prospects alter column email set not null;
alter table public.admin_prospects drop column if exists instagram;
alter table public.admin_prospects drop column if exists canal;
