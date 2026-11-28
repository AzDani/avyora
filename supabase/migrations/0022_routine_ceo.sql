-- 0022 · La routine du CEO dans les bureaux 3D (28/11/2026).
--
-- « Où mettre ton énergie aujourd'hui » (/admin/bureaux) finit par une routine fixe très courte, à cocher (« Répondre aux
-- commentaires et messages sur tes réseaux (15 min) », texte dans lib/bureaux/liste-du-jour.ts, ROUTINE_CEO). Cochée, la ligne
-- disparaît jusqu'au lendemain (heure de Paris). Daniel coche depuis le Mac OU le téléphone : la case est donc en base, pas
-- dans le navigateur.
--    * une ligne = une case cochée un jour donné : (cle, jour) unique ; le lendemain, rien n'est coché.
--    * jour : le jour de Paris, calculé par le serveur (jamais par le navigateur).
-- Une table que SEUL le serveur lit et écrit (clé service_role, action admin lib/actions/routine.ts) : la RLS est activée sans
-- aucune règle, comme 0019 et 0021. Tant qu'elle n'existe pas, la ligne s'affiche sans case.

create table if not exists public.admin_routine_ceo (
  cle text not null check (cle ~ '^[a-z0-9-]{1,40}$'),
  jour date not null,
  coche_le timestamptz not null default now(),
  primary key (cle, jour)
);
alter table public.admin_routine_ceo enable row level security;

comment on table public.admin_routine_ceo is 'Routine du CEO cochée dans les bureaux 3D (une ligne par case et par jour de Paris). Réservée à service_role.';
