import {
  BadgeAward,
  BadgeDefinition,
  BadgeLeadersRow,
  ListBadgeLeadersRequest,
} from '../../../models/domain.models';
import { BadgesRepository } from '../../data-provider';
import { aggregateBadgeLeaders } from '../../shared/badge-evaluator';
import {
  filterRacesByAssociationPresence,
  raceDriverIdsFromSources,
} from '../../shared/association-race-scope';
import {
  SHOWMAN_BADGE_ID,
  aggregateShowmanLeaders,
  mergeShowmanIntoLeaders,
} from '../../shared/showman-leaders';
import { PreviewStore } from './preview-store';

export class PreviewBadgesRepo implements BadgesRepository {
  constructor(private readonly store: PreviewStore) {}

  async listDefinitions(): Promise<BadgeDefinition[]> {
    return [...this.store.snapshot().badgeDefinitions];
  }

  async listAwards(
    filters: {
      driverId?: string;
      raceId?: string;
      associationId?: string;
    } = {}
  ): Promise<BadgeAward[]> {
    const snap = this.store.snapshot();
    let awards = snap.badgeAwards.filter((a) => {
      if (a.badgeId === SHOWMAN_BADGE_ID) return false;
      if (filters.driverId && a.driverId !== filters.driverId) return false;
      if (filters.raceId && a.raceId !== filters.raceId) return false;
      return true;
    });
    if (filters.associationId) {
      const raceIds = new Set(this.associationQualifiedRaceIds(filters.associationId));
      awards = awards.filter((a) => a.raceId && raceIds.has(a.raceId));
    }
    return awards;
  }

  async listLeaders(
    request: ListBadgeLeadersRequest
  ): Promise<BadgeLeadersRow[]> {
    const snap = this.store.snapshot();
    const topN = request.topN ?? 5;
    let awards = snap.badgeAwards.filter((a) => a.badgeId !== SHOWMAN_BADGE_ID);
    const { raceIds, eligibleDriverIds } = this.scopeFilters(request);

    if (raceIds) {
      awards = awards.filter((a) => a.raceId && raceIds.has(a.raceId));
    }

    const dotdDriverIds = snap.results
      .filter(
        (r) =>
          r.driverOfTheDay &&
          (!raceIds || raceIds.has(r.raceId))
      )
      .map((r) => r.driverId);

    const showman = aggregateShowmanLeaders(
      dotdDriverIds,
      eligibleDriverIds,
      topN
    );
    return mergeShowmanIntoLeaders(
      aggregateBadgeLeaders(awards, topN),
      showman
    );
  }

  private scopeFilters(request: ListBadgeLeadersRequest): {
    raceIds: Set<string> | null;
    eligibleDriverIds: string[] | null;
  } {
    const snap = this.store.snapshot();

    if (request.scope === 'global') {
      return { raceIds: null, eligibleDriverIds: null };
    }

    if (request.scope === 'association') {
      if (!request.associationId) throw new Error('associationId required');
      const memberIds = snap.associationMembers
        .filter((row) => row.associationId === request.associationId)
        .map((row) => row.driverId);
      return {
        raceIds: new Set(this.associationQualifiedRaceIds(request.associationId)),
        eligibleDriverIds: memberIds,
      };
    }

    if (request.scope === 'championship') {
      if (!request.championshipId) throw new Error('championshipId required');
      const raceIds = new Set(
        snap.races
          .filter((r) => r.championshipId === request.championshipId)
          .map((r) => r.id)
      );
      const eligibleDriverIds = [
        ...new Set(
          snap.championshipEntries
            .filter((e) => e.championshipId === request.championshipId)
            .map((e) => e.driverId)
        ),
      ];
      return { raceIds, eligibleDriverIds };
    }

    if (!request.seriesId) throw new Error('seriesId required');
    const championshipIds = new Set(
      snap.championships
        .filter((c) => c.seriesId === request.seriesId)
        .map((c) => c.id)
    );
    const raceIds = new Set(
      snap.races
        .filter(
          (r) => r.championshipId && championshipIds.has(r.championshipId)
        )
        .map((r) => r.id)
    );
    const eligibleDriverIds = [
      ...new Set(
        snap.championshipEntries
          .filter((e) => championshipIds.has(e.championshipId))
          .map((e) => e.driverId)
      ),
    ];
    return { raceIds, eligibleDriverIds };
  }

  private associationQualifiedRaceIds(associationId: string): string[] {
    const snap = this.store.snapshot();
    const memberIds = snap.associationMembers
      .filter((row) => row.associationId === associationId)
      .map((row) => row.driverId);
    const completed = snap.races.filter((r) => r.status === 'completed');
    const driverIdsByRace = new Map<string, string[]>();
    for (const race of completed) {
      const resultIds = snap.results
        .filter((result) => result.raceId === race.id)
        .map((result) => result.driverId);
      driverIdsByRace.set(
        race.id,
        raceDriverIdsFromSources({
          resultDriverIds: resultIds,
          entryDriverIds: (race.entries ?? []).map((e) => e.driverId),
        })
      );
    }
    return filterRacesByAssociationPresence(
      completed,
      memberIds,
      driverIdsByRace
    ).map((race) => race.id);
  }
}
