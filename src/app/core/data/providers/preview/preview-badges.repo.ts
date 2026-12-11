import {
  BadgeAward,
  BadgeDefinition,
  BadgeLeadersRow,
  ListBadgeLeadersRequest,
} from '../../../models/domain.models';
import { BadgesRepository } from '../../data-provider';
import { aggregateBadgeLeaders } from '../../shared/badge-evaluator';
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
    return this.store.snapshot().badgeAwards.filter((a) => {
      if (filters.driverId && a.driverId !== filters.driverId) return false;
      if (filters.raceId && a.raceId !== filters.raceId) return false;
      if (filters.associationId && a.associationId !== filters.associationId) {
        return false;
      }
      return true;
    });
  }

  async listLeaders(
    request: ListBadgeLeadersRequest
  ): Promise<BadgeLeadersRow[]> {
    const snap = this.store.snapshot();
    const topN = request.topN ?? 5;
    let awards = snap.badgeAwards;

    if (request.scope === 'association') {
      awards = awards.filter((a) => a.associationId === request.associationId);
    } else if (request.scope === 'championship') {
      const raceIds = new Set(
        snap.races
          .filter((r) => r.championshipId === request.championshipId)
          .map((r) => r.id)
      );
      awards = awards.filter((a) => a.raceId && raceIds.has(a.raceId));
    } else if (request.scope === 'series') {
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
      awards = awards.filter((a) => a.raceId && raceIds.has(a.raceId));
    }

    return aggregateBadgeLeaders(awards, topN);
  }
}
