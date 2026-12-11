// Server-side mirror of src/app/core/data/shared/badge-evaluator.ts.
// Keep the two implementations in sync (the server has its own tsconfig rootDir).

export interface TelemetryEventInput {
  type: string;
  driverId: string;
  value?: number;
  maxSpeed?: number;
  outcome?: 'clean' | 'spin';
  targetDriverId?: string;
}

export interface BadgeResultInput {
  driverId: string;
  gridPosition: number;
  position: number;
  driverOfTheDay?: boolean;
}

export interface BadgeWinner {
  badgeId: string;
  driverId: string;
}

function winnersByExtreme(
  scores: Map<string, number>,
  badgeId: string,
  mode: 'max' | 'min'
): BadgeWinner[] {
  if (!scores.size) return [];
  const values = [...scores.values()];
  const target = mode === 'max' ? Math.max(...values) : Math.min(...values);
  const winners: BadgeWinner[] = [];
  for (const [driverId, score] of scores) {
    if (score === target) winners.push({ badgeId, driverId });
  }
  return winners;
}

function winnersByMaxCount(
  counts: Map<string, number>,
  badgeId: string
): BadgeWinner[] {
  if (!counts.size) return [];
  const top = Math.max(...counts.values());
  if (top <= 0) return [];
  return winnersByExtreme(counts, badgeId, 'max');
}

export function evaluateRaceBadges(input: {
  telemetry: TelemetryEventInput[];
  results: BadgeResultInput[];
}): BadgeWinner[] {
  const winners: BadgeWinner[] = [];
  const telemetry = input.telemetry;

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
    winners.push(...winnersByExtreme(turnBest, 'lead_foot', 'max'));
  }

  const slipstreamMade = new Map<string, number>();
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
  winners.push(...winnersByMaxCount(slipstreamMade, 'vacuum_architect'));
  winners.push(...winnersByMaxCount(slipstreamSuffered, 'vacuum_magnet'));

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

  winners.push(...winnersByMaxCount(withinLimit, 'first_license'));
  if (overspeedCleanMaxDelta.size) {
    winners.push(
      ...winnersByExtreme(overspeedCleanMaxDelta, 'limit_stretcher', 'max')
    );
  }
  winners.push(...winnersByMaxCount(overspeedCleanCount, 'limit_runner'));
  winners.push(...winnersByMaxCount(spinCount, 'russian_roulette'));
  if (spinMaxDelta.size) {
    winners.push(...winnersByExtreme(spinMaxDelta, 'spin_catastrophe', 'max'));
  }
  if (spinMinDelta.size) {
    winners.push(...winnersByExtreme(spinMinDelta, 'spin_whisker', 'min'));
  }

  for (const r of input.results) {
    if (r.gridPosition === 1 && r.position === 1) {
      winners.push({ badgeId: 'pole_converter', driverId: r.driverId });
      if (r.driverOfTheDay) {
        winners.push({ badgeId: 'clean_sweep', driverId: r.driverId });
      }
    }
  }

  let bestGain = 0;
  for (const r of input.results) {
    bestGain = Math.max(bestGain, r.gridPosition - r.position);
  }
  if (bestGain >= 1) {
    for (const r of input.results) {
      if (r.gridPosition - r.position === bestGain) {
        winners.push({ badgeId: 'comeback_king', driverId: r.driverId });
      }
    }
  }

  return winners;
}
