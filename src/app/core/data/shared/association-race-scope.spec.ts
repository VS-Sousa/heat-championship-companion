import {
  raceDriverIdsFromSources,
  raceIncludesAllMembers,
} from './association-race-scope';

describe('association-race-scope', () => {
  it('requires all members present and allows extras', () => {
    expect(raceIncludesAllMembers(['a', 'b', 'c'], ['a', 'b'])).toBe(true);
    expect(raceIncludesAllMembers(['a', 'b'], ['a', 'b', 'c'])).toBe(false);
    expect(raceIncludesAllMembers(['a'], [])).toBe(false);
  });

  it('prefers results over entries', () => {
    expect(
      raceDriverIdsFromSources({
        resultDriverIds: ['r1'],
        entryDriverIds: ['e1', 'e2'],
      })
    ).toEqual(['r1']);
    expect(
      raceDriverIdsFromSources({
        entryDriverIds: ['e1', 'e2'],
      })
    ).toEqual(['e1', 'e2']);
  });
});
