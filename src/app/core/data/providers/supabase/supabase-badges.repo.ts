import {
  BadgeAward,
  BadgeDefinition,
  BadgeLeadersRow,
  ListBadgeLeadersRequest,
} from '../../../models/domain.models';
import { mapBadgeAward, mapBadgeDefinition, mapRace } from '../../../services/mappers';
import { SupabaseService } from '../../../services/supabase.service';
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
    const { data, error } = await query.order('awarded_at', {
      ascending: false,
    });
    if (error) throw new Error(error.message);
    let awards = (data ?? [])
      .map((row) => mapBadgeAward(row as Record<string, unknown>))
      .filter((a) => a.badgeId !== SHOWMAN_BADGE_ID);
    if (filters.associationId) {
      const raceIds = new Set(
        await this.associationQualifiedRaceIds(filters.associationId)
      );
      awards = awards.filter((a) => a.raceId && raceIds.has(a.raceId));
    }
    return awards;
  }

  async listLeaders(
    request: ListBadgeLeadersRequest
  ): Promise<BadgeLeadersRow[]> {
    const topN = request.topN ?? 5;
    const { raceIds, eligibleDriverIds } = await this.scopeFilters(request);
    const awardRows = await this.loadAwardPairs(raceIds);
    const dotdDriverIds = await this.loadDotdDriverIds(raceIds);
    const showman = aggregateShowmanLeaders(
      dotdDriverIds,
      eligibleDriverIds,
      topN
    );
    return mergeShowmanIntoLeaders(
      aggregateBadgeLeaders(awardRows, topN),
      showman
    );
  }

  private async scopeFilters(request: ListBadgeLeadersRequest): Promise<{
    raceIds: string[] | null;
    eligibleDriverIds: string[] | null;
  }> {
    const client = this.supabase.getClient();

    if (request.scope === 'global') {
      return { raceIds: null, eligibleDriverIds: null };
    }

    if (request.scope === 'association') {
      if (!request.associationId) throw new Error('associationId required');
      const [{ data: members, error: memberError }, raceIds] = await Promise.all([
        client
          .from('association_members')
          .select('driver_id')
          .eq('association_id', request.associationId),
        this.associationQualifiedRaceIds(request.associationId),
      ]);
      if (memberError) throw new Error(memberError.message);
      return {
        raceIds,
        eligibleDriverIds: (members ?? []).map((row) => String(row.driver_id)),
      };
    }

    if (request.scope === 'championship') {
      if (!request.championshipId) throw new Error('championshipId required');
      const [{ data: races, error: raceError }, { data: entries, error: entryError }] =
        await Promise.all([
          client
            .from('races')
            .select('id')
            .eq('championship_id', request.championshipId),
          client
            .from('championship_entries')
            .select('driver_id')
            .eq('championship_id', request.championshipId),
        ]);
      if (raceError) throw new Error(raceError.message);
      if (entryError) throw new Error(entryError.message);
      return {
        raceIds: (races ?? []).map((r) => String(r.id)),
        eligibleDriverIds: [
          ...new Set((entries ?? []).map((e) => String(e.driver_id))),
        ],
      };
    }

    if (!request.seriesId) throw new Error('seriesId required');
    const { data: championships, error: champError } = await client
      .from('championships')
      .select('id')
      .eq('series_id', request.seriesId);
    if (champError) throw new Error(champError.message);
    const championshipIds = (championships ?? []).map((c) => String(c.id));
    if (!championshipIds.length) {
      return { raceIds: [], eligibleDriverIds: [] };
    }
    const [{ data: races, error: raceError }, { data: entries, error: entryError }] =
      await Promise.all([
        client.from('races').select('id').in('championship_id', championshipIds),
        client
          .from('championship_entries')
          .select('driver_id')
          .in('championship_id', championshipIds),
      ]);
    if (raceError) throw new Error(raceError.message);
    if (entryError) throw new Error(entryError.message);
    return {
      raceIds: (races ?? []).map((r) => String(r.id)),
      eligibleDriverIds: [
        ...new Set((entries ?? []).map((e) => String(e.driver_id))),
      ],
    };
  }

  private async loadAwardPairs(
    raceIds: string[] | null
  ): Promise<{ badgeId: string; driverId: string }[]> {
    if (raceIds && raceIds.length === 0) return [];
    let query = this.supabase
      .getClient()
      .from('badge_awards')
      .select('badge_id, driver_id')
      .neq('badge_id', SHOWMAN_BADGE_ID);
    if (raceIds) query = query.in('race_id', raceIds);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data ?? []).map((r) => ({
      badgeId: String(r.badge_id),
      driverId: String(r.driver_id),
    }));
  }

  private async loadDotdDriverIds(raceIds: string[] | null): Promise<string[]> {
    if (raceIds && raceIds.length === 0) return [];
    let query = this.supabase
      .getClient()
      .from('race_results')
      .select('driver_id')
      .eq('driver_of_the_day', true);
    if (raceIds) query = query.in('race_id', raceIds);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data ?? []).map((r) => String(r.driver_id));
  }

  private async associationQualifiedRaceIds(
    associationId: string
  ): Promise<string[]> {
    const client = this.supabase.getClient();
    const [{ data: memberRows, error: memberError }, { data: raceRows, error: raceError }] =
      await Promise.all([
        client
          .from('association_members')
          .select('driver_id')
          .eq('association_id', associationId),
        client.from('races').select('*').eq('status', 'completed'),
      ]);
    if (memberError) throw new Error(memberError.message);
    if (raceError) throw new Error(raceError.message);
    const memberIds = (memberRows ?? []).map((row) => String(row.driver_id));
    const races = (raceRows ?? []).map((row) =>
      mapRace(row as Record<string, unknown>)
    );
    const allRaceIds = races.map((race) => race.id);
    const { data: resultRows, error: resultError } = allRaceIds.length
      ? await client
          .from('race_results')
          .select('race_id,driver_id')
          .in('race_id', allRaceIds)
      : { data: [], error: null };
    if (resultError) throw new Error(resultError.message);
    const resultsByRace = new Map<string, string[]>();
    for (const row of resultRows ?? []) {
      const raceId = String(row.race_id);
      const list = resultsByRace.get(raceId) ?? [];
      list.push(String(row.driver_id));
      resultsByRace.set(raceId, list);
    }
    const driverIdsByRace = new Map<string, string[]>();
    for (const race of races) {
      driverIdsByRace.set(
        race.id,
        raceDriverIdsFromSources({
          resultDriverIds: resultsByRace.get(race.id),
          entryDriverIds: (race.entries ?? []).map((e) => e.driverId),
        })
      );
    }
    return filterRacesByAssociationPresence(
      races,
      memberIds,
      driverIdsByRace
    ).map((race) => race.id);
  }
}
