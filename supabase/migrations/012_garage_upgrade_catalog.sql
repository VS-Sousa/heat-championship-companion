-- Rich garage upgrade catalog fields for consultation / filters.
-- Empty leagues: no legacy rows to care about; still migrate description if present.

alter table public.garage_upgrades
  add column if not exists tier text not null default 'regular',
  add column if not exists speed_summary text,
  add column if not exists speed_options jsonb not null default '[]'::jsonb,
  add column if not exists tags text[] not null default '{}'::text[],
  add column if not exists summary text not null default '',
  add column if not exists rule_text text not null default '',
  add column if not exists modifiers jsonb not null default '[]'::jsonb;

alter table public.garage_upgrades
  drop constraint if exists garage_upgrades_tier_check;

alter table public.garage_upgrades
  add constraint garage_upgrades_tier_check
  check (tier in ('regular', 'advanced'));

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'garage_upgrades'
      and column_name = 'description'
  ) then
    update public.garage_upgrades
    set
      rule_text = coalesce(nullif(rule_text, ''), description, ''),
      summary = coalesce(nullif(summary, ''), description, '');
    alter table public.garage_upgrades drop column description;
  end if;
end $$;
