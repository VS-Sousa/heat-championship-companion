import { Router } from 'express';
import { z } from 'zod';
import { db, transaction } from '../db.js';
import { mapRace, mapRaceResult } from '../mappers.js';
import { requireWrite } from '../middleware/auth.js';
import * as stats from '../analytics/race-stats.js';
import { evaluateRaceBadges } from '../badges.js';

export const racesRouter = Router();

const result = z.object({
  driverId: z.string().uuid(),
  carId: z.string().uuid(),
  gridPosition: z.number().int().positive(),
  position: z.number().int().positive(),
  pointsAwarded: z.number().int(),
});
const results = z
  .array(result)
  .min(1)
  .superRefine((items, ctx) => {
    for (const key of ['driverId', 'carId', 'gridPosition', 'position'] as const) {
      const seen = new Set();
      for (const [i, item] of items.entries()) {
        if (seen.has(item[key])) {
          ctx.addIssue({ code: 'custom', message: `Duplicate ${key}.`, path: [i, key] });
        }
        seen.add(item[key]);
      }
    }
  });
const details = z.object({
  trackId: z.string().uuid(),
  weatherCondition: z.string().optional(),
  trackCondition: z.string().optional(),
  racedAt: z.string().date(),
  results,
});
const entry = z.object({
  driverId: z.string().uuid(),
  carId: z.string().uuid(),
  gridPosition: z.number().int().positive(),
  loadout: z.array(z.string()),
});
const telemetry = z.object({
  id: z.string(),
  driverId: z.string().uuid(),
  type: z.enum([
    'fastest_turn',
    'slipstream_overtake',
    'corner_attempt',
    'corner_speed_ok',
    'corner_spin',
  ]),
  value: z.number().optional(),
  cornerOrder: z.number().int().optional(),
  maxSpeed: z.number().optional(),
  outcome: z.enum(['clean', 'spin']).optional(),
  targetDriverId: z.string().uuid().optional(),
  note: z.string().optional(),
  createdAt: z.string().optional(),
});
const preRace = z.object({
  raceId: z.string().uuid().optional(),
  championshipId: z.string().uuid().optional(),
  trackId: z.string().uuid(),
  reverseDirection: z.boolean(),
  name: z.string(),
  abbreviation: z.string(),
  scoringSystemId: z.string().uuid().optional(),
  weatherCondition: z.string().optional(),
  trackCondition: z.string().optional(),
  racedAt: z.string().optional(),
  useGarage: z.boolean(),
  entries: z.array(entry),
});
const postResult = result.extend({
  gapTurns: z.number(),
  driverOfTheDay: z.boolean(),
  loadout: z.array(z.string()).optional(),
});

async function insertResults(
  client: any,
  raceId: string,
  items: z.infer<typeof results>
) {
  for (const r of items) {
    await client.query(
      `insert into race_results(race_id,driver_id,car_id,grid_position,position,points_awarded) values($1,$2,$3,$4,$5,$6)`,
      [raceId, r.driverId, r.carId, r.gridPosition, r.position, r.pointsAwarded]
    );
  }
}

async function setStage(id: string, stage: 'in_race' | 'post_race') {
  const row = (
    await db.query('update races set status=$1,stage=$1 where id=$2 returning *', [
      stage,
      id,
    ])
  ).rows[0];
  if (!row) throw Object.assign(new Error('Race not found.'), { status: 404 });
  return mapRace(row);
}

racesRouter.get('/recent', async (req, res) => {
  const limit = z.coerce.number().int().min(1).max(100).catch(10).parse(req.query.limit);
  res.json(
    (
      await db.query('select * from races order by created_at desc limit $1', [limit])
    ).rows.map(mapRace)
  );
});

racesRouter.get('/history', async (_req, res) => {
  res.json(
    (
      await db.query(
        `select * from races where status='completed'
         order by raced_at desc nulls last, created_at desc nulls last`
      )
    ).rows.map(mapRace)
  );
});

racesRouter.post('/complete-planned', requireWrite, async (req, res) => {
  const v = details.extend({ raceId: z.string().uuid() }).parse(req.body);
  const race = await transaction(async (client) => {
    const row = (
      await client.query(
        "update races set track_id=$1,weather_condition=$2,track_condition=$3,raced_at=$4,status='completed' where id=$5 and status='planned' returning *",
        [
          v.trackId,
          v.weatherCondition ?? null,
          v.trackCondition ?? null,
          v.racedAt,
          v.raceId,
        ]
      )
    ).rows[0];
    if (!row) throw Object.assign(new Error('Planned race not found.'), { status: 404 });
    await insertResults(client, row.id, v.results);
    return mapRace(row);
  });
  res.json(race);
});

racesRouter.post('/standalone', requireWrite, async (req, res) => {
  const v = details.parse(req.body);
  const race = await transaction(async (client) => {
    const row = (
      await client.query(
        "insert into races(track_id,race_type,status,weather_condition,track_condition,raced_at) values($1,'standalone','completed',$2,$3,$4) returning *",
        [
          v.trackId,
          v.weatherCondition ?? null,
          v.trackCondition ?? null,
          v.racedAt,
        ]
      )
    ).rows[0];
    await insertResults(client, row.id, v.results);
    return mapRace(row);
  });
  res.status(201).json(race);
});

racesRouter.post('/pre-race', requireWrite, async (req, res) => {
  const v = preRace.parse(req.body);
  const values = [
    v.championshipId ?? null,
    v.trackId,
    v.name,
    v.abbreviation,
    v.scoringSystemId ?? null,
    v.reverseDirection,
    v.weatherCondition ?? null,
    v.trackCondition ?? null,
    v.racedAt ?? null,
    JSON.stringify(v.entries),
  ];
  let row;
  if (v.championshipId && !v.raceId) {
    throw Object.assign(new Error('A planned race is required for championship races.'), {
      status: 400,
    });
  }
  if (v.raceId) {
    row = (
      await db.query(
        `update races set championship_id=$1,track_id=$2,name=$3,abbreviation=$4,scoring_system_id=$5,reverse_direction=$6,weather_condition=$7,track_condition=$8,raced_at=$9,entries=$10,status='pre_race',stage='pre_race'
         where id=$11 and status in ('planned','pre_race') and championship_id is not distinct from $1::uuid returning *`,
        [...values, v.raceId]
      )
    ).rows[0];
    if (!row) {
      throw Object.assign(
        new Error(
          v.championshipId
            ? 'Planned race not found.'
            : 'Race not found or no longer editable.'
        ),
        { status: 404 }
      );
    }
  } else {
    row = (
      await db.query(
        `insert into races(championship_id,track_id,name,abbreviation,scoring_system_id,reverse_direction,weather_condition,track_condition,raced_at,entries,status,stage,race_type)
         values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'pre_race','pre_race',$11) returning *`,
        [...values, v.championshipId ? 'championship' : 'standalone']
      )
    ).rows[0];
  }
  res.status(v.raceId ? 200 : 201).json(mapRace(row));
});

racesRouter.post('/post-race', requireWrite, async (req, res) => {
  const v = z
    .object({ raceId: z.string().uuid(), results: z.array(postResult).min(1) })
    .parse(req.body);
  const race = await transaction(async (c) => {
    const existing = (await c.query('select * from races where id=$1', [v.raceId])).rows[0];
    if (!existing) throw Object.assign(new Error('Race not found.'), { status: 404 });
    await c.query('delete from race_results where race_id=$1', [v.raceId]);
    for (const r of v.results) {
      await c.query(
        'insert into race_results(race_id,driver_id,car_id,grid_position,position,points_awarded,gap_turns,driver_of_the_day,loadout) values($1,$2,$3,$4,$5,$6,$7,$8,$9)',
        [
          v.raceId,
          r.driverId,
          r.carId,
          r.gridPosition,
          r.position,
          r.pointsAwarded,
          r.gapTurns,
          r.driverOfTheDay,
          JSON.stringify(r.loadout ?? []),
        ]
      );
    }
    await c.query('delete from badge_awards where race_id=$1', [v.raceId]);
    for (const w of evaluateRaceBadges({
      telemetry: existing.telemetry ?? [],
      results: v.results,
    })) {
      await c.query(
        'insert into badge_awards(badge_id,driver_id,race_id) values($1,$2,$3)',
        [w.badgeId, w.driverId, v.raceId]
      );
    }
    return mapRace(
      (
        await c.query(
          "update races set status='completed',stage='post_race' where id=$1 returning *",
          [v.raceId]
        )
      ).rows[0]
    );
  });
  res.json(race);
});

racesRouter.post('/:id/start-live', requireWrite, async (req, res) =>
  res.json(await setStage(String(req.params.id), 'in_race'))
);
racesRouter.put('/:id/telemetry', requireWrite, async (req, res) => {
  const events = z.object({ telemetry: z.array(telemetry) }).parse(req.body).telemetry;
  const row = (
    await db.query('update races set telemetry=$1 where id=$2 returning *', [
      JSON.stringify(events),
      req.params.id,
    ])
  ).rows[0];
  return row
    ? res.json(mapRace(row))
    : res.status(404).json({ error: 'Race not found.' });
});
racesRouter.post('/:id/open-podium', requireWrite, async (req, res) =>
  res.json(await setStage(String(req.params.id), 'post_race'))
);

racesRouter.get('/stats/drivers', async (_q, res) => res.json(await stats.driverStats()));
racesRouter.get('/stats/cars', async (_q, res) => res.json(await stats.carStats()));
racesRouter.get('/history/driver/:id', async (req, res) =>
  res.json(await stats.driverHistory(req.params.id))
);
racesRouter.get('/history/car/:id', async (req, res) =>
  res.json(await stats.carHistory(req.params.id))
);
racesRouter.get('/breakdown/driver/:id/by-car', async (req, res) =>
  res.json(await stats.driverByCar(req.params.id))
);
racesRouter.get('/breakdown/driver/:id/by-track', async (req, res) =>
  res.json(await stats.driverByTrack(req.params.id))
);
racesRouter.get('/breakdown/car/:id/by-driver', async (req, res) =>
  res.json(await stats.carByDriver(req.params.id))
);
racesRouter.get('/breakdown/car/:id/by-track', async (req, res) =>
  res.json(await stats.carByTrack(req.params.id))
);
racesRouter.get('/tracks/:trackId/driver-history', async (req, res) =>
  res.json(await stats.trackDrivers(req.params.trackId))
);
racesRouter.get('/tracks/:trackId/car-history', async (req, res) =>
  res.json(await stats.trackCars(req.params.trackId))
);
racesRouter.get('/tracks/:trackId/corner-spins', async (req, res) =>
  res.json(await stats.trackCornerSpins(req.params.trackId))
);
racesRouter.get('/by-association/:associationId', async (req, res) =>
  res.json(await stats.racesByAssociation(String(req.params.associationId)))
);
racesRouter.get('/by-association/:associationId/car-usage', async (req, res) =>
  res.json(await stats.associationCarUsage(String(req.params.associationId)))
);

racesRouter.post('/update-setup', requireWrite, async (req, res) => {
  const v = preRace.extend({ raceId: z.string().uuid() }).parse(req.body);
  const existing = (await db.query('select * from races where id=$1', [v.raceId])).rows[0];
  if (!existing) throw Object.assign(new Error('Race not found.'), { status: 404 });
  const isCompleted = existing.status === 'completed';
  const toPreRace = existing.status === 'planned' || existing.status === 'pre_race';
  const values = [
    v.championshipId ?? null,
    v.trackId,
    v.name,
    v.abbreviation,
    v.scoringSystemId ?? null,
    v.reverseDirection,
    v.weatherCondition ?? null,
    v.trackCondition ?? null,
    v.racedAt ?? null,
    JSON.stringify(v.entries),
  ];
  const status = isCompleted ? 'completed' : toPreRace ? 'pre_race' : existing.status;
  const stage = isCompleted ? 'post_race' : toPreRace ? 'pre_race' : existing.stage;
  const row = (
    await db.query(
      `update races set championship_id=$1,track_id=$2,name=$3,abbreviation=$4,scoring_system_id=$5,reverse_direction=$6,weather_condition=$7,track_condition=$8,raced_at=$9,entries=$10,status=$11,stage=$12 where id=$13 returning *`,
      [...values, status, stage, v.raceId]
    )
  ).rows[0];
  res.json(mapRace(row));
});

racesRouter.get('/head-to-head/:driverId', async (req, res) =>
  res.json(await stats.headToHead(req.params.driverId))
);
racesRouter.get('/best-finish/:driverId', async (req, res) =>
  res.json(await stats.bestFinish(req.params.driverId))
);

racesRouter.post('/:id/cancel', requireWrite, async (req, res) => {
  const reason = z
    .object({ reason: z.string().optional() })
    .parse(req.body ?? {}).reason;
  const existing = (
    await db.query('select * from races where id=$1', [req.params.id])
  ).rows[0];
  if (!existing) return res.status(404).json({ error: 'Race not found.' });
  if (existing.status === 'completed') {
    return res
      .status(400)
      .json({ error: 'Completed races cannot be cancelled; delete them instead.' });
  }
  if (existing.status === 'cancelled') {
    return res.status(400).json({ error: 'Race is already cancelled.' });
  }
  await db.query('delete from race_results where race_id=$1', [req.params.id]);
  await db.query('delete from badge_awards where race_id=$1', [req.params.id]);
  const row = (
    await db.query(
      "update races set status='cancelled', cancel_reason=$1 where id=$2 returning *",
      [reason?.trim() ? reason.trim() : null, req.params.id]
    )
  ).rows[0];
  return res.json(mapRace(row));
});

racesRouter.delete('/:id', requireWrite, async (req, res) => {
  const row = (
    await db.query('delete from races where id=$1 returning id', [req.params.id])
  ).rows[0];
  if (!row) return res.status(404).json({ error: 'Race not found.' });
  return res.status(204).send();
});

racesRouter.get('/:id/results', async (req, res) =>
  res.json(
    (
      await db.query('select * from race_results where race_id=$1 order by position', [
        req.params.id,
      ])
    ).rows.map(mapRaceResult)
  )
);
racesRouter.get('/:id', async (req, res) => {
  const row = (await db.query('select * from races where id=$1', [req.params.id])).rows[0];
  return row
    ? res.json(mapRace(row))
    : res.status(404).json({ error: 'Race not found.' });
});
