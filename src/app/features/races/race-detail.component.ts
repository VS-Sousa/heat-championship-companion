import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  BadgeAward,
  Championship,
  Race,
  RaceResult,
  Track,
} from '../../core/models/domain.models';
import { BadgesService } from '../../core/services/badges.service';
import { CarsService } from '../../core/services/cars.service';
import { ChampionshipsService } from '../../core/services/championships.service';
import { DriversService } from '../../core/services/drivers.service';
import { RacesService } from '../../core/services/races.service';
import { SessionService } from '../../core/services/session.service';
import { TracksService } from '../../core/services/tracks.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { LocalDatePipe } from '../../core/i18n/local-date.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { formatDriverName } from '../../core/utils/driver-display';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { SkeletonComponent } from '../../shared/components/skeleton/skeleton.component';
import { toUserMessage } from '../../core/utils/user-facing-error';

@Component({
  selector: 'app-race-detail',
  standalone: true,
  imports: [RouterLink, TranslatePipe, LocalDatePipe, SkeletonComponent],
  templateUrl: './race-detail.component.html',
})
export class RaceDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly racesService = inject(RacesService);
  private readonly championshipsService = inject(ChampionshipsService);
  private readonly tracksService = inject(TracksService);
  private readonly driversService = inject(DriversService);
  private readonly carsService = inject(CarsService);
  private readonly badgesService = inject(BadgesService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly i18n = inject(I18nService);
  readonly session = inject(SessionService);

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly race = signal<Race | null>(null);
  readonly championship = signal<Championship | null>(null);
  readonly track = signal<Track | null>(null);
  readonly results = signal<
    Array<RaceResult & { driverName: string; carName: string; colorHex: string }>
  >([]);
  readonly awards = signal<
    Array<BadgeAward & { badgeName: string; driverName: string }>
  >([]);
  readonly deleting = signal(false);

  readonly formatDriverName = formatDriverName;

  async ngOnInit(): Promise<void> {
    await this.reload();
  }

  async reload(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) return;
    this.loading.set(true);
    this.error.set(null);
    try {
      const race = await this.racesService.getRace(id);
      if (!race) throw new Error('Race not found.');
      const [results, drivers, cars, tracks, awards, definitions, championship] =
        await Promise.all([
          this.racesService.listResultsByRace(id),
          this.driversService.list(),
          this.carsService.list(),
          this.tracksService.list(),
          this.badgesService.listAwards({ raceId: id }),
          this.badgesService.listDefinitions(),
          race.championshipId
            ? this.championshipsService.getById(race.championshipId)
            : Promise.resolve(null),
        ]);
      const driverById = new Map(drivers.map((d) => [d.id, d]));
      const carById = new Map(cars.map((c) => [c.id, c]));
      const defById = new Map(definitions.map((d) => [d.id, d]));
      this.race.set(race);
      this.championship.set(championship);
      this.track.set(tracks.find((t) => t.id === race.trackId) ?? null);
      this.results.set(
        results.map((r) => {
          const driver = driverById.get(r.driverId);
          const car = carById.get(r.carId);
          return {
            ...r,
            driverName: driver ? formatDriverName(driver) : r.driverId,
            carName: car?.name ?? r.carId,
            colorHex: car?.colorHex ?? '#888888',
          };
        })
      );
      this.awards.set(
        awards.map((a) => {
          const driver = driverById.get(a.driverId);
          const def = defById.get(a.badgeId);
          return {
            ...a,
            badgeName: def?.name ?? a.badgeId,
            driverName: driver ? formatDriverName(driver) : a.driverId,
          };
        })
      );
    } catch {
      this.error.set(this.i18n.t('common.loadFailed'));
    } finally {
      this.loading.set(false);
    }
  }

  title(): string {
    const race = this.race();
    if (!race) return '';
    if (race.raceType === 'championship' && race.roundNumber != null) {
      const championship = this.championship();
      const prefix = championship
        ? `${championship.name} · E${championship.editionNumber}`
        : this.i18n.t('races.championshipRace');
      return `${prefix} · ${this.i18n.t('championships.round')} ${race.roundNumber}`;
    }
    return (
      race.name?.trim() ||
      race.abbreviation?.trim() ||
      this.i18n.t('races.standaloneRace')
    );
  }

  readonly host = this.session.isHost;

  editLink(): { path: string[]; queryParams?: Record<string, string> } {
    const race = this.race();
    if (!race) return { path: ['/log-race'] };
    if (race.championshipId) {
      return {
        path: ['/log-race'],
        queryParams: { championshipId: race.championshipId, raceId: race.id },
      };
    }
    return { path: ['/log-race'], queryParams: { raceId: race.id } };
  }

  async deleteRace(): Promise<void> {
    const race = this.race();
    if (!race || !this.host() || this.deleting()) return;
    const confirmed = await this.confirmDialog.confirm({
      title: this.i18n.t('races.deleteTitle'),
      message: this.i18n.t('races.deleteMessage', { name: this.title() }),
      confirmLabel: this.i18n.t('races.delete'),
      cancelLabel: this.i18n.t('common.cancel'),
      danger: true,
    });
    if (!confirmed) return;
    this.deleting.set(true);
    this.error.set(null);
    try {
      await this.racesService.deleteRace(race.id);
      await this.router.navigate(['/races']);
    } catch (err) {
      this.error.set(toUserMessage(err, this.i18n.t('common.deleteFailed')));
    } finally {
      this.deleting.set(false);
    }
  }
}
