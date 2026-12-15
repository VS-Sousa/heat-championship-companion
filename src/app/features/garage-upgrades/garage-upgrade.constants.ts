import {
  GarageUpgradeModifierTiming,
  GarageUpgradeSet,
  GarageUpgradeTier,
} from '../../core/models/domain.models';

export const GARAGE_SETS: GarageUpgradeSet[] = [
  'basegame',
  'heavy_rain',
  'tunnel_vision',
  'rocky_roads',
  'homebrew',
];

export const GARAGE_TIERS: GarageUpgradeTier[] = ['regular', 'advanced'];

export const MODIFIER_TYPES = [
  'heat',
  'scrap',
  'speed_limit',
  'cool_down',
  'slipstream_boost',
  'reduce_stress',
  'renew',
  'recover',
  'direct_play',
  'accelerate_plus',
  'plus_resolve',
] as const;

export const MODIFIER_TIMINGS: GarageUpgradeModifierTiming[] = [
  'reveal_and_move',
  'reaction',
  'discard_refill',
  'passive',
];