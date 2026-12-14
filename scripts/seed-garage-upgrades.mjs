#!/usr/bin/env node
/**
 * Optional manual seed for garage_upgrades.
 *
 * Usage:
 *   DATABASE_URL=postgres://... node scripts/seed-garage-upgrades.mjs
 *   node scripts/seed-garage-upgrades.mjs --force
 *
 * Default: insert-if-missing by id. --force upserts all seed fields.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
// Use pg from server/ (install with npm run server:install if needed).
const require = createRequire(join(__dirname, '../server/package.json'));
const pg = require('pg');

const seedPath = join(
  __dirname,
  '..',
  'src',
  'app',
  'core',
  'data',
  'garage-upgrades.seed.json',
);

const force = process.argv.includes('--force');
const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  console.error('DATABASE_URL is required.');
  process.exit(1);
}

const cards = JSON.parse(readFileSync(seedPath, 'utf8'));
if (!Array.isArray(cards) || cards.length === 0) {
  console.error('Seed file is empty or invalid:', seedPath);
  process.exit(1);
}

const client = new pg.Client({ connectionString: databaseUrl });
await client.connect();

let inserted = 0;
let updated = 0;
let skipped = 0;

try {
  for (const card of cards) {
    const params = [
      card.id,
      card.name,
      card.set,
      card.tier ?? 'regular',
      card.speedSummary ?? null,
      JSON.stringify(card.speedOptions ?? []),
      card.tags ?? [],
      card.summary ?? '',
      card.ruleText ?? '',
      JSON.stringify(card.modifiers ?? []),
    ];

    if (force) {
      const result = await client.query(
        `insert into garage_upgrades (
           id, name, "set", tier, speed_summary, speed_options, tags, summary, rule_text, modifiers
         ) values ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10::jsonb)
         on conflict (id) do update set
           name = excluded.name,
           "set" = excluded."set",
           tier = excluded.tier,
           speed_summary = excluded.speed_summary,
           speed_options = excluded.speed_options,
           tags = excluded.tags,
           summary = excluded.summary,
           rule_text = excluded.rule_text,
           modifiers = excluded.modifiers
         returning (xmax = 0) as inserted`,
        params,
      );
      if (result.rows[0]?.inserted) inserted += 1;
      else updated += 1;
    } else {
      const result = await client.query(
        `insert into garage_upgrades (
           id, name, "set", tier, speed_summary, speed_options, tags, summary, rule_text, modifiers
         ) values ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10::jsonb)
         on conflict (id) do nothing
         returning id`,
        params,
      );
      if (result.rowCount) inserted += 1;
      else skipped += 1;
    }
  }

  console.log(
    force
      ? `Seed done (force): ${inserted} inserted, ${updated} updated.`
      : `Seed done: ${inserted} inserted, ${skipped} skipped (already present).`,
  );
} finally {
  await client.end();
}
