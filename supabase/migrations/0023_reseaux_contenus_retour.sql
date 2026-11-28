-- Retour de 0023 : supprime les contenus de l'Agent Réseaux. Rien d'irremplaçable : les scripts restent sur le Mac de Daniel
-- (avyora-marketing/video/scripts-longs-01.md) et l'amorce se réimporte (avyora-marketing/reseaux/amorce-episodes.json).
-- ATTENTION : les statuts (publié le…) et les chiffres lus sur les captures sont perdus ; exporte-les avant si besoin
-- (node scripts/reseaux.mjs lister). La page /admin/marketing/reseaux affiche alors « Migration 0023 à appliquer ».
drop table if exists public.admin_reseaux_contenus;
