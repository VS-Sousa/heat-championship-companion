import {
  Association,
  BadgeAward,
  BadgeDefinition,
  Car,
  GarageUpgrade,
  ScoringSystem,
  Championship,
  ChampionshipEntry,
  Driver,
  Race,
  RaceResult,
  Track,
} from '../../../models/domain.models';
import { GARAGE_UPGRADE_SEED } from '../../garage-upgrades.seed';
import { normalizeGarageUpgrade } from '../../normalize-garage-upgrade';
import { createPreviewSeed } from './preview-seed';

export const PREVIEW_DB_KEY = 'heat_preview_db';

export interface PreviewDb {
  associations: Association[];
  associationMembers: Array<{ associationId: string; driverId: string }>;
  scoringSystems: ScoringSystem[];
  garageUpgrades: GarageUpgrade[];
  badgeDefinitions: BadgeDefinition[];
  badgeAwards: BadgeAward[];
  cars: Car[];
  drivers: Driver[];
  tracks: Track[];
  championships: Championship[];
  /** championshipId → allowed car ids */
  championshipCars: Record<string, string[]>;
  championshipEntries: ChampionshipEntry[];
  races: Race[];
  results: RaceResult[];
}

export class PreviewStore {
  private db: PreviewDb;

  constructor() {
    this.db = this.load() ?? createPreviewSeed();
    this.persist();
  }

  snapshot(): PreviewDb {
    return this.db;
  }

  reset(): void {
    this.db = createPreviewSeed();
    this.persist();
  }

  /** Replace entire collections (repos mutate then call save). */
  save(next: PreviewDb): void {
    this.db = next;
    this.persist();
  }

  update(mutator: (db: PreviewDb) => void): void {
    mutator(this.db);
    this.persist();
  }

  private load(): PreviewDb | null {
    try {
      const raw = localStorage.getItem(PREVIEW_DB_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as PreviewDb;
      if (
        !parsed?.cars ||
        !parsed?.drivers ||
        !parsed?.tracks ||
        !parsed?.championships ||
        !parsed?.races ||
        !parsed?.results
      ) {
        return null;
      }
      return {
        ...parsed,
        championshipCars: parsed.championshipCars ?? {},
        championshipEntries: parsed.championshipEntries ?? [],
        associations: parsed.associations ?? [],
        associationMembers: parsed.associationMembers ?? [],
        scoringSystems: parsed.scoringSystems ?? [],
        garageUpgrades: mergeGarageSeed(
          (parsed.garageUpgrades ?? []).map((u) =>
            normalizeGarageUpgrade(u as unknown as Record<string, unknown>),
          ),
        ),
        badgeDefinitions: ensureShowmanDefinition(parsed.badgeDefinitions ?? []),
        badgeAwards: parsed.badgeAwards ?? [],
      };
    } catch {
      return null;
    }
  }

  private persist(): void {
    try {
      localStorage.setItem(PREVIEW_DB_KEY, JSON.stringify(this.db));
    } catch {
      /* ignore quota */
    }
  }
}

export function newId(): string {
  return crypto.randomUUID();
}

function ensureShowmanDefinition(
  definitions: BadgeDefinition[]
): BadgeDefinition[] {
  if (definitions.some((d) => d.id === 'showman')) return definitions;
  return [
    ...definitions,
    {
      id: 'showman',
      name: 'Showman',
      description:
        'Most Driver of the Day awards within the current context (league, association, championship, or series).',
      metric: 'driver_of_the_day_career',
    },
  ];
}

/** Insert missing seed catalog cards without overwriting host edits. */
function mergeGarageSeed(existing: GarageUpgrade[]): GarageUpgrade[] {
  const byId = new Map(existing.map((u) => [u.id, u]));
  for (const seed of GARAGE_UPGRADE_SEED) {
    if (!byId.has(seed.id)) byId.set(seed.id, seed);
  }
  return [...byId.values()].sort(
    (a, b) => a.set.localeCompare(b.set) || a.name.localeCompare(b.name),
  );
}
