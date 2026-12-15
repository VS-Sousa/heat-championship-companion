import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  BadgeAward,
  BadgeDefinition,
  BreakdownStatRow,
  Driver,
  ResultHistoryRow,
  TitleWin,
} from '../../core/models/domain.models';
import { BadgesService } from '../../core/services/badges.service';
import { DriversService } from '../../core/services/drivers.service';
import { RacesService } from '../../core/services/races.service';
import { ChampionshipsService } from '../../core/services/championships.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { LocalDatePipe } from '../../core/i18n/local-date.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { formatDriverName } from '../../core/utils/driver-display';
import { DialogEscDirective } from '../../shared/directives/dialog-esc.directive';
import { SkeletonComponent } from '../../shared/components/skeleton/skeleton.component';

type AwardView = BadgeAward & { badgeName: string; badgeDescription: string };

export interface GroupedBadge {
  badgeId: string;
  badgeName: string;
  badgeDescription: string;
  count: number;
  awards: AwardView[];
}

@Component({
  selector: 'app-driver-detail',
  standalone: true,
  imports: [RouterLink, TranslatePipe, LocalDatePipe, DialogEscDirective, SkeletonComponent],
  templateUrl: './driver-detail.component.html',
})
export class DriverDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly driversService = inject(DriversService);
  private readonly racesService = inject(RacesService);
  private readonly championshipsService = inject(ChampionshipsService);
  private readonly badgesService = inject(BadgesService);
  private readonly i18n = inject(I18nService);

  readonly driver = signal<Driver | null>(null);
  readonly history = signal<ResultHistoryRow[]>([]);
  readonly byCar = signal<BreakdownStatRow[]>([]);
  readonly byTrack = signal<BreakdownStatRow[]>([]);
  readonly titles = signal<TitleWin[]>([]);
  readonly awards = signal<AwardView[]>([]);
  readonly best = signal<{ position: number; racedAt?: string; trackName?: string } | null>(null);
  readonly error = signal<string | null>(null);
  readonly loading = signal(true);
  readonly selectedBadgeGroup = signal<GroupedBadge | null>(null);

  readonly groupedBadges = computed((): GroupedBadge[] => {
    const byBadge = new Map<string, GroupedBadge>();
    for (const award of this.awards()) {
      const existing = byBadge.get(award.badgeId);
      if (existing) {
        existing.count += 1;
        existing.awards.push(award);
      } else {
        byBadge.set(award.badgeId, {
          badgeId: award.badgeId,
          badgeName: award.badgeName,
          badgeDescription: award.badgeDescription,
          count: 1,
          awards: [award],
        });
      }
    }
    return [...byBadge.values()].sort(
      (a, b) => b.count - a.count || a.badgeName.localeCompare(b.badgeName)
    );
  });

  readonly formatDriverName = formatDriverName;
  private driverId: string | null = null;

  async ngOnInit(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) return;
    this.driverId = id;
    await this.reload();
  }

  async reload(): Promise<void> {
    if (!this.driverId) return;
    this.loading.set(true);
    this.error.set(null);
    try {
      const driver = await this.driversService.getById(this.driverId);
      if (!driver) throw new Error('Driver not found.');
      const [history, byCar, byTrack, titles, best, awards, definitions] =
        await Promise.all([
          this.racesService.getDriverResultHistory(this.driverId),
          this.racesService.getDriverBreakdownByCar(this.driverId),
          this.racesService.getDriverBreakdownByTrack(this.driverId),
          this.championshipsService.getDriverTitles(this.driverId),
          this.racesService.getDriverBestFinish(this.driverId),
          this.badgesService.listAwards({ driverId: this.driverId }),
          this.badgesService.listDefinitions(),
        ]);
      const defById = new Map(definitions.map((d: BadgeDefinition) => [d.id, d]));
      this.driver.set(driver);
      this.history.set(history);
      this.byCar.set(byCar);
      this.byTrack.set(byTrack);
      this.titles.set(titles);
      this.awards.set(
        [...awards]
          .sort((a, b) => b.awardedAt.localeCompare(a.awardedAt))
          .map((a) => {
            const def = defById.get(a.badgeId);
            return {
              ...a,
              badgeName: def?.name ?? a.badgeId,
              badgeDescription: def?.description ?? '',
            };
          })
      );
      this.best.set(best);
    } catch {
      this.error.set(this.i18n.t('common.loadFailed'));
    } finally {
      this.loading.set(false);
    }
  }

  openBadgeGroup(group: GroupedBadge): void {
    this.selectedBadgeGroup.set({
      ...group,
      awards: [...group.awards].sort((a, b) =>
        b.awardedAt.localeCompare(a.awardedAt)
      ),
    });
  }

  closeBadgeGroup(): void {
    this.selectedBadgeGroup.set(null);
  }
}
