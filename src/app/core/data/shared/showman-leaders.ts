import { BadgeLeaderEntry, BadgeLeadersRow } from '../../models/domain.models';

export const SHOWMAN_BADGE_ID = 'showman';

/** Build Showman leaders from DOTD occurrences within a scoped driver set. */
export function aggregateShowmanLeaders(
  dotdDriverIds: readonly string[],
  eligibleDriverIds: readonly string[] | null,
  topN = 5
): BadgeLeadersRow {
  const eligible =
    eligibleDriverIds === null ? null : new Set(eligibleDriverIds);
  const counts = new Map<string, number>();
  for (const driverId of dotdDriverIds) {
    if (eligible && !eligible.has(driverId)) continue;
    counts.set(driverId, (counts.get(driverId) ?? 0) + 1);
  }
  const leaders: BadgeLeaderEntry[] = [...counts.entries()]
    .map(([driverId, count]) => ({ driverId, count }))
    .sort((a, b) => b.count - a.count || a.driverId.localeCompare(b.driverId))
    .slice(0, topN);
  return { badgeId: SHOWMAN_BADGE_ID, leaders };
}

/** Replace any existing Showman row and keep badge list sorted by id. */
export function mergeShowmanIntoLeaders(
  rows: BadgeLeadersRow[],
  showman: BadgeLeadersRow
): BadgeLeadersRow[] {
  const without = rows.filter((row) => row.badgeId !== SHOWMAN_BADGE_ID);
  if (!showman.leaders.length) {
    return without.sort((a, b) => a.badgeId.localeCompare(b.badgeId));
  }
  return [...without, showman].sort((a, b) =>
    a.badgeId.localeCompare(b.badgeId)
  );
}
