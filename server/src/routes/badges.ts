import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db.js';

export const badgesRouter = Router();

badgesRouter.get('/definitions', async (_q, res) =>
  res.json(
    (
      await db.query('select * from badge_definitions order by name')
    ).rows.map((r) => ({
      id: String(r.id),
      name: r.name,
      description: r.description,
      metric: r.metric,
    }))
  )
);

badgesRouter.get('/awards', async (req, res) => {
  const values: unknown[] = [];
  const where: string[] = [];
  for (const [query, column] of [
    ['driverId', 'driver_id'],
    ['raceId', 'race_id'],
    ['associationId', 'association_id'],
  ] as const) {
    const value = req.query[query];
    if (typeof value === 'string') {
      values.push(value);
      where.push(`${column}=$${values.length}`);
    }
  }
  const sql = `select * from badge_awards${
    where.length ? ' where ' + where.join(' and ') : ''
  } order by awarded_at desc`;
  res.json(
    (await db.query(sql, values)).rows.map((r) => ({
      id: String(r.id),
      badgeId: String(r.badge_id),
      driverId: String(r.driver_id),
      raceId: r.race_id ? String(r.race_id) : undefined,
      associationId: r.association_id ? String(r.association_id) : undefined,
      awardedAt: String(r.awarded_at),
    }))
  );
});

const leadersQuery = z.object({
  scope: z.enum(['global', 'association', 'championship', 'series']),
  associationId: z.string().uuid().optional(),
  championshipId: z.string().uuid().optional(),
  seriesId: z.string().uuid().optional(),
  topN: z.coerce.number().int().min(1).max(20).optional(),
});

badgesRouter.get('/leaders', async (req, res) => {
  const v = leadersQuery.parse(req.query);
  const topN = v.topN ?? 5;
  const values: unknown[] = [];
  let fromSql = 'from badge_awards ba';
  const where: string[] = [];

  if (v.scope === 'association') {
    if (!v.associationId) {
      return res.status(400).json({ error: 'associationId required' });
    }
    values.push(v.associationId);
    where.push(`ba.association_id=$${values.length}`);
  } else if (v.scope === 'championship') {
    if (!v.championshipId) {
      return res.status(400).json({ error: 'championshipId required' });
    }
    fromSql += ' join races r on r.id = ba.race_id';
    values.push(v.championshipId);
    where.push(`r.championship_id=$${values.length}`);
  } else if (v.scope === 'series') {
    if (!v.seriesId) {
      return res.status(400).json({ error: 'seriesId required' });
    }
    fromSql +=
      ' join races r on r.id = ba.race_id join championships c on c.id = r.championship_id';
    values.push(v.seriesId);
    where.push(`c.series_id=$${values.length}`);
  }

  const whereSql = where.length ? ` where ${where.join(' and ')}` : '';
  const sql = `
    with counts as (
      select ba.badge_id, ba.driver_id, count(*)::int as cnt
      ${fromSql}
      ${whereSql}
      group by ba.badge_id, ba.driver_id
    ),
    ranked as (
      select badge_id, driver_id, cnt,
        row_number() over (partition by badge_id order by cnt desc, driver_id) as rn
      from counts
    )
    select badge_id, driver_id, cnt
    from ranked
    where rn <= $${values.length + 1}
    order by badge_id, rn
  `;
  values.push(topN);
  const rows = (await db.query(sql, values)).rows as Array<{
    badge_id: string;
    driver_id: string;
    cnt: number;
  }>;

  const byBadge = new Map<
    string,
    { driverId: string; count: number }[]
  >();
  for (const row of rows) {
    const list = byBadge.get(row.badge_id) ?? [];
    list.push({ driverId: String(row.driver_id), count: Number(row.cnt) });
    byBadge.set(row.badge_id, list);
  }
  res.json(
    [...byBadge.entries()].map(([badgeId, leaders]) => ({ badgeId, leaders }))
  );
});
