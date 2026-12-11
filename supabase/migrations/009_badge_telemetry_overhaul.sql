-- Reformulate race badges: rename/repoint lead_foot, drop swiss_watch usage,
-- add corner/vacuum badges, indexes for leaders aggregation.

-- Move legacy swiss_watch awards onto lead_foot before removing the definition.
update badge_awards set badge_id = 'lead_foot' where badge_id = 'swiss_watch';

insert into badge_definitions (id, name, description, metric) values
  ('vacuum_magnet', 'Abre-Alas', 'Mais ultrapassagens pelo vácuo sofridas na corrida', 'slipstream_suffered'),
  ('first_license', 'Primeira Habilitação', 'Mais curvas feitas dentro do limite de velocidade', 'corner_within_limit'),
  ('limit_stretcher', 'No Limite', 'Maior diferença acima do limite de curva sem rodar', 'corner_overspeed_max_clean'),
  ('limit_runner', 'Sangue Frio, Motor Quente', 'Mais curvas acima do limite de velocidade sem rodar', 'corner_overspeed_count_clean'),
  ('spin_catastrophe', 'Catástrofe', 'Maior diferença acima do limite em uma rodagem', 'corner_spin_delta_max'),
  ('spin_whisker', 'Por um Fio', 'Menor diferença acima do limite em uma rodagem', 'corner_spin_delta_min')
on conflict (id) do update set
  name = excluded.name,
  description = excluded.description,
  metric = excluded.metric;

update badge_definitions set
  name = 'Pé de Chumbo',
  description = 'Maior velocidade de turno registrada na corrida',
  metric = 'fastest_turn'
where id = 'lead_foot';

update badge_definitions set
  name = 'Mago da Aerodinâmica',
  description = 'Mais ultrapassagens via vácuo na corrida',
  metric = 'slipstream_overtakes'
where id = 'vacuum_architect';

update badge_definitions set
  name = 'Rei do Giro',
  description = 'Mais curvas em que o piloto rodou',
  metric = 'corner_spins'
where id = 'russian_roulette';

delete from badge_definitions where id = 'swiss_watch';

create index if not exists badge_awards_association_id_idx on badge_awards (association_id);
create index if not exists badge_awards_badge_driver_idx on badge_awards (badge_id, driver_id);
create index if not exists badge_awards_race_id_idx on badge_awards (race_id);
