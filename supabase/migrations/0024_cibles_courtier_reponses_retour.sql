-- Retour de 0024. ATTENTION : les réponses aux communautés sont SUPPRIMÉES (elles se repréparent), et les prospects
-- « courtier » ou « chasseur » repassent en « societe » (le métier d'origine est noté dans `note`).
delete from public.admin_reseaux_contenus where type = 'reponse';
alter table public.admin_reseaux_contenus drop column if exists lien;
alter table public.admin_reseaux_contenus drop constraint if exists admin_reseaux_contenus_type_check;
alter table public.admin_reseaux_contenus add constraint admin_reseaux_contenus_type_check
  check (type in ('episode', 'extrait', 'publication', 'carrousel'));

update public.admin_prospects set note = left(concat_ws(' · ', note, 'cible d''origine : ' || cible), 1000), cible = 'societe'
  where cible in ('courtier', 'chasseur');
alter table public.admin_prospects drop constraint if exists admin_prospects_cible_check;
alter table public.admin_prospects add constraint admin_prospects_cible_check
  check (cible in ('artisan', 'agence', 'architecte', 'societe', 'createur'));
