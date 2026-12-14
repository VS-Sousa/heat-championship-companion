-- Showman: career DOTD leaderboard badge (derived, not race-awarded).
insert into public.badge_definitions (id, name, description, metric) values
  (
    'showman',
    'Showman',
    'Maior número de vezes como Piloto do Dia no contexto (liga, associação, campeonato ou série)',
    'driver_of_the_day_career'
  )
on conflict (id) do update set
  name = excluded.name,
  description = excluded.description,
  metric = excluded.metric;

-- Optional favorite race number / abbreviation on drivers.
alter table public.drivers
  add column if not exists favorite_number int,
  add column if not exists favorite_abbreviation text;

alter table public.drivers
  drop constraint if exists drivers_favorite_number_positive;

alter table public.drivers
  add constraint drivers_favorite_number_positive
  check (favorite_number is null or favorite_number >= 1);
