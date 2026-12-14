import { GarageUpgrade } from '../models/domain.models';
import { normalizeGarageUpgrade } from './normalize-garage-upgrade';
import seedJson from './garage-upgrades.seed.json';

export const GARAGE_UPGRADE_SEED: GarageUpgrade[] = (
  seedJson as Record<string, unknown>[]
).map((row) => normalizeGarageUpgrade(row));
