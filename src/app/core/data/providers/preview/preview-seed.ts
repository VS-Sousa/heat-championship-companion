import {
  BadgeAward,
  Championship,
  ChampionshipEntry,
  Race,
  RaceEntry,
  RaceResult,
  RaceStatus,
  TelemetryEvent,
  TrackCorner,
} from '../../../models/domain.models';
import { GARAGE_UPGRADE_SEED } from '../../garage-upgrades.seed';
import { PreviewDb } from './preview-store';

const CAR_RED = '11111111-1111-4111-8111-111111111101';
const CAR_BLUE = '11111111-1111-4111-8111-111111111102';
const CAR_GREEN = '11111111-1111-4111-8111-111111111103';
const CAR_YELLOW = '11111111-1111-4111-8111-111111111104';
const CAR_SILVER = '11111111-1111-4111-8111-111111111105';
const CAR_BLACK = '11111111-1111-4111-8111-111111111106';

const D_1 = '22222222-2222-4222-8222-222222222201'; // Lewis
const D_2 = '22222222-2222-4222-8222-222222222202'; // Max
const D_3 = '22222222-2222-4222-8222-222222222203'; // Fernando
const D_4 = '22222222-2222-4222-8222-222222222204'; // Charles
const D_5 = '22222222-2222-4222-8222-222222222205'; // Oscar
const D_6 = '22222222-2222-4222-8222-222222222206'; // Alan
const D_7 = '22222222-2222-4222-8222-222222222210'; // Michael (legend, red)

const A_1 = '88888888-8888-4888-8888-888888888801';
const A_2 = '88888888-8888-4888-8888-888888888802';

const T_USA = '33333333-3333-4333-8333-333333333301';
const T_GBR = '33333333-3333-4333-8333-333333333302';
const T_ITA = '33333333-3333-4333-8333-333333333303';
const T_FRA = '33333333-3333-4333-8333-333333333304';

const SCORE_SYSTEM_1 = '99999999-9999-4999-8999-999999999901';
const SCORE_SYSTEM_2 = '99999999-9999-4999-8999-999999999902';

const CHAMP_1 = '44444444-4444-4444-8444-444444444401';
const CHAMP_2 = '44444444-4444-4444-8444-444444444402';
const CHAMP_3 = '44444444-4444-4444-8444-444444444403';
const CHAMP_4 = '44444444-4444-4444-8444-444444444404';
const SERIES = '55555555-5555-4555-8555-555555555501';
const SERIES_2 = '55555555-5555-4555-8555-555555555502';

const POINTS_OFFICIAL = [9, 6, 4, 3, 2, 1];
const POINTS_HOMEBREW = [13, 8, 5, 3, 2, 1];

const TRACK_LABELS: Record<string, { name: string; abbr: string }> = {
  [T_USA]: { name: 'USA', abbr: 'USA' },
  [T_GBR]: { name: 'Great Britain', abbr: 'GBR' },
  [T_ITA]: { name: 'Italy', abbr: 'ITA' },
  [T_FRA]: { name: 'France', abbr: 'FRA' },
};

const TRACK_CORNERS: Record<string, TrackCorner[]> = {
  [T_USA]: [
    { order: 1, name: 'Turn 1', maxSpeed: 7 },
    { order: 2, name: 'Turn 2', maxSpeed: 3 },
    { order: 3, name: 'Turn 3', maxSpeed: 3 },
    { order: 4, name: 'Turn 4', maxSpeed: 2 },
  ],
  [T_GBR]: [
    { order: 1, name: 'Turn 1', maxSpeed: 10 },
    { order: 2, name: 'Turn 2', maxSpeed: 6 },
    { order: 3, name: 'Turn 3', maxSpeed: 5 },
    { order: 4, name: 'Turn 4', maxSpeed: 4 },
    { order: 5, name: 'Turn 5', maxSpeed: 3 },
  ],
  [T_ITA]: [
    { order: 1, name: 'Turn 1', maxSpeed: 5 },
    { order: 2, name: 'Turn 2', maxSpeed: 2 },
    { order: 3, name: 'Turn 3', maxSpeed: 3 },
  ],
  [T_FRA]: [
    { order: 1, name: 'Turn 1', maxSpeed: 5 },
    { order: 2, name: 'Turn 2', maxSpeed: 2 },
    { order: 3, name: 'Turn 3', maxSpeed: 4 },
    { order: 4, name: 'Turn 4', maxSpeed: 3 },
    { order: 5, name: 'Turn 5', maxSpeed: 4 },
  ],
};

type EntrySpec = {
  driverId: string;
  carId: string;
  number: number;
  abbreviation: string;
};

type FinishSlot = { driverId: string; carId: string };

/** Deterministic preview UUIDs (race / result / entry / award / telemetry). */
function pid(kind: number, n: number): string {
  const a = String(kind).padStart(8, '0');
  const b = String(kind).padStart(4, '0');
  const c = `4${String(kind).padStart(3, '0')}`;
  const d = `8${String(kind).padStart(3, '0')}`;
  const e = String(n).padStart(12, '0');
  return `${a}-${b}-${c}-${d}-${e}`;
}

function pointsFor(pointSystem: number[], position: number): number {
  return pointSystem[position - 1] ?? 0;
}

function mkChampEntry(
  id: string,
  championshipId: string,
  spec: EntrySpec,
): ChampionshipEntry {
  return { id, championshipId, ...spec };
}

function mkGrid(
  finishOrder: FinishSlot[],
  /** gridPosition (1-based) per finish-order index; defaults to finish order. */
  gridByFinishIndex?: number[],
  substitute?: { carId: string; legendId: string },
): RaceEntry[] {
  const slots = finishOrder.map((slot, i) => {
    const driverId =
      substitute && slot.carId === substitute.carId
        ? substitute.legendId
        : slot.driverId;
    return {
      driverId,
      carId: slot.carId,
      gridPosition: gridByFinishIndex?.[i] ?? i + 1,
      loadout: [] as string[],
    };
  });
  return slots.sort((a, b) => a.gridPosition - b.gridPosition);
}

function mkTelemetry(
  raceKey: number,
  entries: RaceEntry[],
  trackId: string,
  finishOrder: FinishSlot[],
): TelemetryEvent[] {
  const corners = TRACK_CORNERS[trackId] ?? [];
  const gridDriver = (pos: number) =>
    entries.find((e) => e.gridPosition === pos)?.driverId;
  const finishDrivers = finishOrder.map((f) => {
    const onGrid = entries.find((e) => e.carId === f.carId);
    return onGrid?.driverId ?? f.driverId;
  });
  const winner = finishDrivers[0];
  const second = finishDrivers[1] ?? winner;
  const last = finishDrivers[finishDrivers.length - 1] ?? winner;
  const events: TelemetryEvent[] = [];
  let n = 0;
  const push = (partial: Omit<TelemetryEvent, 'id'>): void => {
    n += 1;
    events.push({ id: pid(7, raceKey * 100 + n), ...partial });
  };

  push({ driverId: winner, type: 'fastest_turn', value: 9 });
  push({ driverId: second, type: 'fastest_turn', value: 8 });
  if (last !== winner) {
    push({ driverId: last, type: 'fastest_turn', value: 6 });
  }

  // Overtakes for anyone who gained positions vs grid.
  for (let finishPos = 0; finishPos < finishDrivers.length; finishPos++) {
    const driverId = finishDrivers[finishPos];
    const entry = entries.find((e) => e.driverId === driverId);
    if (!entry) continue;
    const gained = entry.gridPosition - (finishPos + 1);
    for (let g = 0; g < Math.min(gained, 2); g++) {
      const target =
        finishDrivers[finishPos + 1 + g] ??
        gridDriver(entry.gridPosition - 1 - g);
      if (target && target !== driverId) {
        push({
          driverId,
          type: 'slipstream_overtake',
          targetDriverId: target,
        });
      }
    }
  }

  for (const corner of corners) {
    const cleanDriver = finishDrivers[corner.order % finishDrivers.length];
    push({
      driverId: cleanDriver,
      type: 'corner_attempt',
      value: Math.max(1, corner.maxSpeed - 1),
      cornerOrder: corner.order,
      maxSpeed: corner.maxSpeed,
      outcome: 'clean',
    });
    if (corner.order === 1 || corner.order === corners.length) {
      push({
        driverId: last,
        type: 'corner_attempt',
        value: corner.maxSpeed + 2,
        cornerOrder: corner.order,
        maxSpeed: corner.maxSpeed,
        outcome: 'spin',
      });
    }
  }

  return events;
}

function mkResults(
  raceKey: number,
  raceId: string,
  finishOrder: FinishSlot[],
  entries: RaceEntry[],
  pointSystem: number[],
  dotdDriverId: string,
): RaceResult[] {
  return finishOrder.map((slot, i) => {
    const position = i + 1;
    const onTrack =
      entries.find((e) => e.carId === slot.carId)?.driverId ?? slot.driverId;
    const gridPosition =
      entries.find((e) => e.carId === slot.carId)?.gridPosition ?? position;
    return {
      id: pid(8, raceKey * 10 + position),
      raceId,
      driverId: onTrack,
      carId: slot.carId,
      gridPosition,
      position,
      pointsAwarded: pointsFor(pointSystem, position),
      gapTurns: position === 1 ? 0 : position - 1,
      driverOfTheDay: onTrack === dotdDriverId,
      loadout: [],
    };
  });
}

type BuiltRace = {
  race: Race;
  results: RaceResult[];
};

function mkChampionshipRace(opts: {
  key: number;
  championshipId: string;
  trackId: string;
  roundNumber: number;
  status: RaceStatus;
  pointSystem: number[];
  scoringSystemId: string;
  finishOrder: FinishSlot[];
  /** When set, legend drives that car on the grid (and in results). */
  substitute?: { carId: string; legendId: string };
  /** Finish-index → grid position; omit for grid = finish. */
  gridByFinishIndex?: number[];
  /** Finish-order index for Driver of the Day (default: winner). */
  dotdFinishIndex?: number;
  racedAt?: string;
  cancelReason?: string;
}): BuiltRace {
  const raceId = pid(6, opts.key);
  const entries =
    opts.status === 'planned' || opts.status === 'cancelled'
      ? undefined
      : mkGrid(opts.finishOrder, opts.gridByFinishIndex, opts.substitute);

  const completed = opts.status === 'completed' && entries;
  const track = TRACK_LABELS[opts.trackId] ?? {
    name: 'Track',
    abbr: 'TRK',
  };
  const race: Race = {
    id: raceId,
    championshipId: opts.championshipId,
    trackId: opts.trackId,
    roundNumber: opts.roundNumber,
    raceType: 'championship',
    status: opts.status,
    name: `Round ${opts.roundNumber} · ${track.name}`,
    abbreviation: `R${opts.roundNumber}`,
    scoringSystemId: opts.scoringSystemId,
    stage: completed
      ? 'post_race'
      : opts.status === 'planned'
        ? 'pre_race'
        : undefined,
    racedAt: opts.racedAt,
    createdAt: opts.racedAt,
    entries,
    telemetry: completed
      ? mkTelemetry(opts.key, entries, opts.trackId, opts.finishOrder)
      : undefined,
    cancelReason: opts.cancelReason,
    weatherCondition: 'clear',
    trackCondition: 'dry',
  };

  const dotdIndex = Math.min(
    opts.dotdFinishIndex ?? 0,
    Math.max(0, opts.finishOrder.length - 1),
  );
  const dotdSlot = opts.finishOrder[dotdIndex];

  return {
    race,
    results: completed
      ? mkResults(
          opts.key,
          raceId,
          opts.finishOrder,
          entries,
          opts.pointSystem,
          entries.find((e) => e.carId === dotdSlot.carId)?.driverId ??
            dotdSlot.driverId,
        )
      : [],
  };
}

function mkStandaloneRace(opts: {
  key: number;
  trackId: string;
  name: string;
  abbreviation: string;
  finishOrder: FinishSlot[];
  numbers: Record<string, { number: number; abbreviation: string }>;
  gridByFinishIndex?: number[];
  substitute?: { carId: string; legendId: string };
  /** Finish-order index for Driver of the Day (default: winner). */
  dotdFinishIndex?: number;
  racedAt: string;
  scoringSystemId: string;
  pointSystem: number[];
}): BuiltRace {
  const raceId = pid(6, opts.key);
  const baseEntries = mkGrid(
    opts.finishOrder,
    opts.gridByFinishIndex,
    opts.substitute,
  ).map((e) => ({
    ...e,
    number: opts.numbers[e.carId]?.number,
    abbreviation: opts.numbers[e.carId]?.abbreviation,
  }));

  const race: Race = {
    id: raceId,
    trackId: opts.trackId,
    raceType: 'standalone',
    status: 'completed',
    stage: 'post_race',
    name: opts.name,
    abbreviation: opts.abbreviation,
    scoringSystemId: opts.scoringSystemId,
    racedAt: opts.racedAt,
    createdAt: opts.racedAt,
    entries: baseEntries,
    telemetry: mkTelemetry(opts.key, baseEntries, opts.trackId, opts.finishOrder),
    weatherCondition: 'clear',
    trackCondition: 'dry',
  };

  const dotdIndex = Math.min(
    opts.dotdFinishIndex ?? 0,
    Math.max(0, opts.finishOrder.length - 1),
  );
  const dotdSlot = opts.finishOrder[dotdIndex];

  return {
    race,
    results: mkResults(
      opts.key,
      raceId,
      opts.finishOrder,
      baseEntries,
      opts.pointSystem,
      baseEntries.find((e) => e.carId === dotdSlot.carId)?.driverId ??
        dotdSlot.driverId,
    ),
  };
}

export function createPreviewSeed(): PreviewDb {
  // --- Championship entries (driver ↔ car) ---
  // Humans D1–D6 only; Michael (D10) appears via red-car substitution.
  const entriesChamp1: EntrySpec[] = [
    { driverId: D_4, carId: CAR_RED, number: 16, abbreviation: 'CHA' },
    { driverId: D_6, carId: CAR_BLUE, number: 2, abbreviation: 'ALA' },
    { driverId: D_2, carId: CAR_GREEN, number: 33, abbreviation: 'MAX' },
    { driverId: D_3, carId: CAR_YELLOW, number: 14, abbreviation: 'FER' },
  ];
  const entriesChamp2: EntrySpec[] = [
    { driverId: D_4, carId: CAR_RED, number: 16, abbreviation: 'CHA' },
    { driverId: D_2, carId: CAR_BLUE, number: 33, abbreviation: 'MAX' },
    { driverId: D_6, carId: CAR_GREEN, number: 2, abbreviation: 'ALA' },
    { driverId: D_3, carId: CAR_YELLOW, number: 14, abbreviation: 'FER' },
    { driverId: D_1, carId: CAR_SILVER, number: 44, abbreviation: 'LEW' },
    { driverId: D_5, carId: CAR_BLACK, number: 81, abbreviation: 'OSC' },
  ];
  const entriesChamp3: EntrySpec[] = [
    { driverId: D_4, carId: CAR_RED, number: 16, abbreviation: 'CHA' },
    { driverId: D_6, carId: CAR_BLUE, number: 2, abbreviation: 'ALA' },
    { driverId: D_2, carId: CAR_GREEN, number: 33, abbreviation: 'MAX' },
    { driverId: D_3, carId: CAR_YELLOW, number: 14, abbreviation: 'FER' },
    { driverId: D_1, carId: CAR_SILVER, number: 44, abbreviation: 'LEW' },
  ];
  const entriesChamp4: EntrySpec[] = [
    { driverId: D_4, carId: CAR_RED, number: 16, abbreviation: 'CHA' },
    { driverId: D_2, carId: CAR_BLUE, number: 33, abbreviation: 'MAX' },
    { driverId: D_6, carId: CAR_GREEN, number: 2, abbreviation: 'ALA' },
    { driverId: D_5, carId: CAR_YELLOW, number: 81, abbreviation: 'OSC' },
    { driverId: D_1, carId: CAR_SILVER, number: 44, abbreviation: 'LEW' },
    { driverId: D_3, carId: CAR_BLACK, number: 14, abbreviation: 'FER' },
  ];

  const championshipEntries: ChampionshipEntry[] = [
    ...entriesChamp1.map((s, i) => mkChampEntry(pid(5, 100 + i), CHAMP_1, s)),
    ...entriesChamp2.map((s, i) => mkChampEntry(pid(5, 200 + i), CHAMP_2, s)),
    ...entriesChamp3.map((s, i) => mkChampEntry(pid(5, 300 + i), CHAMP_3, s)),
    ...entriesChamp4.map((s, i) => mkChampEntry(pid(5, 400 + i), CHAMP_4, s)),
  ];

  const championships: Championship[] = [
    {
      id: CHAMP_1,
      name: 'Heat Masters',
      season: '2023',
      seriesId: SERIES,
      editionNumber: 1,
      pointSystem: POINTS_OFFICIAL,
      useGarage: false,
      useEvents: true,
      usePress: false,
      useSponsorship: false,
      isActive: false,
      finishedAt: '2023-11-20T20:00:00.000Z',
      scoringSystemId: SCORE_SYSTEM_1,
    },
    {
      id: CHAMP_2,
      name: 'Heat Masters',
      season: '2024',
      seriesId: SERIES,
      editionNumber: 2,
      pointSystem: POINTS_HOMEBREW,
      useGarage: true,
      useEvents: true,
      usePress: true,
      useSponsorship: false,
      isActive: false,
      finishedAt: '2024-11-18T20:00:00.000Z',
      scoringSystemId: SCORE_SYSTEM_2,
    },
    {
      id: CHAMP_3,
      name: 'Heat Masters',
      season: '2025',
      seriesId: SERIES,
      editionNumber: 3,
      pointSystem: POINTS_HOMEBREW,
      useGarage: true,
      useEvents: true,
      usePress: true,
      useSponsorship: true,
      isActive: true,
      scoringSystemId: SCORE_SYSTEM_2,
    },
    {
      id: CHAMP_4,
      name: 'Garage Cup',
      season: '2025',
      seriesId: SERIES_2,
      editionNumber: 1,
      pointSystem: POINTS_HOMEBREW,
      useGarage: true,
      useEvents: true,
      usePress: false,
      useSponsorship: false,
      isActive: true,
      scoringSystemId: SCORE_SYSTEM_2,
    },
  ];

  // Finish helpers: car order → map to entry driver
  const fo = (specs: EntrySpec[], carOrder: string[]): FinishSlot[] =>
    carOrder.map((carId) => {
      const spec = specs.find((s) => s.carId === carId)!;
      return { driverId: spec.driverId, carId };
    });

  const built: BuiltRace[] = [];

  // --- CHAMP_1: 4 races, all completed; legend sub on R1 (Michael → Red) ---
  built.push(
    mkChampionshipRace({
      key: 101,
      championshipId: CHAMP_1,
      trackId: T_USA,
      roundNumber: 1,
      status: 'completed',
      pointSystem: POINTS_OFFICIAL,
      scoringSystemId: SCORE_SYSTEM_1,
      finishOrder: fo(entriesChamp1, [CAR_RED, CAR_GREEN, CAR_YELLOW, CAR_BLUE]),
      gridByFinishIndex: [2, 1, 4, 3],
      substitute: { carId: CAR_RED, legendId: D_7 },
      racedAt: '2023-03-12T18:00:00.000Z',
    }),
    mkChampionshipRace({
      key: 102,
      championshipId: CHAMP_1,
      trackId: T_GBR,
      roundNumber: 2,
      status: 'completed',
      pointSystem: POINTS_OFFICIAL,
      scoringSystemId: SCORE_SYSTEM_1,
      finishOrder: fo(entriesChamp1, [CAR_GREEN, CAR_RED, CAR_BLUE, CAR_YELLOW]),
      gridByFinishIndex: [1, 3, 2, 4],
      dotdFinishIndex: 1,
      racedAt: '2023-05-20T18:00:00.000Z',
    }),
    mkChampionshipRace({
      key: 103,
      championshipId: CHAMP_1,
      trackId: T_ITA,
      roundNumber: 3,
      status: 'completed',
      pointSystem: POINTS_OFFICIAL,
      scoringSystemId: SCORE_SYSTEM_1,
      finishOrder: fo(entriesChamp1, [CAR_YELLOW, CAR_BLUE, CAR_RED, CAR_GREEN]),
      gridByFinishIndex: [3, 4, 1, 2],
      racedAt: '2023-08-10T18:00:00.000Z',
    }),
    mkChampionshipRace({
      key: 104,
      championshipId: CHAMP_1,
      trackId: T_FRA,
      roundNumber: 4,
      status: 'completed',
      pointSystem: POINTS_OFFICIAL,
      scoringSystemId: SCORE_SYSTEM_1,
      finishOrder: fo(entriesChamp1, [CAR_BLUE, CAR_YELLOW, CAR_GREEN, CAR_RED]),
      gridByFinishIndex: [4, 2, 3, 1],
      dotdFinishIndex: 2,
      racedAt: '2023-11-05T18:00:00.000Z',
    }),
  );

  // --- CHAMP_2: 8 races; 1 cancelled (R5); legend sub on R2 (Michael → Red) ---
  const c2Tracks = [
    T_USA,
    T_GBR,
    T_ITA,
    T_FRA,
    T_USA,
    T_GBR,
    T_ITA,
    T_FRA,
  ];
  const c2Finishes: string[][] = [
    [CAR_SILVER, CAR_RED, CAR_BLUE, CAR_GREEN, CAR_YELLOW, CAR_BLACK],
    [CAR_RED, CAR_SILVER, CAR_YELLOW, CAR_BLUE, CAR_BLACK, CAR_GREEN],
    [CAR_BLUE, CAR_GREEN, CAR_RED, CAR_SILVER, CAR_BLACK, CAR_YELLOW],
    [CAR_GREEN, CAR_YELLOW, CAR_SILVER, CAR_RED, CAR_BLUE, CAR_BLACK],
    [CAR_RED, CAR_BLUE, CAR_GREEN, CAR_YELLOW, CAR_SILVER, CAR_BLACK], // cancelled — unused
    [CAR_YELLOW, CAR_BLACK, CAR_RED, CAR_SILVER, CAR_GREEN, CAR_BLUE],
    [CAR_BLACK, CAR_SILVER, CAR_BLUE, CAR_YELLOW, CAR_RED, CAR_GREEN],
    [CAR_RED, CAR_GREEN, CAR_BLACK, CAR_BLUE, CAR_SILVER, CAR_YELLOW],
  ];
  const c2Grids: (number[] | undefined)[] = [
    [3, 1, 2, 5, 4, 6],
    [2, 1, 4, 3, 6, 5],
    [1, 4, 3, 2, 6, 5],
    [2, 5, 1, 3, 4, 6],
    undefined,
    [4, 6, 2, 1, 3, 5],
    [5, 2, 1, 4, 3, 6],
    [1, 3, 5, 4, 2, 6],
  ];
  const c2Dates = [
    '2024-02-10T18:00:00.000Z',
    '2024-03-16T18:00:00.000Z',
    '2024-04-20T18:00:00.000Z',
    '2024-05-25T18:00:00.000Z',
    '2024-06-22T18:00:00.000Z',
    '2024-08-10T18:00:00.000Z',
    '2024-09-14T18:00:00.000Z',
    '2024-11-02T18:00:00.000Z',
  ];

  for (let i = 0; i < 8; i++) {
    const round = i + 1;
    const cancelled = round === 5;
    built.push(
      mkChampionshipRace({
        key: 200 + round,
        championshipId: CHAMP_2,
        trackId: c2Tracks[i],
        roundNumber: round,
        status: cancelled ? 'cancelled' : 'completed',
        pointSystem: POINTS_HOMEBREW,
        scoringSystemId: SCORE_SYSTEM_2,
        finishOrder: fo(entriesChamp2, c2Finishes[i]),
        gridByFinishIndex: c2Grids[i],
        substitute:
          round === 2 ? { carId: CAR_RED, legendId: D_7 } : undefined,
        // Subjective DOTD: sometimes not the winner
        dotdFinishIndex: [1, 3, 7].includes(round) ? 1 : round === 4 ? 2 : 0,
        racedAt: cancelled ? undefined : c2Dates[i],
        cancelReason: cancelled ? 'Heavy rain — round postponed then cancelled' : undefined,
      }),
    );
  }

  // --- CHAMP_3: 5 races; ~50/50 → 3 completed + 2 planned; legend sub R1 (Michael → Red) ---
  built.push(
    mkChampionshipRace({
      key: 301,
      championshipId: CHAMP_3,
      trackId: T_USA,
      roundNumber: 1,
      status: 'completed',
      pointSystem: POINTS_HOMEBREW,
      scoringSystemId: SCORE_SYSTEM_2,
      finishOrder: fo(entriesChamp3, [
        CAR_GREEN,
        CAR_RED,
        CAR_SILVER,
        CAR_YELLOW,
        CAR_BLUE,
      ]),
      gridByFinishIndex: [2, 1, 4, 5, 3],
      substitute: { carId: CAR_RED, legendId: D_7 },
      racedAt: '2025-02-08T18:00:00.000Z',
    }),
    mkChampionshipRace({
      key: 302,
      championshipId: CHAMP_3,
      trackId: T_GBR,
      roundNumber: 2,
      status: 'completed',
      pointSystem: POINTS_HOMEBREW,
      scoringSystemId: SCORE_SYSTEM_2,
      finishOrder: fo(entriesChamp3, [
        CAR_SILVER,
        CAR_YELLOW,
        CAR_GREEN,
        CAR_BLUE,
        CAR_RED,
      ]),
      gridByFinishIndex: [1, 3, 2, 5, 4],
      dotdFinishIndex: 2,
      racedAt: '2025-04-12T18:00:00.000Z',
    }),
    mkChampionshipRace({
      key: 303,
      championshipId: CHAMP_3,
      trackId: T_ITA,
      roundNumber: 3,
      status: 'completed',
      pointSystem: POINTS_HOMEBREW,
      scoringSystemId: SCORE_SYSTEM_2,
      finishOrder: fo(entriesChamp3, [
        CAR_YELLOW,
        CAR_BLUE,
        CAR_RED,
        CAR_SILVER,
        CAR_GREEN,
      ]),
      gridByFinishIndex: [4, 5, 1, 2, 3],
      racedAt: '2025-06-21T18:00:00.000Z',
    }),
    mkChampionshipRace({
      key: 304,
      championshipId: CHAMP_3,
      trackId: T_FRA,
      roundNumber: 4,
      status: 'planned',
      pointSystem: POINTS_HOMEBREW,
      scoringSystemId: SCORE_SYSTEM_2,
      finishOrder: fo(entriesChamp3, [
        CAR_RED,
        CAR_BLUE,
        CAR_GREEN,
        CAR_YELLOW,
        CAR_SILVER,
      ]),
    }),
    mkChampionshipRace({
      key: 305,
      championshipId: CHAMP_3,
      trackId: T_USA,
      roundNumber: 5,
      status: 'planned',
      pointSystem: POINTS_HOMEBREW,
      scoringSystemId: SCORE_SYSTEM_2,
      finishOrder: fo(entriesChamp3, [
        CAR_SILVER,
        CAR_GREEN,
        CAR_BLUE,
        CAR_RED,
        CAR_YELLOW,
      ]),
    }),
  );

  // --- CHAMP_4: 5 races; ~80/20 → 4 completed + 1 planned; legend sub R3 (Michael → Red) ---
  built.push(
    mkChampionshipRace({
      key: 401,
      championshipId: CHAMP_4,
      trackId: T_ITA,
      roundNumber: 1,
      status: 'completed',
      pointSystem: POINTS_HOMEBREW,
      scoringSystemId: SCORE_SYSTEM_2,
      finishOrder: fo(entriesChamp4, [
        CAR_BLUE,
        CAR_RED,
        CAR_GREEN,
        CAR_YELLOW,
        CAR_SILVER,
        CAR_BLACK,
      ]),
      gridByFinishIndex: [2, 1, 3, 5, 4, 6],
      racedAt: '2025-01-18T18:00:00.000Z',
    }),
    mkChampionshipRace({
      key: 402,
      championshipId: CHAMP_4,
      trackId: T_FRA,
      roundNumber: 2,
      status: 'completed',
      pointSystem: POINTS_HOMEBREW,
      scoringSystemId: SCORE_SYSTEM_2,
      finishOrder: fo(entriesChamp4, [
        CAR_GREEN,
        CAR_YELLOW,
        CAR_BLUE,
        CAR_BLACK,
        CAR_RED,
        CAR_SILVER,
      ]),
      gridByFinishIndex: [1, 4, 2, 6, 3, 5],
      dotdFinishIndex: 1,
      racedAt: '2025-03-08T18:00:00.000Z',
    }),
    mkChampionshipRace({
      key: 403,
      championshipId: CHAMP_4,
      trackId: T_USA,
      roundNumber: 3,
      status: 'completed',
      pointSystem: POINTS_HOMEBREW,
      scoringSystemId: SCORE_SYSTEM_2,
      finishOrder: fo(entriesChamp4, [
        CAR_SILVER,
        CAR_BLACK,
        CAR_RED,
        CAR_BLUE,
        CAR_GREEN,
        CAR_YELLOW,
      ]),
      gridByFinishIndex: [3, 5, 1, 2, 4, 6],
      substitute: { carId: CAR_RED, legendId: D_7 },
      racedAt: '2025-05-17T18:00:00.000Z',
    }),
    mkChampionshipRace({
      key: 404,
      championshipId: CHAMP_4,
      trackId: T_GBR,
      roundNumber: 4,
      status: 'completed',
      pointSystem: POINTS_HOMEBREW,
      scoringSystemId: SCORE_SYSTEM_2,
      finishOrder: fo(entriesChamp4, [
        CAR_RED,
        CAR_BLUE,
        CAR_BLACK,
        CAR_SILVER,
        CAR_YELLOW,
        CAR_GREEN,
      ]),
      gridByFinishIndex: [1, 3, 4, 2, 6, 5],
      dotdFinishIndex: 3,
      racedAt: '2025-07-26T18:00:00.000Z',
    }),
    mkChampionshipRace({
      key: 405,
      championshipId: CHAMP_4,
      trackId: T_ITA,
      roundNumber: 5,
      status: 'planned',
      pointSystem: POINTS_HOMEBREW,
      scoringSystemId: SCORE_SYSTEM_2,
      finishOrder: fo(entriesChamp4, [
        CAR_YELLOW,
        CAR_GREEN,
        CAR_BLUE,
        CAR_RED,
        CAR_BLACK,
        CAR_SILVER,
      ]),
    }),
  );

  // --- Standalone races ---
  built.push(
    mkStandaloneRace({
      key: 901,
      trackId: T_USA,
      name: 'Friday Night Heat',
      abbreviation: 'FNH',
      finishOrder: [
        { driverId: D_2, carId: CAR_BLUE },
        { driverId: D_5, carId: CAR_BLACK },
        { driverId: D_3, carId: CAR_YELLOW },
        { driverId: D_1, carId: CAR_SILVER },
      ],
      numbers: {
        [CAR_BLUE]: { number: 33, abbreviation: 'MAX' },
        [CAR_BLACK]: { number: 81, abbreviation: 'OSC' },
        [CAR_YELLOW]: { number: 14, abbreviation: 'FER' },
        [CAR_SILVER]: { number: 44, abbreviation: 'LEW' },
      },
      gridByFinishIndex: [2, 4, 1, 3],
      dotdFinishIndex: 2,
      racedAt: '2024-12-01T19:00:00.000Z',
      scoringSystemId: SCORE_SYSTEM_2,
      pointSystem: POINTS_HOMEBREW,
    }),
    mkStandaloneRace({
      key: 902,
      trackId: T_GBR,
      name: 'Legends Invite',
      abbreviation: 'LGI',
      finishOrder: [
        { driverId: D_7, carId: CAR_RED },
        { driverId: D_1, carId: CAR_SILVER },
        { driverId: D_3, carId: CAR_GREEN },
        { driverId: D_6, carId: CAR_BLUE },
      ],
      numbers: {
        [CAR_RED]: { number: 1, abbreviation: 'MIC' },
        [CAR_SILVER]: { number: 44, abbreviation: 'LEW' },
        [CAR_GREEN]: { number: 14, abbreviation: 'FER' },
        [CAR_BLUE]: { number: 2, abbreviation: 'ALA' },
      },
      gridByFinishIndex: [1, 2, 4, 3],
      racedAt: '2025-01-05T16:00:00.000Z',
      scoringSystemId: SCORE_SYSTEM_1,
      pointSystem: POINTS_OFFICIAL,
    }),
    mkStandaloneRace({
      key: 903,
      trackId: T_FRA,
      name: 'Club Sprint',
      abbreviation: 'CSP',
      // Old Guard core (D2/D3/D4/D6) — counts for A_1
      finishOrder: [
        { driverId: D_2, carId: CAR_GREEN },
        { driverId: D_4, carId: CAR_RED },
        { driverId: D_3, carId: CAR_YELLOW },
        { driverId: D_6, carId: CAR_BLUE },
      ],
      numbers: {
        [CAR_GREEN]: { number: 33, abbreviation: 'MAX' },
        [CAR_RED]: { number: 16, abbreviation: 'CHA' },
        [CAR_YELLOW]: { number: 14, abbreviation: 'FER' },
        [CAR_BLUE]: { number: 2, abbreviation: 'ALA' },
      },
      gridByFinishIndex: [3, 1, 4, 2],
      racedAt: '2025-08-02T15:00:00.000Z',
      scoringSystemId: SCORE_SYSTEM_2,
      pointSystem: POINTS_HOMEBREW,
    }),
  );

  const races = built.map((b) => b.race);
  const results = built.flatMap((b) => b.results);

  // One award per badge definition (any driver / completed race).
  const completedRaceIds = races
    .filter((r) => r.status === 'completed')
    .map((r) => r.id);
  const badgeDefs = [
    'lead_foot',
    'vacuum_architect',
    'vacuum_magnet',
    'first_license',
    'limit_stretcher',
    'limit_runner',
    'russian_roulette',
    'spin_catastrophe',
    'spin_whisker',
    'pole_converter',
    'comeback_king',
    'clean_sweep',
    'showman',
  ] as const;
  const badgeDrivers = [
    D_1, D_2, D_3, D_4, D_5, D_6, D_7, D_1, D_2, D_3, D_4, D_5, D_6,
  ];
  const badgeAwards: BadgeAward[] = badgeDefs.map((badgeId, i) => {
    const month = String((i % 12) + 1).padStart(2, '0');
    return {
      id: pid(9, i + 1),
      badgeId,
      driverId: badgeDrivers[i],
      raceId: completedRaceIds[i % completedRaceIds.length],
      awardedAt: `2025-${month}-15T12:00:00.000Z`,
    };
  });

  return {
    associations: [
      { id: A_1, name: 'Old Guard' },
      { id: A_2, name: 'New Blood' },
    ],
    // Association race scope requires ALL members on the grid/results.
    // Old Guard = Heat Masters core (present in CHAMP_1–4 + Club Sprint).
    // New Blood = expanded grid trio (CHAMP_2/4 + Friday Night Heat).
    associationMembers: [
      { associationId: A_1, driverId: D_2 },
      { associationId: A_1, driverId: D_3 },
      { associationId: A_1, driverId: D_4 },
      { associationId: A_1, driverId: D_6 },
      { associationId: A_2, driverId: D_1 },
      { associationId: A_2, driverId: D_2 },
      { associationId: A_2, driverId: D_5 },
    ],
    scoringSystems: [
      {
        id: SCORE_SYSTEM_1,
        name: 'Heat Official',
        points: POINTS_OFFICIAL,
        bonusFastestLap: 0,
        bonusPole: 0,
        bonusDriverOfDay: 0,
        isBuiltin: true,
      },
      {
        id: SCORE_SYSTEM_2,
        name: 'Homebrew',
        points: POINTS_HOMEBREW,
        bonusFastestLap: 1,
        bonusPole: 1,
        bonusDriverOfDay: 1,
        isBuiltin: false,
      },
    ],
    garageUpgrades: [...GARAGE_UPGRADE_SEED],
    badgeDefinitions: [
      {
        id: 'lead_foot',
        name: 'Pedal to The Metal',
        description: 'Highest turn speed logged in the race.',
        metric: 'fastest_turn',
      },
      {
        id: 'vacuum_architect',
        name: 'Aero Wizard',
        description: 'Most slipstream overtakes.',
        metric: 'slipstream_overtakes',
      },
      {
        id: 'vacuum_magnet',
        name: 'Pace Setter',
        description: 'Most slipstream overtakes suffered.',
        metric: 'slipstream_suffered',
      },
      {
        id: 'first_license',
        name: 'Learner Permit',
        description: 'Most corners within the speed limit.',
        metric: 'corner_within_limit',
      },
      {
        id: 'limit_stretcher',
        name: 'On the Limit',
        description: 'Biggest overspeed without spinning.',
        metric: 'corner_overspeed_max_clean',
      },
      {
        id: 'limit_runner',
        name: 'Cold Blood Hot Engine',
        description: 'Most overspeed corners without spinning.',
        metric: 'corner_overspeed_count_clean',
      },
      {
        id: 'russian_roulette',
        name: 'Spin King',
        description: 'Most corner spins.',
        metric: 'corner_spins',
      },
      {
        id: 'spin_catastrophe',
        name: 'Catastrophe',
        description: 'Biggest overspeed that caused a spin.',
        metric: 'corner_spin_delta_max',
      },
      {
        id: 'spin_whisker',
        name: 'By a Whisker',
        description: 'Smallest overspeed that still caused a spin.',
        metric: 'corner_spin_delta_min',
      },
      {
        id: 'pole_converter',
        name: 'Pole Converter',
        description: 'Started on pole and won the race.',
        metric: 'pole_conversions',
      },
      {
        id: 'comeback_king',
        name: 'Comeback King',
        description: 'Biggest grid-to-finish position gain.',
        metric: 'positions_gained',
      },
      {
        id: 'clean_sweep',
        name: 'Hat-trick',
        description: 'Pole, win and Driver of the Day in the same race.',
        metric: 'clean_sweep',
      },
      {
        id: 'showman',
        name: 'Showman',
        description:
          'Most Driver of the Day awards within the current context (league, association, championship, or series).',
        metric: 'driver_of_the_day_career',
      },
    ],
    badgeAwards,
    cars: [
      {
        id: CAR_RED,
        name: 'Red Eagle',
        colorKey: '#EF1A2D',
        colorHex: '#EF1A2D',
      },
      {
        id: CAR_BLUE,
        name: 'Blue Bolt',
        colorKey: '#1868D8',
        colorHex: '#1868D8',
      },
      {
        id: CAR_GREEN,
        name: 'Green Machine',
        colorKey: '#00665E',
        colorHex: '#00665E',
      },
      {
        id: CAR_YELLOW,
        name: 'Yellow Lightning',
        colorKey: '#FFF500',
        colorHex: '#FFF500',
      },
      {
        id: CAR_SILVER,
        name: 'Silver Bullet',
        colorKey: '#C8CED4',
        colorHex: '#C8CED4',
      },
      {
        id: CAR_BLACK,
        name: 'Black Widow',
        colorKey: '#000000',
        colorHex: '#000000',
      },
    ],
    drivers: [
      {
        id: D_1,
        name: 'Lewis',
        isLegend: false,
        favoriteCarId: CAR_SILVER,
        favoriteAbbreviation: 'LEW',
        favoriteNumber: 44,
      },
      {
        id: D_2,
        name: 'Max',
        nickname: 'Mad Max',
        isLegend: false,
        favoriteCarId: CAR_GREEN,
        favoriteAbbreviation: 'MAX',
        favoriteNumber: 33,
      },
      {
        id: D_3,
        name: 'Fernando',
        nickname: 'Nando',
        isLegend: false,
        favoriteCarId: CAR_YELLOW,
        favoriteAbbreviation: 'FER',
        favoriteNumber: 14,
      },
      {
        id: D_4,
        name: 'Charles',
        isLegend: false,
        favoriteCarId: CAR_RED,
        favoriteAbbreviation: 'CHA',
        favoriteNumber: 16,
      },
      {
        id: D_5,
        name: 'Oscar',
        isLegend: false,
        favoriteCarId: CAR_BLACK,
        favoriteAbbreviation: 'OSC',
        favoriteNumber: 81,
      },
      {
        id: D_6,
        name: 'Alan',
        nickname: 'Teacher',
        isLegend: false,
        favoriteCarId: CAR_BLUE,
        favoriteAbbreviation: 'ALA',
        favoriteNumber: 2,
      },
      {
        id: D_7,
        nickname: 'Michael',
        name: 'Red Baron',
        isLegend: true,
        fixedCarId: CAR_RED,
      },
    ],
    tracks: [
      {
        id: T_USA,
        name: 'USA',
        country: 'US',
        lengthSpaces: 69,
        laps: 2,
        corners: TRACK_CORNERS[T_USA],
      },
      {
        id: T_GBR,
        name: 'Great Britain',
        country: 'GB',
        lengthSpaces: 63,
        laps: 2,
        corners: TRACK_CORNERS[T_GBR],
      },
      {
        id: T_ITA,
        name: 'Italy',
        country: 'IT',
        lengthSpaces: 54,
        laps: 3,
        corners: TRACK_CORNERS[T_ITA],
      },
      {
        id: T_FRA,
        name: 'France',
        country: 'FR',
        lengthSpaces: 68,
        laps: 2,
        corners: TRACK_CORNERS[T_FRA],
      },
    ],
    championships,
    championshipCars: {
      [CHAMP_1]: [CAR_RED, CAR_BLUE, CAR_GREEN, CAR_YELLOW],
      [CHAMP_2]: [CAR_RED, CAR_BLUE, CAR_GREEN, CAR_YELLOW, CAR_SILVER, CAR_BLACK],
      [CHAMP_3]: [CAR_RED, CAR_BLUE, CAR_GREEN, CAR_YELLOW, CAR_SILVER],
      [CHAMP_4]: [CAR_RED, CAR_BLUE, CAR_GREEN, CAR_YELLOW, CAR_SILVER, CAR_BLACK],
    },
    championshipEntries,
    races,
    results,
  };
}
