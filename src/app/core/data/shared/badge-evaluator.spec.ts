import {
  aggregateBadgeLeaders,
  evaluateRaceBadges,
} from './badge-evaluator';
import { TelemetryEvent } from '../../models/domain.models';

function ev(
  partial: Omit<TelemetryEvent, 'id'> & { id?: string }
): TelemetryEvent {
  return { id: partial.id ?? crypto.randomUUID(), ...partial };
}

describe('evaluateRaceBadges', () => {
  const raceId = 'race-1';
  const newId = () => crypto.randomUUID();

  it('awards lead_foot to highest fastest_turn value', () => {
    const awards = evaluateRaceBadges({
      raceId,
      newId,
      telemetry: [
        ev({ driverId: 'a', type: 'fastest_turn', value: 8 }),
        ev({ driverId: 'b', type: 'fastest_turn', value: 10 }),
        ev({ driverId: 'a', type: 'fastest_turn', value: 9 }),
      ],
      results: [],
    });
    expect(awards.map((a) => a.badgeId)).toEqual(['lead_foot']);
    expect(awards[0].driverId).toBe('b');
  });

  it('ignores legacy corner events and fastest_turn without value', () => {
    const awards = evaluateRaceBadges({
      raceId,
      newId,
      telemetry: [
        ev({ driverId: 'a', type: 'corner_speed_ok', cornerOrder: 1 }),
        ev({ driverId: 'a', type: 'fastest_turn' }),
      ],
      results: [],
    });
    expect(awards).toEqual([]);
  });

  it('awards vacuum badges for attacker and target', () => {
    const awards = evaluateRaceBadges({
      raceId,
      newId,
      telemetry: [
        ev({
          driverId: 'a',
          type: 'slipstream_overtake',
          targetDriverId: 'b',
        }),
        ev({
          driverId: 'a',
          type: 'slipstream_overtake',
          targetDriverId: 'c',
        }),
        ev({
          driverId: 'c',
          type: 'slipstream_overtake',
          targetDriverId: 'b',
        }),
      ],
      results: [],
    });
    const byBadge = Object.fromEntries(
      awards.map((a) => [a.badgeId, a.driverId])
    );
    expect(byBadge['vacuum_architect']).toBe('a');
    expect(byBadge['vacuum_magnet']).toBe('b');
  });

  it('evaluates the six corner metrics', () => {
    const awards = evaluateRaceBadges({
      raceId,
      newId,
      telemetry: [
        ev({
          driverId: 'a',
          type: 'corner_attempt',
          value: 5,
          maxSpeed: 6,
          outcome: 'clean',
          cornerOrder: 1,
        }),
        ev({
          driverId: 'a',
          type: 'corner_attempt',
          value: 6,
          maxSpeed: 6,
          outcome: 'clean',
          cornerOrder: 2,
        }),
        ev({
          driverId: 'b',
          type: 'corner_attempt',
          value: 9,
          maxSpeed: 6,
          outcome: 'clean',
          cornerOrder: 1,
        }),
        ev({
          driverId: 'b',
          type: 'corner_attempt',
          value: 8,
          maxSpeed: 6,
          outcome: 'clean',
          cornerOrder: 2,
        }),
        ev({
          driverId: 'c',
          type: 'corner_attempt',
          value: 12,
          maxSpeed: 6,
          outcome: 'spin',
          cornerOrder: 1,
        }),
        ev({
          driverId: 'd',
          type: 'corner_attempt',
          value: 7,
          maxSpeed: 6,
          outcome: 'spin',
          cornerOrder: 1,
        }),
        ev({
          driverId: 'd',
          type: 'corner_attempt',
          value: 8,
          maxSpeed: 6,
          outcome: 'spin',
          cornerOrder: 2,
        }),
      ],
      results: [],
    });
    const byBadge = Object.fromEntries(
      awards.map((a) => [a.badgeId, a.driverId])
    );
    expect(byBadge['first_license']).toBe('a');
    expect(byBadge['limit_stretcher']).toBe('b');
    expect(byBadge['limit_runner']).toBe('b');
    expect(byBadge['russian_roulette']).toBe('d');
    expect(byBadge['spin_catastrophe']).toBe('c');
    expect(byBadge['spin_whisker']).toBe('d');
  });

  it('keeps result badges unchanged', () => {
    const awards = evaluateRaceBadges({
      raceId,
      newId,
      telemetry: [],
      results: [
        {
          driverId: 'a',
          gridPosition: 1,
          position: 1,
          driverOfTheDay: true,
        },
        { driverId: 'b', gridPosition: 5, position: 2 },
      ],
    });
    const ids = awards.map((a) => `${a.badgeId}:${a.driverId}`).sort();
    expect(ids).toEqual([
      'clean_sweep:a',
      'comeback_king:b',
      'pole_converter:a',
    ]);
  });
});

describe('aggregateBadgeLeaders', () => {
  it('returns top N per badge', () => {
    const rows = aggregateBadgeLeaders(
      [
        { badgeId: 'lead_foot', driverId: 'a' },
        { badgeId: 'lead_foot', driverId: 'a' },
        { badgeId: 'lead_foot', driverId: 'b' },
        { badgeId: 'lead_foot', driverId: 'c' },
      ],
      2
    );
    expect(rows).toEqual([
      {
        badgeId: 'lead_foot',
        leaders: [
          { driverId: 'a', count: 2 },
          { driverId: 'b', count: 1 },
        ],
      },
    ]);
  });
});
