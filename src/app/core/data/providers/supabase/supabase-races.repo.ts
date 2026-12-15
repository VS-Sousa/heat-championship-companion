import {
  AssociationCarUsageRow,
  BreakdownStatRow,
  CarStatRow,
  CompletePlannedRaceRequest,
  CompletePostRaceRequest,
  DriverStatRow,
  HeadToHeadRow,
  LogStandaloneRaceRequest,
  Race,
  RaceResult,
  SavePreRaceRequest,
  SaveTelemetryRequest,
  ResultHistoryRow,
  TelemetryEvent,
  TrackCornerSpinRow,
  TrackDriverHistoryRow,
  TrackCarHistoryRow,
} from '../../../models/domain.models';
import { mapRace, mapRaceResult } from '../../../services/mappers';
import { SupabaseService } from '../../../services/supabase.service';
import { formatDriverName } from '../../../utils/driver-display';
import { DataProvider, RacesRepository } from '../../data-provider';
import {
  pointsForPosition as calculatePointsForPosition,
  validateResults as validateRaceResults,
} from '../../shared/race-rules';
import { evaluateRaceBadges } from '../../shared/badge-evaluator';
import {
  filterRacesByAssociationPresence,
  raceDriverIdsFromSources,
} from '../../shared/association-race-scope';
import {
  fallbackDriverIdentity,
  loadLatestDriverIdentities,
} from './supabase-driver-identity';

export class SupabaseRacesRepo implements RacesRepository {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly provider: DataProvider
  ) {}

  async listRecent(limit = 10): Promise<Race[]> {
    const { data, error } = await this.supabase
      .getClient()
      .from('races')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => mapRace(row as Record<string, unknown>));
  }

  async listHistory(): Promise<Race[]> {
    const { data, error } = await this.supabase
      .getClient()
      .from('races')
      .select('*')
      .eq('status', 'completed')
      .order('raced_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => mapRace(row as Record<string, unknown>));
  }

  async getRace(id: string): Promise<Race | null> {
    const { data, error } = await this.supabase
      .getClient()
      .from('races')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? mapRace(data as Record<string, unknown>) : null;
  }

  async listResultsByRace(raceId: string): Promise<RaceResult[]> {
    const { data, error } = await this.supabase
      .getClient()
      .from('race_results')
      .select('*')
      .eq('race_id', raceId)
      .order('position');
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) =>
      mapRaceResult(row as Record<string, unknown>)
    );
  }

  async completePlannedRace(
    request: CompletePlannedRaceRequest
  ): Promise<Race> {
    this.validateResults(request.results);
    const client = this.supabase.getClient();

    const { data: raceRaw, error: raceError } = await client
      .from('races')
      .update({
        track_id: request.trackId,
        weather_condition: request.weatherCondition ?? null,
        track_condition: request.trackCondition ?? null,
        raced_at: request.racedAt,
        status: 'completed',
      })
      .eq('id', request.raceId)
      .eq('status', 'planned')
      .select('*')
      .single();
    if (raceError) throw new Error(raceError.message);

    const race = mapRace(raceRaw as Record<string, unknown>);
    await this.insertResults(race.id, request.results);
    return race;
  }

  async logStandaloneRace(request: LogStandaloneRaceRequest): Promise<Race> {
    this.validateResults(request.results);
    const client = this.supabase.getClient();

    const { data: raceRaw, error: raceError } = await client
      .from('races')
      .insert({
        championship_id: null,
        track_id: request.trackId,
        race_type: 'standalone',
        status: 'completed',
        weather_condition: request.weatherCondition ?? null,
        track_condition: request.trackCondition ?? null,
        raced_at: request.racedAt,
      })
      .select('*')
      .single();
    if (raceError) throw new Error(raceError.message);

    const race = mapRace(raceRaw as Record<string, unknown>);
    try {
      await this.insertResults(race.id, request.results);
    } catch (err) {
      await client.from('races').delete().eq('id', race.id);
      throw err;
    }
    return race;
  }

  async cancelRace(raceId: string, reason?: string): Promise<Race> {
    const client = this.supabase.getClient();
    const existing = await this.getRace(raceId);
    if (!existing) throw new Error('Race not found.');
    if (existing.status === 'completed') {
      throw new Error('Completed races cannot be cancelled; delete them instead.');
    }
    if (existing.status === 'cancelled') {
      throw new Error('Race is already cancelled.');
    }
    await client.from('race_results').delete().eq('race_id', raceId);
    await client.from('badge_awards').delete().eq('race_id', raceId);
    const { data, error } = await client
      .from('races')
      .update({
        status: 'cancelled',
        cancel_reason: reason?.trim() ? reason.trim() : null,
      })
      .eq('id', raceId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapRace(data as Record<string, unknown>);
  }

  async deleteRace(raceId: string): Promise<void> {
    const { error } = await this.supabase
      .getClient()
      .from('races')
      .delete()
      .eq('id', raceId);
    if (error) throw new Error(error.message);
  }

  async savePreRace(request: SavePreRaceRequest): Promise<Race> {
    const row = {
      championship_id: request.championshipId ?? null,
      track_id: request.trackId, name: request.name, abbreviation: request.abbreviation,
      scoring_system_id: request.scoringSystemId ?? null, reverse_direction: request.reverseDirection,
      weather_condition: request.weatherCondition ?? null, track_condition: request.trackCondition ?? null,
      raced_at: request.racedAt ?? null, entries: request.entries, status: 'pre_race', stage: 'pre_race',
      race_type: request.championshipId ? 'championship' : 'standalone',
    };
    if (request.championshipId && !request.raceId) {
      throw new Error('A planned race is required for championship races.');
    }
    const table = this.supabase.getClient().from('races');
    let query;
    if (request.raceId) {
      let update = table.update(row).eq('id', request.raceId).in('status', ['planned', 'pre_race']);
      if (request.championshipId) update = update.eq('championship_id', request.championshipId);
      query = update;
    } else {
      query = table.insert(row);
    }
    const { data, error } = await query.select('*').single();
    if (error) throw new Error(error.message);
    return mapRace(data as Record<string, unknown>);
  }

  async updateRaceSetup(request: SavePreRaceRequest): Promise<Race> {
    if (!request.raceId) throw new Error('Race id is required.');
    const client = this.supabase.getClient();
    const existing = await this.getRace(request.raceId);
    if (!existing) throw new Error('Race not found.');
    const isCompleted = existing.status === 'completed';
    const toPreRace =
      existing.status === 'planned' || existing.status === 'pre_race';
    const row = {
      championship_id: request.championshipId ?? existing.championshipId ?? null,
      track_id: request.trackId,
      name: request.name,
      abbreviation: request.abbreviation,
      scoring_system_id: request.scoringSystemId ?? null,
      reverse_direction: request.reverseDirection,
      weather_condition: request.weatherCondition ?? null,
      track_condition: request.trackCondition ?? null,
      raced_at: request.racedAt ?? null,
      entries: request.entries,
      ...(isCompleted
        ? { status: 'completed', stage: 'post_race' }
        : toPreRace
          ? { status: 'pre_race', stage: 'pre_race' }
          : {}),
    };
    const { data, error } = await client
      .from('races')
      .update(row)
      .eq('id', request.raceId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapRace(data as Record<string, unknown>);
  }

  async startLive(raceId: string): Promise<Race> { return this.setStage(raceId, 'in_race'); }
  async saveTelemetry(request: SaveTelemetryRequest): Promise<Race> {
    const { data, error } = await this.supabase.getClient().from('races').update({ telemetry: request.telemetry }).eq('id', request.raceId).select('*').single();
    if (error) throw new Error(error.message); return mapRace(data as Record<string, unknown>);
  }
  async openPodium(raceId: string): Promise<Race> { return this.setStage(raceId, 'post_race'); }
  async completePostRace(request: CompletePostRaceRequest): Promise<Race> {
    this.validateResults(request.results);
    const client = this.supabase.getClient();
    const current = await this.getRace(request.raceId); if (!current) throw new Error('Race not found.');
    await client.from('race_results').delete().eq('race_id', request.raceId);
    await this.insertResults(request.raceId, request.results);
    const awards = evaluateRaceBadges({ raceId: request.raceId, telemetry: current.telemetry ?? [], results: request.results, newId: () => crypto.randomUUID() });
    await client.from('badge_awards').delete().eq('race_id', request.raceId);
    if (awards.length) {
      const { error } = await client.from('badge_awards').insert(awards.map((x) => ({ id: x.id, badge_id: x.badgeId, driver_id: x.driverId, race_id: x.raceId, awarded_at: x.awardedAt })));
      if (error) throw new Error(error.message);
    }
    const { data, error } = await client.from('races').update({ status: 'completed', stage: 'post_race' }).eq('id', request.raceId).select('*').single();
    if (error) throw new Error(error.message); return mapRace(data as Record<string, unknown>);
  }
  private async setStage(raceId: string, stage: 'in_race' | 'post_race'): Promise<Race> {
    const { data, error } = await this.supabase.getClient().from('races').update({ status: stage, stage }).eq('id', raceId).select('*').single();
    if (error) throw new Error(error.message); return mapRace(data as Record<string, unknown>);
  }

  async getDriverStats(): Promise<DriverStatRow[]> {
    const [drivers, completedRaceIds, results, identities] = await Promise.all([
      this.provider.drivers.list(),
      this.listCompletedRaceIds(),
      this.listAllResults(),
      loadLatestDriverIdentities(this.supabase),
    ]);
    const completed = new Set(completedRaceIds);

    return drivers
      .map((driver) => {
        const owned = results.filter(
          (r) => r.driverId === driver.id && completed.has(r.raceId)
        );
        const avgFinish =
          owned.length > 0
            ? owned.reduce((sum, r) => sum + r.position, 0) / owned.length
            : null;
        const identity =
          identities.get(driver.id) ?? fallbackDriverIdentity(driver.name);

        return {
          driverId: driver.id,
          driverName: formatDriverName(driver),
          nickname: driver.nickname,
          abbreviation: identity.abbreviation,
          number: identity.number,
          isLegend: driver.isLegend,
          races: owned.length,
          wins: owned.filter((r) => r.position === 1).length,
          podiums: owned.filter((r) => r.position <= 3).length,
          points: owned.reduce((sum, r) => sum + r.pointsAwarded, 0),
          avgFinish,
        };
      })
      .sort(
        (a, b) =>
          b.points - a.points || b.wins - a.wins || b.podiums - a.podiums
      );
  }

  async getCarStats(): Promise<CarStatRow[]> {
    const [cars, completedRaceIds, results] = await Promise.all([
      this.provider.cars.list(),
      this.listCompletedRaceIds(),
      this.listAllResults(),
    ]);
    const completed = new Set(completedRaceIds);

    return cars
      .map((car) => {
        const owned = results.filter(
          (r) => r.carId === car.id && completed.has(r.raceId)
        );
        return {
          carId: car.id,
          carName: car.name,
          colorHex: car.colorHex,
          races: owned.length,
          wins: owned.filter((r) => r.position === 1).length,
          podiums: owned.filter((r) => r.position <= 3).length,
        };
      })
      .sort((a, b) => b.wins - a.wins || b.races - a.races);
  }

  async getDriverResultHistory(driverId: string): Promise<ResultHistoryRow[]> {
    return this.buildHistory({ driverId });
  }

  async getCarResultHistory(carId: string): Promise<ResultHistoryRow[]> {
    return this.buildHistory({ carId });
  }

  async getDriverBreakdownByCar(driverId: string): Promise<BreakdownStatRow[]> {
    const history = await this.getDriverResultHistory(driverId);
    return this.breakdown(history, (row) => ({
      id: row.carId,
      label: row.carName,
      colorHex: row.carColorHex,
    }));
  }

  async getDriverBreakdownByTrack(
    driverId: string
  ): Promise<BreakdownStatRow[]> {
    const history = await this.getDriverResultHistory(driverId);
    return this.breakdown(history, (row) => ({
      id: row.trackId ?? 'unknown',
      label: row.trackName ?? '—',
    }));
  }

  async getCarBreakdownByDriver(carId: string): Promise<BreakdownStatRow[]> {
    const history = await this.getCarResultHistory(carId);
    return this.breakdown(history, (row) => ({
      id: row.driverId,
      label: row.driverName,
    }));
  }

  async getCarBreakdownByTrack(carId: string): Promise<BreakdownStatRow[]> {
    const history = await this.getCarResultHistory(carId);
    return this.breakdown(history, (row) => ({
      id: row.trackId ?? 'unknown',
      label: row.trackName ?? '—',
    }));
  }

  async getTrackDriverHistory(trackId: string): Promise<TrackDriverHistoryRow[]> {
    const history = (await this.buildHistory({ trackId })).filter(
      (row) => row.trackId === trackId
    );
    const byDriver = new Map<string, TrackDriverHistoryRow>();
    for (const row of history) {
      const current = byDriver.get(row.driverId) ?? {
        driverId: row.driverId,
        driverName: row.driverName,
        races: 0,
        wins: 0,
        podiums: 0,
        avgFinish: null,
        bestFinish: null,
      };
      current.races += 1;
      if (row.position === 1) current.wins += 1;
      if (row.position <= 3) current.podiums += 1;
      current.bestFinish =
        current.bestFinish === null
          ? row.position
          : Math.min(current.bestFinish, row.position);
      byDriver.set(row.driverId, current);
    }

    return [...byDriver.values()]
      .map((row) => {
        const finishes = history.filter((h) => h.driverId === row.driverId);
        return {
          ...row,
          avgFinish:
            finishes.length > 0
              ? finishes.reduce((s, h) => s + h.position, 0) / finishes.length
              : null,
        };
      })
      .sort((a, b) => b.wins - a.wins || b.races - a.races);
  }

  async getTrackCarHistory(trackId: string): Promise<TrackCarHistoryRow[]> {
    const history = (await this.buildHistory({ trackId })).filter(
      (row) => row.trackId === trackId
    );
    const byCar = new Map<string, TrackCarHistoryRow>();
    for (const row of history) {
      const current = byCar.get(row.carId) ?? {
        carId: row.carId,
        carName: row.carName,
        colorHex: row.carColorHex,
        races: 0,
        wins: 0,
        podiums: 0,
        avgFinish: null,
        bestFinish: null,
      };
      current.races += 1;
      if (row.position === 1) current.wins += 1;
      if (row.position <= 3) current.podiums += 1;
      current.bestFinish =
        current.bestFinish === null
          ? row.position
          : Math.min(current.bestFinish, row.position);
      byCar.set(row.carId, current);
    }

    return [...byCar.values()]
      .map((row) => {
        const finishes = history.filter((h) => h.carId === row.carId);
        return {
          ...row,
          avgFinish:
            finishes.length > 0
              ? finishes.reduce((s, h) => s + h.position, 0) / finishes.length
              : null,
        };
      })
      .sort((a, b) => b.wins - a.wins || b.races - a.races);
  }

  async getTrackCornerSpins(trackId: string): Promise<TrackCornerSpinRow[]> {
    const { data, error } = await this.supabase
      .getClient()
      .from('races')
      .select('telemetry')
      .eq('track_id', trackId)
      .eq('status', 'completed');
    if (error) throw new Error(error.message);
    const spins = new Map<number, number>();
    for (const row of data ?? []) {
      const events = Array.isArray(row.telemetry)
        ? (row.telemetry as TelemetryEvent[])
        : [];
      for (const event of events) {
        const isSpin =
          (event.type === 'corner_attempt' && event.outcome === 'spin') ||
          event.type === 'corner_spin';
        if (!isSpin || event.cornerOrder == null) continue;
        spins.set(
          event.cornerOrder,
          (spins.get(event.cornerOrder) ?? 0) + 1
        );
      }
    }
    return [...spins.entries()]
      .map(([order, count]) => ({ order, spins: count }))
      .sort((a, b) => a.order - b.order);
  }

  private async loadAssociationQualifiedRaces(
    associationId: string
  ): Promise<{
    memberIds: string[];
    races: Race[];
    resultsByRace: Map<string, Array<{ driverId: string; carId: string }>>;
  }> {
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
    const raceIds = races.map((race) => race.id);
    const { data: resultRows, error: resultError } = raceIds.length
      ? await client
          .from('race_results')
          .select('race_id,driver_id,car_id')
          .in('race_id', raceIds)
      : { data: [], error: null };
    if (resultError) throw new Error(resultError.message);
    const resultsByRace = new Map<
      string,
      Array<{ driverId: string; carId: string }>
    >();
    for (const row of resultRows ?? []) {
      const raceId = String(row.race_id);
      const list = resultsByRace.get(raceId) ?? [];
      list.push({
        driverId: String(row.driver_id),
        carId: String(row.car_id),
      });
      resultsByRace.set(raceId, list);
    }
    const driverIdsByRace = new Map<string, string[]>();
    for (const race of races) {
      driverIdsByRace.set(
        race.id,
        raceDriverIdsFromSources({
          resultDriverIds: (resultsByRace.get(race.id) ?? []).map(
            (r) => r.driverId
          ),
          entryDriverIds: (race.entries ?? []).map((e) => e.driverId),
        })
      );
    }
    const qualified = filterRacesByAssociationPresence(
      races,
      memberIds,
      driverIdsByRace
    );
    return { memberIds, races: qualified, resultsByRace };
  }

  async listByAssociation(associationId: string): Promise<Race[]> {
    const { races } = await this.loadAssociationQualifiedRaces(associationId);
    return [...races].sort((a, b) =>
      (b.racedAt ?? b.createdAt ?? '').localeCompare(
        a.racedAt ?? a.createdAt ?? ''
      )
    );
  }

  async getAssociationCarUsage(
    associationId: string
  ): Promise<AssociationCarUsageRow[]> {
    const { memberIds, races, resultsByRace } =
      await this.loadAssociationQualifiedRaces(associationId);
    const memberSet = new Set(memberIds);
    const [cars, drivers] = await Promise.all([
      this.provider.cars.list(),
      this.provider.drivers.list(),
    ]);
    const carById = new Map(cars.map((car) => [car.id, car]));
    const driverById = new Map(drivers.map((driver) => [driver.id, driver]));
    const uses = new Map<string, number>();
    const memberUsesByCar = new Map<string, Map<string, number>>();

    for (const race of races) {
      let rows = resultsByRace.get(race.id) ?? [];
      if (rows.length === 0 && race.entries?.length) {
        rows = race.entries.map((entry) => ({
          driverId: entry.driverId,
          carId: entry.carId,
        }));
      }
      for (const { driverId, carId } of rows) {
        if (!memberSet.has(driverId)) continue;
        uses.set(carId, (uses.get(carId) ?? 0) + 1);
        const byDriver = memberUsesByCar.get(carId) ?? new Map<string, number>();
        byDriver.set(driverId, (byDriver.get(driverId) ?? 0) + 1);
        memberUsesByCar.set(carId, byDriver);
      }
    }

    return [...uses.entries()]
      .map(([carId, count]) => {
        const car = carById.get(carId);
        const byDriver = memberUsesByCar.get(carId);
        let topDriverId = '';
        let topDriverUses = 0;
        if (byDriver) {
          for (const [driverId, driverUses] of byDriver) {
            if (driverUses > topDriverUses) {
              topDriverUses = driverUses;
              topDriverId = driverId;
              continue;
            }
            if (
              driverUses === topDriverUses &&
              topDriverUses > 0 &&
              driverId !== topDriverId
            ) {
              const current = driverById.get(topDriverId);
              const candidate = driverById.get(driverId);
              const currentName = current ? formatDriverName(current) : '';
              const candidateName = candidate
                ? formatDriverName(candidate)
                : '';
              if (candidateName.localeCompare(currentName) < 0) {
                topDriverId = driverId;
              }
            }
          }
        }
        const topDriver = topDriverId ? driverById.get(topDriverId) : undefined;
        return {
          carId,
          carName: car?.name ?? carId,
          colorHex: car?.colorHex ?? '#000000',
          uses: count,
          topDriverId,
          topDriverName: topDriver ? formatDriverName(topDriver) : '—',
          topDriverUses,
        };
      })
      .sort((a, b) => b.uses - a.uses);
  }

  async getDriverHeadToHead(driverId: string): Promise<HeadToHeadRow[]> {
    const completedIds = await this.listCompletedRaceIds();
    const results = (await this.listAllResults()).filter((r) =>
      completedIds.includes(r.raceId)
    );
    const drivers = await this.provider.drivers.list();
    const byRace = new Map<string, RaceResult[]>();
    for (const result of results) {
      const list = byRace.get(result.raceId) ?? [];
      list.push(result);
      byRace.set(result.raceId, list);
    }

    const h2h = new Map<string, HeadToHeadRow>();
    for (const raceResults of byRace.values()) {
      const me = raceResults.find((r) => r.driverId === driverId);
      if (!me) continue;
      for (const other of raceResults) {
        if (other.driverId === driverId) continue;
        const opponent = drivers.find((d) => d.id === other.driverId);
        if (!opponent) continue;
        const row = h2h.get(other.driverId) ?? {
          opponentId: other.driverId,
          opponentName: formatDriverName(opponent),
          wins: 0,
          losses: 0,
          draws: 0,
        };
        if (me.position < other.position) row.wins += 1;
        else if (me.position > other.position) row.losses += 1;
        else row.draws += 1;
        h2h.set(other.driverId, row);
      }
    }

    return [...h2h.values()].sort(
      (a, b) => b.wins - a.wins || a.losses - b.losses
    );
  }

  async getDriverBestFinish(
    driverId: string
  ): Promise<{ position: number; racedAt?: string; trackName?: string } | null> {
    const history = await this.getDriverResultHistory(driverId);
    if (!history.length) return null;
    history.sort((a, b) => {
      if (a.position !== b.position) return a.position - b.position;
      return (b.racedAt ?? '').localeCompare(a.racedAt ?? '');
    });
    const best = history[0];
    return {
      position: best.position,
      racedAt: best.racedAt,
      trackName: best.trackName,
    };
  }

  pointsForPosition(pointSystem: number[], position: number): number {
    return calculatePointsForPosition(pointSystem, position);
  }

  validateResults(
    results: {
      driverId: string;
      carId: string;
      gridPosition: number;
      position: number;
    }[]
  ): void {
    validateRaceResults(results);
  }

  private async insertResults(
    raceId: string,
    results: CompletePlannedRaceRequest['results']
  ): Promise<void> {
    const rows = results.map((result) => ({
      race_id: raceId,
      driver_id: result.driverId,
      car_id: result.carId,
      grid_position: result.gridPosition,
      position: result.position,
      points_awarded: result.pointsAwarded,
      gap_turns: result.gapTurns ?? null,
      driver_of_the_day: result.driverOfTheDay ?? false,
      loadout: result.loadout ?? [],
    }));
    const { error } = await this.supabase
      .getClient()
      .from('race_results')
      .insert(rows);
    if (error) throw new Error(error.message);
  }

  private async listAllResults(): Promise<RaceResult[]> {
    const { data, error } = await this.supabase
      .getClient()
      .from('race_results')
      .select('*');
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) =>
      mapRaceResult(row as Record<string, unknown>)
    );
  }

  private async listCompletedRaceIds(): Promise<string[]> {
    const { data, error } = await this.supabase
      .getClient()
      .from('races')
      .select('id')
      .eq('status', 'completed');
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => String((row as { id: string }).id));
  }

  private async listAllRaces(): Promise<Race[]> {
    const { data, error } = await this.supabase
      .getClient()
      .from('races')
      .select('*');
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => mapRace(row as Record<string, unknown>));
  }

  private async buildHistory(filter: {
    driverId?: string;
    carId?: string;
    trackId?: string;
  }): Promise<ResultHistoryRow[]> {
    const [races, results, drivers, cars, tracks, championshipsRaw] =
      await Promise.all([
        this.listAllRaces(),
        this.listAllResults(),
        this.provider.drivers.list(),
        this.provider.cars.list(),
        this.provider.tracks.list(),
        this.supabase.getClient().from('championships').select('id, name'),
      ]);

    if (championshipsRaw.error) throw new Error(championshipsRaw.error.message);
    const championshipNames = new Map(
      (championshipsRaw.data ?? []).map((row) => [
        String((row as { id: string }).id),
        String((row as { name: string }).name),
      ])
    );

    const completed = new Set(
      races.filter((r) => r.status === 'completed').map((r) => r.id)
    );

    const history: ResultHistoryRow[] = [];
    for (const result of results) {
      if (!completed.has(result.raceId)) continue;
      if (filter.driverId && result.driverId !== filter.driverId) continue;
      if (filter.carId && result.carId !== filter.carId) continue;
      const race = races.find((r) => r.id === result.raceId);
      if (!race) continue;
      if (filter.trackId && race.trackId !== filter.trackId) continue;
      const driver = drivers.find((d) => d.id === result.driverId);
      const car = cars.find((c) => c.id === result.carId);
      const track = tracks.find((t) => t.id === race.trackId);
      history.push({
        raceId: result.raceId,
        racedAt: race.racedAt,
        trackId: race.trackId,
        trackName: track?.name,
        championshipId: race.championshipId,
        championshipName: race.championshipId
          ? championshipNames.get(race.championshipId)
          : undefined,
        driverId: result.driverId,
        driverName: driver ? formatDriverName(driver) : result.driverId,
        carId: result.carId,
        carName: car?.name ?? result.carId,
        carColorHex: car?.colorHex,
        gridPosition: result.gridPosition,
        position: result.position,
        pointsAwarded: result.pointsAwarded,
      });
    }
    return history.sort((a, b) =>
      (b.racedAt ?? '').localeCompare(a.racedAt ?? '')
    );
  }

  private breakdown(
    history: ResultHistoryRow[],
    keyFn: (row: ResultHistoryRow) => { id: string; label: string; colorHex?: string }
  ): BreakdownStatRow[] {
    const map = new Map<
      string,
      BreakdownStatRow & { finishSum: number; finishCount: number }
    >();
    for (const row of history) {
      const key = keyFn(row);
      const current = map.get(key.id) ?? {
        id: key.id,
        label: key.label,
        colorHex: key.colorHex,
        races: 0,
        wins: 0,
        podiums: 0,
        points: 0,
        avgFinish: null,
        bestFinish: null,
        finishSum: 0,
        finishCount: 0,
      };
      current.races += 1;
      current.points += row.pointsAwarded;
      if (row.position === 1) current.wins += 1;
      if (row.position <= 3) current.podiums += 1;
      current.finishSum += row.position;
      current.finishCount += 1;
      current.bestFinish =
        current.bestFinish === null
          ? row.position
          : Math.min(current.bestFinish, row.position);
      map.set(key.id, current);
    }
    return [...map.values()]
      .map(({ finishSum, finishCount, ...rest }) => ({
        ...rest,
        avgFinish: finishCount ? finishSum / finishCount : null,
      }))
      .sort((a, b) => b.points - a.points || b.wins - a.wins);
  }
}

