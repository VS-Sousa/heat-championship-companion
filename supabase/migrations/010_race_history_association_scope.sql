-- Race history / association scope: races & championships are not tied to associations.
-- Association stats derive from races where all current members were present.

alter table public.races drop column if exists association_id;
alter table public.races add column if not exists cancel_reason text;

-- Deleting a race must remove its badge awards (was ON DELETE SET NULL).
alter table public.badge_awards drop constraint if exists badge_awards_race_id_fkey;
alter table public.badge_awards
  add constraint badge_awards_race_id_fkey
  foreign key (race_id) references public.races(id) on delete cascade;

alter table public.badge_awards drop column if exists association_id;
drop index if exists badge_awards_association_id_idx;
