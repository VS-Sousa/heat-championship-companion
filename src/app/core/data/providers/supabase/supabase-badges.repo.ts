import {
  BadgeAward,
  BadgeDefinition,
  BadgeLeadersRow,
  ListBadgeLeadersRequest,
} from '../../../models/domain.models';
import { mapBadgeAward, mapBadgeDefinition } from '../../../services/mappers';
import { SupabaseService } from '../../../services/supabase.service';
import { BadgesRepository } from '../../data-provider';
import { aggregateBadgeLeaders } from '../../shared/badge-evaluator';

export class SupabaseBadgesRepo implements BadgesRepository {
  constructor(private readonly supabase: SupabaseService) {}

  async listDefinitions(): Promise<BadgeDefinition[]> {
    const { data, error } = await this.supabase
      .getClient()
      .from('badge_definitions')
      .select('*')
      .order('name');
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) =>
      mapBadgeDefinition(row as Record<string, unknown>)
    );
  }

  async listAwards(
    filters: {
      driverId?: string;
      raceId?: string;
      associationId?: string;
    } = {}
  ): Promise<BadgeAward[]> {
    let query = this.supabase.getClient().from('badge_awards').select('*');
    if (filters.driverId) query = query.eq('driver_id', filters.driverId);
    if (filters.raceId) query = query.eq('race_id', filters.raceId);
    if (filters.associationId) {
      query = query.eq('association_id', filters.associationId);
    }
    const { data, error } = await query.order('awarded_at', {
      ascending: false,
    });
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) =>
      mapBadgeAward(row as Record<string, unknown>)
    );
  }

  async listLeaders(
    request: ListBadgeLeadersRequest
  ): Promise<BadgeLeadersRow[]> {
    const topN = request.topN ?? 5;
    const client = this.supabase.getClient();

    if (request.scope === 'global') {
      const { data, error } = await client
        .from('badge_awards')
        .select('badge_id, driver_id');
      if (error) throw new Error(error.message);
      return aggregateBadgeLeaders(
        (data ?? []).map((r) => ({
          badgeId: String(r.badge_id),
          driverId: String(r.driver_id),
        })),
        topN
      );
    }

    if (request.scope === 'association') {
      if (!request.associationId) {
        throw new Error('associationId required');
      }
      const { data, error } = await client
        .from('badge_awards')
        .select('badge_id, driver_id')
        .eq('association_id', request.associationId);
      if (error) throw new Error(error.message);
      return aggregateBadgeLeaders(
        (data ?? []).map((r) => ({
          badgeId: String(r.badge_id),
          driverId: String(r.driver_id),
        })),
        topN
      );
    }

    if (request.scope === 'championship') {
      if (!request.championshipId) {
        throw new Error('championshipId required');
      }
      const { data: races, error: raceError } = await client
        .from('races')
        .select('id')
        .eq('championship_id', request.championshipId);
      if (raceError) throw new Error(raceError.message);
      const raceIds = (races ?? []).map((r) => String(r.id));
      if (!raceIds.length) return [];
      const { data, error } = await client
        .from('badge_awards')
        .select('badge_id, driver_id')
        .in('race_id', raceIds);
      if (error) throw new Error(error.message);
      return aggregateBadgeLeaders(
        (data ?? []).map((r) => ({
          badgeId: String(r.badge_id),
          driverId: String(r.driver_id),
        })),
        topN
      );
    }

    if (!request.seriesId) {
      throw new Error('seriesId required');
    }
    const { data: championships, error: champError } = await client
      .from('championships')
      .select('id')
      .eq('series_id', request.seriesId);
    if (champError) throw new Error(champError.message);
    const championshipIds = (championships ?? []).map((c) => String(c.id));
    if (!championshipIds.length) return [];
    const { data: races, error: raceError } = await client
      .from('races')
      .select('id')
      .in('championship_id', championshipIds);
    if (raceError) throw new Error(raceError.message);
    const raceIds = (races ?? []).map((r) => String(r.id));
    if (!raceIds.length) return [];
    const { data, error } = await client
      .from('badge_awards')
      .select('badge_id, driver_id')
      .in('race_id', raceIds);
    if (error) throw new Error(error.message);
    return aggregateBadgeLeaders(
      (data ?? []).map((r) => ({
        badgeId: String(r.badge_id),
        driverId: String(r.driver_id),
      })),
      topN
    );
  }
}
