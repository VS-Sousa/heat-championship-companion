import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  Association,
  AssociationCarUsageRow,
  AssociationMemberStatRow,
  Driver,
  Race,
  Track,
} from '../../core/models/domain.models';
import { AssociationsService } from '../../core/services/associations.service';
import { ChampionshipsService } from '../../core/services/championships.service';
import { DriversService } from '../../core/services/drivers.service';
import { RacesService } from '../../core/services/races.service';
import { TracksService } from '../../core/services/tracks.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { LocalDatePipe } from '../../core/i18n/local-date.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { formatDriverName } from '../../core/utils/driver-display';
import { BadgeLeadersPanelComponent } from '../../shared/components/badge-leaders-panel/badge-leaders-panel.component';
import { SkeletonComponent } from '../../shared/components/skeleton/skeleton.component';

const PAGE_SIZE = 10;

@Component({
  selector: 'app-association-detail',
  standalone: true,
  imports: [
    RouterLink,
    TranslatePipe,
    LocalDatePipe,
    BadgeLeadersPanelComponent,
    SkeletonComponent,
  ],
  templateUrl: './association-detail.component.html',
})
export class AssociationDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly associationsService = inject(AssociationsService);
  private readonly driversService = inject(DriversService);
  private readonly racesService = inject(RacesService);
  private readonly tracksService = inject(TracksService);
  private readonly championshipsService = inject(ChampionshipsService);
  private readonly i18n = inject(I18nService);

  readonly association = signal<Association | null>(null);
  readonly members = signal<Driver[]>([]);
  readonly memberStats = signal<AssociationMemberStatRow[]>([]);
  readonly carUsage = signal<AssociationCarUsageRow[]>([]);
  readonly races = signal<Race[]>([]);
  readonly tracksById = signal<Record<string, Track>>({});
  readonly error = signal<string | null>(null);
  readonly loading = signal(true);
  readonly page = signal(1);

  readonly totalPages = computed(() =>
    Math.max(1, Math.ceil(this.races().length / PAGE_SIZE))
  );

  readonly pagedRaces = computed(() => {
    const start = (this.page() - 1) * PAGE_SIZE;
    return this.races().slice(start, start + PAGE_SIZE);
  });

  private associationId: string | null = null;

  async ngOnInit(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) return;
    this.associationId = id;
    await this.reload();
  }

  async reload(): Promise<void> {
    if (!this.associationId) return;
    this.loading.set(true);
    this.error.set(null);
    try {
      const association = await this.associationsService.getById(
        this.associationId
      );
      if (!association) throw new Error('Association not found.');
      const [memberIds, carUsage, races, drivers, tracks, driverStats] =
        await Promise.all([
          this.associationsService.listMemberIds(this.associationId),
          this.racesService.getAssociationCarUsage(this.associationId),
          this.racesService.listByAssociation(this.associationId),
          this.driversService.list(),
          this.tracksService.list(),
          this.racesService.getDriverStats(),
        ]);
      const driverById = new Map(drivers.map((driver) => [driver.id, driver]));
      const statsById = new Map(
        driverStats.map((row) => [row.driverId, row])
      );
      const memberDrivers = memberIds
        .map((id) => driverById.get(id))
        .filter((driver): driver is Driver => Boolean(driver))
        .sort((a, b) =>
          formatDriverName(a).localeCompare(formatDriverName(b))
        );

      const memberStatRows = await Promise.all(
        memberDrivers.map(async (driver) => {
          const [titles, byCar] = await Promise.all([
            this.championshipsService.getDriverTitles(driver.id),
            this.racesService.getDriverBreakdownByCar(driver.id),
          ]);
          const topCar = [...byCar].sort(
            (a, b) => b.races - a.races || b.points - a.points
          )[0];
          const stats = statsById.get(driver.id);
          return {
            driverId: driver.id,
            driverName: formatDriverName(driver),
            topCarId: topCar?.id,
            topCarName: topCar?.label,
            topCarColorHex: topCar?.colorHex,
            titles: titles.length,
            wins: stats?.wins ?? 0,
            points: stats?.points ?? 0,
          } satisfies AssociationMemberStatRow;
        })
      );

      this.association.set(association);
      this.members.set(memberDrivers);
      this.memberStats.set(memberStatRows);
      this.carUsage.set(carUsage);
      this.races.set(races);
      this.tracksById.set(Object.fromEntries(tracks.map((t) => [t.id, t])));
      this.page.set(1);
    } catch {
      this.error.set(this.i18n.t('common.loadFailed'));
    } finally {
      this.loading.set(false);
    }
  }

  trackName(trackId?: string): string {
    if (!trackId) return '—';
    return this.tracksById()[trackId]?.name ?? '—';
  }

  raceLabel(race: Race): string {
    const named = race.name?.trim() || race.abbreviation?.trim();
    if (named) return named;
    const track = race.trackId
      ? this.tracksById()[race.trackId]?.name?.trim()
      : undefined;
    return track ? `${track} Sprint` : '—';
  }

  readonly formatDriverName = formatDriverName;

  prevPage(): void {
    this.page.update((value) => Math.max(1, value - 1));
  }

  nextPage(): void {
    this.page.update((value) => Math.min(this.totalPages(), value + 1));
  }
}
