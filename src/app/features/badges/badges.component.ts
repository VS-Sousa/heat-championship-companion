import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  BadgeAward,
  BadgeDefinition,
  Driver,
  Race,
} from '../../core/models/domain.models';
import { BadgesService } from '../../core/services/badges.service';
import { DriversService } from '../../core/services/drivers.service';
import { RacesService } from '../../core/services/races.service';
import { TracksService } from '../../core/services/tracks.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { formatDriverName } from '../../core/utils/driver-display';
import { BadgeLeadersPanelComponent } from '../../shared/components/badge-leaders-panel/badge-leaders-panel.component';

@Component({
  selector: 'app-badges',
  standalone: true,
  imports: [RouterLink, TranslatePipe, BadgeLeadersPanelComponent],
  templateUrl: './badges.component.html',
})
export class BadgesComponent implements OnInit {
  private readonly badgesService = inject(BadgesService);
  private readonly driversService = inject(DriversService);
  private readonly racesService = inject(RacesService);
  private readonly tracksService = inject(TracksService);
  private readonly i18n = inject(I18nService);

  readonly definitions = signal<BadgeDefinition[]>([]);
  readonly awards = signal<BadgeAward[]>([]);
  readonly drivers = signal<Driver[]>([]);
  readonly racesById = signal<Record<string, Race>>({});
  readonly trackNames = signal<Record<string, string>>({});
  readonly error = signal<string | null>(null);
  readonly loading = signal(true);

  async ngOnInit(): Promise<void> {
    await this.reload();
  }

  async reload(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const [definitions, awards, drivers, recent, tracks] = await Promise.all([
        this.badgesService.listDefinitions(),
        this.badgesService.listAwards(),
        this.driversService.list(),
        this.racesService.listRecent(100),
        this.tracksService.list(),
      ]);
      this.definitions.set(definitions);
      const sorted = [...awards].sort((a, b) =>
        b.awardedAt.localeCompare(a.awardedAt)
      );
      this.awards.set(sorted);
      this.drivers.set(drivers);
      this.trackNames.set(
        Object.fromEntries(tracks.map((t) => [t.id, t.name]))
      );

      const byId: Record<string, Race> = Object.fromEntries(
        recent.map((r) => [r.id, r])
      );
      const missing = [
        ...new Set(
          sorted
            .map((a) => a.raceId)
            .filter((id): id is string => !!id && !byId[id])
        ),
      ];
      await Promise.all(
        missing.map(async (id) => {
          const race = await this.racesService.getRace(id);
          if (race) byId[id] = race;
        })
      );
      this.racesById.set(byId);
    } catch {
      this.error.set(this.i18n.t('common.loadFailed'));
    } finally {
      this.loading.set(false);
    }
  }

  driverName(driverId: string): string {
    const driver = this.drivers().find((d) => d.id === driverId);
    return driver ? formatDriverName(driver) : driverId;
  }

  badgeName(badgeId: string): string {
    return this.definitions().find((d) => d.id === badgeId)?.name ?? badgeId;
  }

  awardCount(badgeId: string): number {
    return this.awards().filter((a) => a.badgeId === badgeId).length;
  }

  raceDate(raceId?: string): string {
    if (!raceId) return '—';
    const racedAt = this.racesById()[raceId]?.racedAt;
    return racedAt ? racedAt.slice(0, 10) : '—';
  }

  raceLabel(raceId?: string): string {
    if (!raceId) return '—';
    const race = this.racesById()[raceId];
    if (!race) return raceId;
    if (race.name?.trim()) return race.name;
    if (race.abbreviation?.trim()) return race.abbreviation;
    if (race.trackId && this.trackNames()[race.trackId]) {
      return this.trackNames()[race.trackId];
    }
    if (race.roundNumber != null) {
      return `${this.i18n.t('championships.round')} ${race.roundNumber}`;
    }
    return raceId.slice(0, 8);
  }
}