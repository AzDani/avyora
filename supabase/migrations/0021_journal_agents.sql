-- 0021 · Le journal des agents et la prospection Instagram (28/11/2026).
-- (Numérotée 0021 : le numéro 0020 a déjà servi à l'Agent SEO, 0020_seo.sql.)
--
-- 1) Le journal des agents de la salle Marketing (Prospection, SEO, Réseaux). À chaque tournée, la tâche Claude Code du Mac de
--    Daniel écrit une ligne avec scripts/journal-agent.mjs : ce qu'elle a fait (faits), ses chiffres, ce qui attend Daniel
--    (attend) et sa prochaine tournée. Le site ne fait que LIRE (bureaux 3D : clic sur le bureau d'un agent).
--    Une table que SEUL le serveur lit et écrit (clé service_role) : la RLS est activée sans aucune règle.
--    * faits et attend : des tableaux de lignes [texte, état], état = critique | attention | bon | vide (12 lignes au plus).
--    * chiffres : un petit objet { libellé: valeur } (8 paires au plus).
--    * jour : le jour de Paris de la tournée.
--
-- 2) La prospection Instagram dans admin_prospects : Daniel envoie lui-même, à la main, les messages préparés par l'agent.
--    * canal : 'email' (toutes les lignes existantes) ou 'instagram'.
--    * instagram : le @compte, en minuscules ; unique (un @compte n'est jamais importé deux fois ; plusieurs lignes sans
--      @compte restent possibles, Postgres ne compare pas les vides entre eux).
--    * l'e-mail devient facultatif, mais il faut au moins un e-mail OU un @compte.
--    * nouvelle cible 'createur' (particuliers et créateurs qui racontent leur rénovation), seulement sur Instagram.
--    Les 20 prospects déjà en base restent valides tels quels (canal 'email', e-mail présent, cibles inchangées).

create table if not exists public.admin_agents_journal (
  id uuid primary key default gen_random_uuid(),
  le timestamptz not null default now(),
  agent text not null check (agent in ('prospection', 'seo', 'reseaux')),
  jour date not null,
  resume text not null check (char_length(resume) between 1 and 300),
  faits jsonb not null default '[]'::jsonb check (jsonb_typeof(faits) = 'array' and jsonb_array_length(faits) <= 12),
  chiffres jsonb not null default '{}'::jsonb check (jsonb_typeof(chiffres) = 'object'),
  attend jsonb not null default '[]'::jsonb check (jsonb_typeof(attend) = 'array' and jsonb_array_length(attend) <= 12),
  prochaine text check (prochaine is null or char_length(prochaine) <= 80)
);
alter table public.admin_agents_journal enable row level security;
create index if not exists admin_agents_journal_agent_le on public.admin_agents_journal (agent, le desc);

comment on table public.admin_agents_journal is 'Journal des tournées des agents de la salle Marketing (Prospection, SEO, Réseaux), écrit depuis le Mac de Daniel. Réservée à service_role.';

alter table public.admin_prospects add column if not exists canal text not null default 'email';
alter table public.admin_prospects add column if not exists instagram text;
alter table public.admin_prospects alter column email drop not null;
alter table public.admin_prospects drop constraint if exists admin_prospects_canal_check;
alter table public.admin_prospects add constraint admin_prospects_canal_check check (canal in ('email', 'instagram'));
alter table public.admin_prospects drop constraint if exists admin_prospects_instagram_check;
alter table public.admin_prospects add constraint admin_prospects_instagram_check check (instagram is null or instagram ~ '^@[a-z0-9._]{1,30}$');
alter table public.admin_prospects drop constraint if exists admin_prospects_email_ou_instagram;
alter table public.admin_prospects add constraint admin_prospects_email_ou_instagram check (email is not null or instagram is not null);
alter table public.admin_prospects drop constraint if exists admin_prospects_cible_check;
alter table public.admin_prospects add constraint admin_prospects_cible_check check (cible in ('artisan', 'agence', 'architecte', 'societe', 'createur'));
alter table public.admin_prospects drop constraint if exists admin_prospects_createur_instagram;
alter table public.admin_prospects add constraint admin_prospects_createur_instagram check (cible <> 'createur' or canal = 'instagram');
create unique index if not exists admin_prospects_instagram_unique on public.admin_prospects (instagram) where instagram is not null;

comment on table public.admin_prospects is 'Prospects de l''Agent Prospection : e-mails envoyés depuis le Mac de Daniel, messages Instagram envoyés à la main par Daniel. « stop » = ne plus jamais écrire, sur aucun canal. Réservée à service_role.';
