/** True when every association member appears among the race driver ids. Extra drivers are allowed. */
export function raceIncludesAllMembers(
  raceDriverIds: Iterable<string>,
  memberIds: readonly string[]
): boolean {
  if (memberIds.length === 0) return false;
  const present = new Set(raceDriverIds);
  return memberIds.every((id) => present.has(id));
}

/** Prefer result driver ids; fall back to grid entries when results are missing. */
export function raceDriverIdsFromSources(input: {
  resultDriverIds?: Iterable<string>;
  entryDriverIds?: Iterable<string>;
}): string[] {
  const fromResults = [...(input.resultDriverIds ?? [])];
  if (fromResults.length > 0) return fromResults;
  return [...(input.entryDriverIds ?? [])];
}

/** Completed races where all association members took part. */
export function filterRacesByAssociationPresence<
  T extends { id: string; status: string; entries?: Array<{ driverId: string }> },
>(
  races: readonly T[],
  memberIds: readonly string[],
  resultsByRace: ReadonlyMap<string, Iterable<string>>
): T[] {
  if (memberIds.length === 0) return [];
  return races.filter((race) => {
    if (race.status !== 'completed') return false;
    const drivers = raceDriverIdsFromSources({
      resultDriverIds: resultsByRace.get(race.id),
      entryDriverIds: (race.entries ?? []).map((e) => e.driverId),
    });
    return raceIncludesAllMembers(drivers, memberIds);
  });
}
