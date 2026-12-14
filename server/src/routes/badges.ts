import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db.js';
import { associationQualifiedRaceIds } from '../analytics/race-stats.js';

export const badgesRouter = Router();

const SHOWMAN_BADGE_ID = 'showman';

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
  const where: string[] = [`badge_id <> '${SHOWMAN_BADGE_ID}'`];
  for (const [query, column] of [
    ['driverId', 'driver_id'],
    ['raceId', 'race_id'],
  ] as const) {
    const value = req.query[query];
    if (typeof value === 'string') {
      values.push(value);
      where.push(`${column}=$${values.length}`);
    }
  }
  const sql = `select * from badge_awards where ${where.join(' and ')} order by awarded_at desc`;
  let awards = (
    await db.query(sql, values)
  ).rows.map((r) => ({
    id: String(r.id),
    badgeId: String(r.badge_id),
    driverId: String(r.driver_id),
    raceId: r.race_id ? String(r.race_id) : undefined,
    awardedAt: String(r.awarded_at),
  }));
  const associationId = req.query.associationId;
  if (typeof associationId === 'string') {
    const raceIds = new Set(await associationQualifiedRaceIds(associationId));
    awards = awards.filter((a) => a.raceId && raceIds.has(a.raceId));
  }
  res.json(awards);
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

  let raceIds: string[] | null = null;
  let eligibleDriverIds: string[] | null = null;

  if (v.scope === 'association') {
    if (!v.associationId) {
      return res.status(400).json({ error: 'associationId required' });
    }
    raceIds = await associationQualifiedRaceIds(v.associationId);
    eligibleDriverIds = (
      await db.query(
        'select driver_id from association_members where association_id=$1',
        [v.associationId]
      )
    ).rows.map((r) => String(r.driver_id));
  } else if (v.scope === 'championship') {
    if (!v.championshipId) {
      return res.status(400).json({ error: 'championshipId required' });
    }
    raceIds = (
      await db.query('select id from races where championship_id=$1', [
        v.championshipId,
      ])
    ).rows.map((r) => String(r.id));
    eligibleDriverIds = (
      await db.query(
        'select distinct driver_id from championship_entries where championship_id=$1',
        [v.championshipId]
      )
    ).rows.map((r) => String(r.driver_id));
  } else if (v.scope === 'series') {
    if (!v.seriesId) {
      return res.status(400).json({ error: 'seriesId required' });
    }
    const championshipIds = (
      await db.query('select id from championships where series_id=$1', [
        v.seriesId,
      ])
    ).rows.map((r) => String(r.id));
    if (!championshipIds.length) return res.json([]);
    raceIds = (
      await db.query(
        'select id from races where championship_id = any($1::uuid[])',
        [championshipIds]
      )
    ).rows.map((r) => String(r.id));
    eligibleDriverIds = (
      await db.query(
        'select distinct driver_id from championship_entries where championship_id = any($1::uuid[])',
        [championshipIds]
      )
    ).rows.map((r) => String(r.driver_id));
  }

  const awardValues: unknown[] = [];
  let awardFrom = 'from badge_awards ba';
  const awardWhere = [`ba.badge_id <> '${SHOWMAN_BADGE_ID}'`];

  if (raceIds) {
    if (!raceIds.length) {
      // still may return showman empty
    } else {
      awardValues.push(raceIds);
      awardWhere.push(`ba.race_id = any($${awardValues.length}::uuid[])`);
    }
  }

  const awardWhereSql = ` where ${awardWhere.join(' and ')}`;
  const awardSql = `
    with counts as (
      select ba.badge_id, ba.driver_id, count(*)::int as cnt
      ${awardFrom}
      ${raceIds && !raceIds.length ? ' where false' : awardWhereSql}
      group by ba.badge_id, ba.driver_id
    ),
    ranked as (
      select badge_id, driver_id, cnt,
        row_number() over (partition by badge_id order by cnt desc, driver_id) as rn
      from counts
    )
    select badge_id, driver_id, cnt
    from ranked
    where rn <= $${awardValues.length + 1}
    order by badge_id, rn
  `;
  awardValues.push(topN);
  const awardRows = raceIds && !raceIds.length
    ? []
    : ((await db.query(awardSql, awardValues)).rows as Array<{
        badge_id: string;
        driver_id: string;
        cnt: number;
      }>);

  const byBadge = new Map<string, { driverId: string; count: number }[]>();
  for (const row of awardRows) {
    const list = byBadge.get(row.badge_id) ?? [];
    list.push({ driverId: String(row.driver_id), count: Number(row.cnt) });
    byBadge.set(row.badge_id, list);
  }

  const showmanLeaders = await loadShowmanLeaders(raceIds, eligibleDriverIds, topN);
  if (showmanLeaders.length) {
    byBadge.set(SHOWMAN_BADGE_ID, showmanLeaders);
  }

  res.json(
    [...byBadge.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([badgeId, leaders]) => ({ badgeId, leaders }))
  );
});

async function loadShowmanLeaders(
  raceIds: string[] | null,
  eligibleDriverIds: string[] | null,
  topN: number
): Promise<{ driverId: string; count: number }[]> {
  if (raceIds && raceIds.length === 0) return [];

  const values: unknown[] = [];
  const where = ['rr.driver_of_the_day = true'];
  if (raceIds) {
    values.push(raceIds);
    where.push(`rr.race_id = any($${values.length}::uuid[])`);
  }
  if (eligibleDriverIds) {
    if (!eligibleDriverIds.length) return [];
    values.push(eligibleDriverIds);
    where.push(`rr.driver_id = any($${values.length}::uuid[])`);
  }

  const sql = `
    with counts as (
      select rr.driver_id, count(*)::int as cnt
      from race_results rr
      where ${where.join(' and ')}
      group by rr.driver_id
    )
    select driver_id, cnt
    from counts
    order by cnt desc, driver_id
    limit $${values.length + 1}
  `;
  values.push(topN);
  const rows = (await db.query(sql, values)).rows as Array<{
    driver_id: string;
    cnt: number;
  }>;
  return rows.map((r) => ({
    driverId: String(r.driver_id),
    count: Number(r.cnt),
  }));
}
