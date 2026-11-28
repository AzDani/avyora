-- 0023 · Les contenus de l'Agent Réseaux (28/11/2026).
--
-- Jusqu'ici, ce que prépare l'Agent Réseaux (épisodes YouTube longs, extraits verticaux, publications, carrousels) vivait
-- seulement sur le Mac de Daniel (avyora-marketing/reseaux/calendrier.md, video/scripts-longs-01.md) : invisible depuis son
-- téléphone. L'agent l'importe désormais ici avec scripts/reseaux.mjs ; le site l'affiche sur /admin/marketing/reseaux, où
-- Daniel copie les légendes et coche « Marquer publié ». Le site ne publie RIEN sur aucun réseau.
--    * cle : stable et unique (« episode-L1 », « extrait-L1-1 », « pub-2026-12-01-forfait ») ; un import met à jour par cle.
--    * episode : la cle de l'épisode parent d'un extrait (facultatif).
--    * plateformes : youtube, youtube_shorts, tiktok, instagram_reel, instagram_post.
--    * statut : a_tourner → a_monter → pret → publie (ou abandonne) ; publie_le est posé en passant à « publie ».
--    * stats : les derniers chiffres lus sur les captures, par plateforme ({ "tiktok": { "vues": 1200, "releve_le": "…" } }).
-- Une table que SEUL le serveur lit et écrit (clé service_role) : la RLS est activée sans aucune règle, comme 0019, 0021, 0022.
-- Les règles fines (longueurs, champs connus) sont dans lib/reseaux/regles.mjs ; la base garde des bornes de sécurité.

create table if not exists public.admin_reseaux_contenus (
  id uuid primary key default gen_random_uuid(),
  cle text not null unique check (cle ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$'),
  type text not null check (type in ('episode', 'extrait', 'publication', 'carrousel')),
  titre text not null check (char_length(titre) between 1 and 160),
  episode text references public.admin_reseaux_contenus (cle) on update cascade on delete set null,
  corps text check (corps is null or char_length(corps) <= 20000),
  plateformes text[] not null default '{}' check (plateformes <@ array['youtube', 'youtube_shorts', 'tiktok', 'instagram_reel', 'instagram_post']::text[] and cardinality(plateformes) <= 5),
  prevu_le date,
  heure text check (heure is null or char_length(heure) <= 20),
  fichier text check (fichier is null or char_length(fichier) <= 200),
  legende text check (legende is null or char_length(legende) <= 2200),
  hashtags text check (hashtags is null or char_length(hashtags) <= 500),
  commentaire_epingle text check (commentaire_epingle is null or char_length(commentaire_epingle) <= 1000),
  titres_youtube text[] not null default '{}' check (cardinality(titres_youtube) <= 5 and char_length(array_to_string(titres_youtube, '')) <= 500),
  statut text not null default 'a_tourner' check (statut in ('a_tourner', 'a_monter', 'pret', 'publie', 'abandonne')),
  publie_le timestamptz,
  stats jsonb not null default '{}'::jsonb check (jsonb_typeof(stats) = 'object' and pg_column_size(stats) <= 8000),
  ordre int check (ordre is null or ordre between 0 and 10000),
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now(),
  constraint admin_reseaux_contenus_episode_pas_soi check (episode is null or episode <> cle),
  constraint admin_reseaux_contenus_episode_sans_parent check (type <> 'episode' or episode is null),
  constraint admin_reseaux_contenus_publie_date check (statut <> 'publie' or publie_le is not null)
);
alter table public.admin_reseaux_contenus enable row level security;
create index if not exists admin_reseaux_contenus_type_ordre on public.admin_reseaux_contenus (type, ordre);
create index if not exists admin_reseaux_contenus_prevu on public.admin_reseaux_contenus (prevu_le) where prevu_le is not null;
create index if not exists admin_reseaux_contenus_episode on public.admin_reseaux_contenus (episode) where episode is not null;

comment on table public.admin_reseaux_contenus is 'Contenus de l''Agent Réseaux (épisodes, extraits, publications, carrousels), importés depuis le Mac de Daniel. Le site ne publie rien. Réservée à service_role.';
