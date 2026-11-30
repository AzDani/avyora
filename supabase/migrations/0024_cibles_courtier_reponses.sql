-- 0024 · Deux nouvelles cibles de prospection et les réponses aux communautés (30/11/2026, décision de Daniel).
--
--    * admin_prospects.cible : + 'courtier' (courtiers en crédit immobilier : l'estimation des travaux d'un achat avec travaux)
--      et + 'chasseur' (chasseurs immobiliers, gestionnaires locatifs). Par e-mail, comme les autres cibles pro.
--    * admin_reseaux_contenus.type : + 'reponse' (une réponse préparée par l'Agent Réseaux pour un forum ou un groupe, que
--      Daniel publie lui-même depuis son compte) ; nouvelle colonne `lien` : l'adresse de la question (https seulement).
-- Rien d'autre ne change : la RLS reste activée sans règle (service_role seulement).

alter table public.admin_prospects drop constraint if exists admin_prospects_cible_check;
alter table public.admin_prospects add constraint admin_prospects_cible_check
  check (cible in ('artisan', 'agence', 'architecte', 'societe', 'createur', 'courtier', 'chasseur'));

alter table public.admin_reseaux_contenus drop constraint if exists admin_reseaux_contenus_type_check;
alter table public.admin_reseaux_contenus add constraint admin_reseaux_contenus_type_check
  check (type in ('episode', 'extrait', 'publication', 'carrousel', 'reponse'));
alter table public.admin_reseaux_contenus add column if not exists lien text
  check (lien is null or (char_length(lien) <= 500 and lien ~ '^https://'));
