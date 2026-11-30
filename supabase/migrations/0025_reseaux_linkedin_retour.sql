-- Retour de 0025 : LinkedIn est retiré des plateformes des contenus (les contenus gardent leurs autres plateformes).
update public.admin_reseaux_contenus set plateformes = array_remove(plateformes, 'linkedin') where 'linkedin' = any(plateformes);
alter table public.admin_reseaux_contenus drop constraint if exists admin_reseaux_contenus_plateformes_check;
alter table public.admin_reseaux_contenus add constraint admin_reseaux_contenus_plateformes_check
  check (plateformes <@ array['youtube', 'youtube_shorts', 'tiktok', 'instagram_reel', 'instagram_post']::text[] and cardinality(plateformes) <= 5);
