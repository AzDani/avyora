-- 0025 · LinkedIn dans le planning de l'Agent Réseaux (30/11/2026, décision de Daniel).
-- Une plateforme de plus pour les contenus : 'linkedin' (posts du profil Daniel Leal, republiés ou co-signés par la page AVYORA).
-- Rien d'autre ne change : la RLS reste activée sans règle (service_role seulement).

alter table public.admin_reseaux_contenus drop constraint if exists admin_reseaux_contenus_plateformes_check;
alter table public.admin_reseaux_contenus add constraint admin_reseaux_contenus_plateformes_check
  check (plateformes <@ array['youtube', 'youtube_shorts', 'tiktok', 'instagram_reel', 'instagram_post', 'linkedin']::text[] and cardinality(plateformes) <= 6);
