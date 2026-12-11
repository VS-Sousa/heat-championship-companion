import {
  BadgeAward,
  TelemetryEvent,
} from '../../models/domain.models';

/** Badge ids awarded from race_results (grid/finish/driver of the day). */
export const RESULT_BADGE_IDS = {
  poleConverter: 'pole_converter',
  comebackKing: 'comeback_king',
  cleanSweep: 'clean_sweep',
} as const;

/** Telemetry / corner badge ids. */
export const TELEMETRY_BADGE_IDS = {
  leadFoot: 'lead_foot',
  vacuumArchitect: 'vacuum_architect',
  vacuumMagnet: 'vacuum_magnet',
  firstLicense: 'first_license',
  limitStretcher: 'limit_stretcher',
  limitRunner: 'limit_runner',
  russianRoulette: 'russian_roulette',
  spinCatastrophe: 'spin_catastrophe',
  spinWhisker: 'spin_whisker',
} as const;

/** Minimal result shape needed to evaluate result-based badges. */
export interface BadgeResultInput {
  driverId: string;
  gridPosition: number;
  position: number;
  driverOfTheDay?: boolean;
}

type Winner = { badgeId: string; driverId: string };

function winnersByExtreme(
  scores: Map<string, number>,
  badgeId: string,
  mode: 'max' | 'min'
): Winner[] {
  if (!scores.size) return [];
  const values = [...scores.values()];
  const target =
    mode === 'max' ? Math.max(...values) : Math.min(...values);
  const winners: Winner[] = [];
  for (const [driverId, score] of scores) {
    if (score === target) winners.push({ badgeId, driverId });
  }
  return winners;
}

function winnersByMaxCount(counts: Map<string, number>, badgeId: string): Winner[] {
  if (!counts.size) return [];
  const top = Math.max(...counts.values());
  if (top <= 0) return [];
  return winnersByExtreme(counts, badgeId, 'max');
}

/** Pick winners per telemetry metrics for a completed race. */
function evaluateTelemetryBadges(telemetry: TelemetryEvent[]): Winner[] {
  const winners: Winner[] = [];

  // lead_foot: highest fastest_turn value (per-driver max, then across drivers).
  const turnBest = new Map<string, number>();
  for (const event of telemetry) {
    if (event.type !== 'fastest_turn') continue;
    if (typeof event.value !== 'number' || Number.isNaN(event.value)) continue;
    const prev = turnBest.get(event.driverId);
    if (prev === undefined || event.value > prev) {
      turnBest.set(event.driverId, event.value);
    }
  }
  if (turnBest.size) {
    winners.push(
      ...winnersByExtreme(turnBest, TELEMETRY_BADGE_IDS.leadFoot, 'max')
    );
  }

  // vacuum_architect: most slipstream overtakes as attacker.
  const slipstreamMade = new Map<string, number>();
  // vacuum_magnet: most times as target.
  const slipstreamSuffered = new Map<string, number>();
  for (const event of telemetry) {
    if (event.type !== 'slipstream_overtake') continue;
    slipstreamMade.set(
      event.driverId,
      (slipstreamMade.get(event.driverId) ?? 0) + 1
    );
    if (event.targetDriverId) {
      slipstreamSuffered.set(
        event.targetDriverId,
        (slipstreamSuffered.get(event.targetDriverId) ?? 0) + 1
      );
    }
  }
  winners.push(
    ...winnersByMaxCount(slipstreamMade, TELEMETRY_BADGE_IDS.vacuumArchitect)
  );
  winners.push(
    ...winnersByMaxCount(slipstreamSuffered, TELEMETRY_BADGE_IDS.vacuumMagnet)
  );

  // Corner attempts (legacy corner_speed_ok / corner_spin ignored).
  const withinLimit = new Map<string, number>();
  const overspeedCleanCount = new Map<string, number>();
  const overspeedCleanMaxDelta = new Map<string, number>();
  const spinCount = new Map<string, number>();
  const spinMaxDelta = new Map<string, number>();
  const spinMinDelta = new Map<string, number>();

  for (const event of telemetry) {
    if (event.type !== 'corner_attempt') continue;
    if (typeof event.value !== 'number' || Number.isNaN(event.value)) continue;
    if (typeof event.maxSpeed !== 'number' || Number.isNaN(event.maxSpeed)) {
      continue;
    }
    if (event.outcome !== 'clean' && event.outcome !== 'spin') continue;

    const delta = event.value - event.maxSpeed;
    const driverId = event.driverId;

    if (event.outcome === 'clean') {
      if (event.value <= event.maxSpeed) {
        withinLimit.set(driverId, (withinLimit.get(driverId) ?? 0) + 1);
      } else {
        overspeedCleanCount.set(
          driverId,
          (overspeedCleanCount.get(driverId) ?? 0) + 1
        );
        const prev = overspeedCleanMaxDelta.get(driverId);
        if (prev === undefined || delta > prev) {
          overspeedCleanMaxDelta.set(driverId, delta);
        }
      }
    } else {
      spinCount.set(driverId, (spinCount.get(driverId) ?? 0) + 1);
      const prevMax = spinMaxDelta.get(driverId);
      if (prevMax === undefined || delta > prevMax) {
        spinMaxDelta.set(driverId, delta);
      }
      const prevMin = spinMinDelta.get(driverId);
      if (prevMin === undefined || delta < prevMin) {
        spinMinDelta.set(driverId, delta);
      }
    }
  }

  winners.push(
    ...winnersByMaxCount(withinLimit, TELEMETRY_BADGE_IDS.firstLicense)
  );
  if (overspeedCleanMaxDelta.size) {
    winners.push(
      ...winnersByExtreme(
        overspeedCleanMaxDelta,
        TELEMETRY_BADGE_IDS.limitStretcher,
        'max'
      )
    );
  }
  winners.push(
    ...winnersByMaxCount(
      overspeedCleanCount,
      TELEMETRY_BADGE_IDS.limitRunner
    )
  );
  winners.push(
    ...winnersByMaxCount(spinCount, TELEMETRY_BADGE_IDS.russianRoulette)
  );
  if (spinMaxDelta.size) {
    winners.push(
      ...winnersByExtreme(
        spinMaxDelta,
        TELEMETRY_BADGE_IDS.spinCatastrophe,
        'max'
      )
    );
  }
  if (spinMinDelta.size) {
    winners.push(
      ...winnersByExtreme(spinMinDelta, TELEMETRY_BADGE_IDS.spinWhisker, 'min')
    );
  }

  return winners;
}

/** Pick winners derived from the race results table. */
function evaluateResultBadges(results: BadgeResultInput[]): Winner[] {
  const winners: Winner[] = [];

  for (const result of results) {
    if (result.gridPosition === 1 && result.position === 1) {
      winners.push({
        badgeId: RESULT_BADGE_IDS.poleConverter,
        driverId: result.driverId,
      });
      if (result.driverOfTheDay) {
        winners.push({
          badgeId: RESULT_BADGE_IDS.cleanSweep,
          driverId: result.driverId,
        });
      }
    }
  }

  let bestGain = 0;
  for (const result of results) {
    bestGain = Math.max(bestGain, result.gridPosition - result.position);
  }
  if (bestGain >= 1) {
    for (const result of results) {
      if (result.gridPosition - result.position === bestGain) {
        winners.push({
          badgeId: RESULT_BADGE_IDS.comebackKing,
          driverId: result.driverId,
        });
      }
    }
  }

  return winners;
}

/** Evaluate every badge (telemetry + results) for a completed race. */
export function evaluateRaceBadges(input: {
  raceId: string;
  associationId?: string;
  telemetry: TelemetryEvent[];
  results?: BadgeResultInput[];
  newId: () => string;
  now?: string;
}): BadgeAward[] {
  const awardedAt = input.now ?? new Date().toISOString();
  const winners = [
    ...evaluateTelemetryBadges(input.telemetry),
    ...evaluateResultBadges(input.results ?? []),
  ];
  return winners.map(({ badgeId, driverId }) => ({
    id: input.newId(),
    badgeId,
    driverId,
    raceId: input.raceId,
    associationId: input.associationId,
    awardedAt,
  }));
}

/** Resolve corner order for reverse tracks (1-based). */
export function resolveCornerOrder(
  cornersCount: number,
  logicalOrder: number,
  reverse: boolean
): number {
  if (!reverse || cornersCount <= 0) return logicalOrder;
  return cornersCount - logicalOrder + 1;
}

/** Aggregate award counts into top-N leaders per badge (client/preview helper). */
export function aggregateBadgeLeaders(
  awards: { badgeId: string; driverId: string }[],
  topN = 5
): { badgeId: string; leaders: { driverId: string; count: number }[] }[] {
  const byBadge = new Map<string, Map<string, number>>();
  for (const award of awards) {
    const byDriver = byBadge.get(award.badgeId) ?? new Map<string, number>();
    byDriver.set(award.driverId, (byDriver.get(award.driverId) ?? 0) + 1);
    byBadge.set(award.badgeId, byDriver);
  }
  const rows: {
    badgeId: string;
    leaders: { driverId: string; count: number }[];
  }[] = [];
  for (const [badgeId, byDriver] of byBadge) {
    const leaders = [...byDriver.entries()]
      .map(([driverId, count]) => ({ driverId, count }))
      .sort((a, b) => b.count - a.count || a.driverId.localeCompare(b.driverId))
      .slice(0, topN);
    rows.push({ badgeId, leaders });
  }
  rows.sort((a, b) => a.badgeId.localeCompare(b.badgeId));
  return rows;
}
