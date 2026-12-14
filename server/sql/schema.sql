create extension if not exists pgcrypto;

create table if not exists profiles (
  id uuid primary key default gen_random_uuid(),
  username text unique not null,
  password_text text not null,
  role text not null default 'host' check (role in ('host', 'admin')),
  created_at timestamptz not null default now()
);

create table if not exists cars (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  color_key text not null,
  color_hex text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists drivers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  nickname text,
  is_legend boolean not null default false,
  fixed_car_id uuid references cars(id) on delete set null,
  favorite_car_id uuid references cars(id) on delete set null,
  favorite_number int check (favorite_number is null or favorite_number >= 1),
  favorite_abbreviation text,
  user_id uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table drivers add column if not exists favorite_number int;
alter table drivers add column if not exists favorite_abbreviation text;

create table if not exists associations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists association_members (
  association_id uuid not null references associations(id) on delete cascade,
  driver_id uuid not null references drivers(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (association_id, driver_id)
);

create or replace function reject_legend_association_member()
returns trigger
language plpgsql
as $$
begin
  if exists (select 1 from drivers d where d.id = new.driver_id and d.is_legend) then
    raise exception 'Legend drivers cannot be association members';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_reject_legend_association_member on association_members;
create trigger trg_reject_legend_association_member
  before insert or update on association_members
  for each row execute procedure reject_legend_association_member();

create table if not exists scoring_systems (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  points integer[] not null,
  bonus_fastest_lap int not null default 0,
  bonus_pole int not null default 0,
  bonus_driver_of_day int not null default 0,
  is_builtin boolean not null default false,
  created_at timestamptz not null default now()
);

insert into scoring_systems (
  name, points, bonus_fastest_lap, bonus_pole, bonus_driver_of_day, is_builtin
)
select 'Heat Official', array[9,6,4,3,2,1], 0, 0, 0, true
where not exists (select 1 from scoring_systems where name = 'Heat Official');

create table if not exists garage_upgrades (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  "set" text not null default 'basegame' check ("set" in ('basegame','heavy_rain','tunnel_vision','rocky_roads','homebrew')),
  tier text not null default 'regular' check (tier in ('regular', 'advanced')),
  speed_summary text,
  speed_options jsonb not null default '[]'::jsonb,
  tags text[] not null default '{}'::text[],
  summary text not null default '',
  rule_text text not null default '',
  modifiers jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- Migrate legacy garage_upgrades shapes toward rich catalog columns.
do $$
begin
  if exists (select 1 from information_schema.columns where table_name = 'garage_upgrades' and column_name = 'effect') then
    alter table garage_upgrades add column if not exists description text not null default '';
    update garage_upgrades set description = effect;
    alter table garage_upgrades drop column effect;
  end if;
  alter table garage_upgrades add column if not exists "set" text not null default 'basegame';
  alter table garage_upgrades drop constraint if exists garage_upgrades_set_check;
  alter table garage_upgrades add constraint garage_upgrades_set_check
    check ("set" in ('basegame','heavy_rain','tunnel_vision','rocky_roads','homebrew'));
  alter table garage_upgrades drop column if exists category;
  alter table garage_upgrades drop column if exists heat_cost;

  alter table garage_upgrades add column if not exists tier text not null default 'regular';
  alter table garage_upgrades drop constraint if exists garage_upgrades_tier_check;
  alter table garage_upgrades add constraint garage_upgrades_tier_check
    check (tier in ('regular', 'advanced'));
  alter table garage_upgrades add column if not exists speed_summary text;
  alter table garage_upgrades add column if not exists speed_options jsonb not null default '[]'::jsonb;
  alter table garage_upgrades add column if not exists tags text[] not null default '{}'::text[];
  alter table garage_upgrades add column if not exists summary text not null default '';
  alter table garage_upgrades add column if not exists rule_text text not null default '';
  alter table garage_upgrades add column if not exists modifiers jsonb not null default '[]'::jsonb;

  if exists (select 1 from information_schema.columns where table_name = 'garage_upgrades' and column_name = 'description') then
    update garage_upgrades
    set
      rule_text = coalesce(nullif(rule_text, ''), description, ''),
      summary = coalesce(nullif(summary, ''), description, '');
    alter table garage_upgrades drop column description;
  end if;
end $$;

create table if not exists tracks (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  country text not null,
  length_spaces int,
  laps int,
  corners jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists championships (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  season text not null,
  series_id uuid not null default gen_random_uuid(),
  edition_number int not null default 1,
  point_system integer[] not null,
  scoring_system_id uuid not null references scoring_systems(id) on delete restrict,
  use_garage boolean default false,
  use_events boolean default false,
  use_press boolean default false,
  use_sponsorship boolean default false,
  is_active boolean default true,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  unique (series_id, edition_number)
);

create table if not exists championship_cars (
  championship_id uuid not null references championships(id) on delete cascade,
  car_id uuid not null references cars(id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (championship_id, car_id)
);

create table if not exists championship_entries (
  id uuid primary key default gen_random_uuid(),
  championship_id uuid not null references championships(id) on delete cascade,
  driver_id uuid not null references drivers(id) on delete cascade,
  car_id uuid not null references cars(id) on delete restrict,
  number int not null check (number between 0 and 99),
  abbreviation varchar(3) not null,
  created_at timestamptz not null default now(),
  unique (championship_id, driver_id),
  unique (championship_id, car_id),
  unique (championship_id, number),
  unique (championship_id, abbreviation)
);

create table if not exists championship_entry_upgrades (
  entry_id uuid not null references championship_entries(id) on delete cascade,
  garage_upgrade_id uuid not null references garage_upgrades(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (entry_id, garage_upgrade_id)
);

create table if not exists races (
  id uuid primary key default gen_random_uuid(),
  championship_id uuid references championships(id) on delete cascade,
  track_id uuid references tracks(id) on delete restrict,
  round_number int,
  name text,
  abbreviation varchar(8),
  scoring_system_id uuid references scoring_systems(id) on delete set null,
  race_type text not null default 'championship' check (race_type in ('championship','standalone')),
  status text not null default 'completed'
    check (status in ('planned','pre_race','in_race','post_race','completed','cancelled')),
  reverse_direction boolean not null default false,
  stage text not null default 'pre_race' check (stage in ('pre_race','in_race','post_race')),
  telemetry jsonb not null default '[]'::jsonb,
  entries jsonb not null default '[]'::jsonb,
  weather_condition text,
  track_condition text,
  raced_at date,
  cancel_reason text,
  created_at timestamptz not null default now()
);

create table if not exists race_results (
  id uuid primary key default gen_random_uuid(),
  race_id uuid not null references races(id) on delete cascade,
  driver_id uuid not null references drivers(id) on delete cascade,
  car_id uuid not null references cars(id) on delete cascade,
  grid_position int not null,
  position int not null,
  points_awarded int not null default 0,
  gap_turns int not null default 0,
  driver_of_the_day boolean not null default false,
  loadout jsonb not null default '[]'::jsonb,
  number int check (number is null or (number between 0 and 99)),
  abbreviation varchar(3),
  created_at timestamptz not null default now(),
  unique (race_id, driver_id),
  unique (race_id, car_id),
  unique (race_id, grid_position),
  unique (race_id, position)
);

create table if not exists badge_definitions (
  id text primary key,
  name text not null,
  description text not null,
  metric text not null
);

create table if not exists badge_awards (
  id uuid primary key default gen_random_uuid(),
  badge_id text not null references badge_definitions(id) on delete cascade,
  driver_id uuid not null references drivers(id) on delete cascade,
  race_id uuid references races(id) on delete cascade,
  awarded_at timestamptz not null default now()
);

insert into badge_definitions (id, name, description, metric) values
  ('lead_foot', 'Pé de Chumbo', 'Maior velocidade de turno registrada na corrida', 'fastest_turn'),
  ('vacuum_architect', 'Mago da Aerodinâmica', 'Mais ultrapassagens via vácuo na corrida', 'slipstream_overtakes'),
  ('vacuum_magnet', 'Abre-Alas', 'Mais ultrapassagens pelo vácuo sofridas na corrida', 'slipstream_suffered'),
  ('first_license', 'Primeira Habilitação', 'Mais curvas feitas dentro do limite de velocidade', 'corner_within_limit'),
  ('limit_stretcher', 'No Limite', 'Maior diferença acima do limite de curva sem rodar', 'corner_overspeed_max_clean'),
  ('limit_runner', 'Sangue Frio, Motor Quente', 'Mais curvas acima do limite de velocidade sem rodar', 'corner_overspeed_count_clean'),
  ('russian_roulette', 'Rei do Giro', 'Mais curvas em que o piloto rodou', 'corner_spins'),
  ('spin_catastrophe', 'Catástrofe', 'Maior diferença acima do limite em uma rodagem', 'corner_spin_delta_max'),
  ('spin_whisker', 'Por um Fio', 'Menor diferença acima do limite em uma rodagem', 'corner_spin_delta_min'),
  ('pole_converter', 'Pole Convertida', 'Largou na pole e venceu a corrida', 'pole_conversions'),
  ('comeback_king', 'Rei da Virada', 'Maior ganho de posições entre o grid e a chegada', 'positions_gained'),
  ('clean_sweep', 'Hat-trick', 'Pole, vitória e piloto do dia na mesma corrida', 'clean_sweep'),
  ('showman', 'Showman', 'Maior número de vezes como Piloto do Dia no contexto (liga, associação, campeonato ou série)', 'driver_of_the_day_career')
on conflict (id) do nothing;

create index if not exists badge_awards_badge_driver_idx on badge_awards (badge_id, driver_id);
create index if not exists badge_awards_race_id_idx on badge_awards (race_id);

insert into profiles (username, password_text, role)
values ('host', 'host', 'host') on conflict (username) do nothing;
