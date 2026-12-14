import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db.js';
import { requireWrite } from '../middleware/auth.js';
import { mapGarageUpgrade as map } from '../mappers.js';

export const garageUpgradesRouter = Router();

const modifierSchema = z.object({
  type: z.string().trim().min(1),
  required: z.boolean(),
  timing: z.enum([
    'reveal_and_move',
    'reaction',
    'discard_refill',
    'passive',
  ]),
  value: z.number().nullable().optional(),
});

const body = z.object({
  name: z.string().trim().min(1),
  set: z.enum([
    'basegame',
    'heavy_rain',
    'tunnel_vision',
    'rocky_roads',
    'homebrew',
  ]),
  tier: z.enum(['regular', 'advanced']).default('regular'),
  speedSummary: z.string().trim().nullable().optional(),
  speedOptions: z.array(z.number()).default([]),
  tags: z.array(z.string()).default([]),
  summary: z.string().default(''),
  ruleText: z.string().default(''),
  modifiers: z.array(modifierSchema).default([]),
});

const columns = `name, "set", tier, speed_summary, speed_options, tags, summary, rule_text, modifiers`;

garageUpgradesRouter.get('/', async (_q, res) => {
  const rows = (
    await db.query(`select * from garage_upgrades order by "set", name`)
  ).rows;
  res.json(rows.map(map));
});

garageUpgradesRouter.get('/:id', async (req, res) => {
  const r = (
    await db.query('select * from garage_upgrades where id=$1', [req.params.id])
  ).rows[0];
  return r
    ? res.json(map(r))
    : res.status(404).json({ error: 'Upgrade not found.' });
});

garageUpgradesRouter.post('/', requireWrite, async (req, res) => {
  const v = body.parse(req.body);
  const row = (
    await db.query(
      `insert into garage_upgrades(${columns})
       values($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9::jsonb) returning *`,
      [
        v.name,
        v.set,
        v.tier,
        v.speedSummary ?? null,
        JSON.stringify(v.speedOptions),
        v.tags,
        v.summary,
        v.ruleText,
        JSON.stringify(v.modifiers),
      ],
    )
  ).rows[0];
  res.status(201).json(map(row));
});

garageUpgradesRouter.put('/:id', requireWrite, async (req, res) => {
  const v = body.parse(req.body);
  const r = (
    await db.query(
      `update garage_upgrades set
         name=$1, "set"=$2, tier=$3, speed_summary=$4,
         speed_options=$5::jsonb, tags=$6, summary=$7, rule_text=$8,
         modifiers=$9::jsonb
       where id=$10 returning *`,
      [
        v.name,
        v.set,
        v.tier,
        v.speedSummary ?? null,
        JSON.stringify(v.speedOptions),
        v.tags,
        v.summary,
        v.ruleText,
        JSON.stringify(v.modifiers),
        req.params.id,
      ],
    )
  ).rows[0];
  return r
    ? res.json(map(r))
    : res.status(404).json({ error: 'Upgrade not found.' });
});

garageUpgradesRouter.delete('/:id', requireWrite, async (req, res) => {
  await db.query('delete from garage_upgrades where id=$1', [req.params.id]);
  res.status(204).end();
});
