-- Retour de 0022 : supprime la routine cochée (rien d'irremplaçable : quelles cases ont été cochées, quels jours).
-- Les bureaux affichent alors la ligne de routine sans case, sans planter.
drop table if exists public.admin_routine_ceo;
