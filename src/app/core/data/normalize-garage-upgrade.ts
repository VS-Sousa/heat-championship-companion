import {
  GarageUpgrade,
  GarageUpgradeModifier,
  GarageUpgradeModifierTiming,
  GarageUpgradeSet,
  GarageUpgradeTier,
} from '../models/domain.models';

const SETS: GarageUpgradeSet[] = [
  'basegame',
  'heavy_rain',
  'tunnel_vision',
  'rocky_roads',
  'homebrew',
];

const TIERS: GarageUpgradeTier[] = ['regular', 'advanced'];

const TIMINGS: GarageUpgradeModifierTiming[] = [
  'reveal_and_move',
  'reaction',
  'discard_refill',
  'passive',
];

function asSet(value: unknown): GarageUpgradeSet {
  return SETS.includes(value as GarageUpgradeSet)
    ? (value as GarageUpgradeSet)
    : 'basegame';
}

function asTier(value: unknown): GarageUpgradeTier {
  return TIERS.includes(value as GarageUpgradeTier)
    ? (value as GarageUpgradeTier)
    : 'regular';
}

function asTiming(value: unknown): GarageUpgradeModifierTiming {
  return TIMINGS.includes(value as GarageUpgradeModifierTiming)
    ? (value as GarageUpgradeModifierTiming)
    : 'reaction';
}

function asNumberArray(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((n) => Number(n))
    .filter((n) => Number.isFinite(n));
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((t) => String(t).trim()).filter(Boolean);
}

function asModifiers(value: unknown): GarageUpgradeModifier[] {
  if (!Array.isArray(value)) return [];
  return value.map((raw) => {
    const m = (raw ?? {}) as Record<string, unknown>;
    const numeric =
      m['value'] === null || m['value'] === undefined || m['value'] === ''
        ? null
        : Number(m['value']);
    return {
      type: String(m['type'] ?? 'unknown'),
      required: Boolean(m['required']),
      timing: asTiming(m['timing']),
      value: Number.isFinite(numeric as number) ? (numeric as number) : null,
    };
  });
}

/** Normalize DB / seed / legacy localStorage shapes into GarageUpgrade. */
export function normalizeGarageUpgrade(
  raw: Record<string, unknown>,
): GarageUpgrade {
  const legacyText = String(
    raw['ruleText'] ??
      raw['rule_text'] ??
      raw['description'] ??
      raw['effect'] ??
      '',
  );
  const summary = String(raw['summary'] ?? legacyText);
  const speedSummaryRaw = raw['speedSummary'] ?? raw['speed_summary'];
  return {
    id: String(raw['id']),
    name: String(raw['name'] ?? ''),
    set: asSet(raw['set']),
    tier: asTier(raw['tier']),
    speedSummary:
      speedSummaryRaw === null || speedSummaryRaw === undefined
        ? null
        : String(speedSummaryRaw),
    speedOptions: asNumberArray(raw['speedOptions'] ?? raw['speed_options']),
    tags: asStringArray(raw['tags']),
    summary,
    ruleText: legacyText || summary,
    modifiers: asModifiers(raw['modifiers']),
  };
}

export function garageUpgradeToDbRow(
  input: Omit<GarageUpgrade, 'id'>,
): Record<string, unknown> {
  return {
    name: input.name,
    set: input.set,
    tier: input.tier,
    speed_summary: input.speedSummary ?? null,
    speed_options: input.speedOptions ?? [],
    tags: input.tags ?? [],
    summary: input.summary ?? '',
    rule_text: input.ruleText ?? '',
    modifiers: input.modifiers ?? [],
  };
}
