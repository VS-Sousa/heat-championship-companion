import {
  SHOWMAN_BADGE_ID,
  aggregateShowmanLeaders,
  mergeShowmanIntoLeaders,
} from './showman-leaders';

describe('aggregateShowmanLeaders', () => {
  it('counts DOTDs among eligible drivers only', () => {
    const row = aggregateShowmanLeaders(
      ['a', 'b', 'a', 'c', 'a'],
      ['a', 'b'],
      5
    );
    expect(row.badgeId).toBe(SHOWMAN_BADGE_ID);
    expect(row.leaders).toEqual([
      { driverId: 'a', count: 3 },
      { driverId: 'b', count: 1 },
    ]);
  });

  it('allows all drivers when eligible is null', () => {
    const row = aggregateShowmanLeaders(['x', 'y', 'x'], null, 1);
    expect(row.leaders).toEqual([{ driverId: 'x', count: 2 }]);
  });
});

describe('mergeShowmanIntoLeaders', () => {
  it('inserts showman and drops empty showman', () => {
    const base = [
      { badgeId: 'comeback_king', leaders: [{ driverId: 'a', count: 1 }] },
    ];
    expect(
      mergeShowmanIntoLeaders(base, {
        badgeId: SHOWMAN_BADGE_ID,
        leaders: [{ driverId: 'b', count: 4 }],
      })
    ).toEqual([
      { badgeId: 'comeback_king', leaders: [{ driverId: 'a', count: 1 }] },
      { badgeId: SHOWMAN_BADGE_ID, leaders: [{ driverId: 'b', count: 4 }] },
    ]);
    expect(
      mergeShowmanIntoLeaders(
        [
          ...base,
          { badgeId: SHOWMAN_BADGE_ID, leaders: [{ driverId: 'z', count: 9 }] },
        ],
        { badgeId: SHOWMAN_BADGE_ID, leaders: [] }
      )
    ).toEqual(base);
  });
});
