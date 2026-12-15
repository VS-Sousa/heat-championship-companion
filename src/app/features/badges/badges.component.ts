import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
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
import { formatLocalDate } from '../../core/i18n/format-local-date';
import { formatDriverName } from '../../core/utils/driver-display';
import { BadgeLeadersPanelComponent } from '../../shared/components/badge-leaders-panel/badge-leaders-panel.component';
import {
  SearchableSelectComponent,
  SearchableSelectOption,
} from '../../shared/components/searchable-select/searchable-select.component';
import { DialogEscDirective } from '../../shared/directives/dialog-esc.directive';
import { SkeletonComponent } from '../../shared/components/skeleton/skeleton.component';

const PAGE_SIZE_OPTIONS = [10, 25, 50] as const;

@Component({
  selector: 'app-badges',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    TranslatePipe,
    BadgeLeadersPanelComponent,
    SearchableSelectComponent,
    DialogEscDirective,
    SkeletonComponent,
  ],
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
  readonly helpOpen = signal(false);

  readonly draftBadgeIds = signal<string[]>([]);
  readonly draftDriverIds = signal<string[]>([]);
  readonly draftDates = signal<string[]>([]);
  readonly draftRaceIds = signal<string[]>([]);

  readonly appliedBadgeIds = signal<string[]>([]);
  readonly appliedDriverIds = signal<string[]>([]);
  readonly appliedDates = signal<string[]>([]);
  readonly appliedRaceIds = signal<string[]>([]);

  readonly page = signal(1);
  readonly pageSize = signal<(typeof PAGE_SIZE_OPTIONS)[number]>(10);
  readonly pageSizeOptions = PAGE_SIZE_OPTIONS;

  readonly badgePick = signal('');
  readonly driverPick = signal('');
  readonly datePick = signal('');
  readonly racePick = signal('');

  readonly badgeOptions = computed((): SearchableSelectOption[] =>
    this.definitions().map((d) => ({ value: d.id, label: d.name }))
  );

  readonly driverOptions = computed((): SearchableSelectOption[] =>
    this.drivers().map((d) => ({
      value: d.id,
      label: formatDriverName(d),
    }))
  );

  readonly dateOptions = computed((): SearchableSelectOption[] => {
    const dates = new Set<string>();
    for (const award of this.awards()) {
      const date = this.raceDate(award.raceId);
      if (date !== '—') dates.add(date);
    }
    return [...dates]
      .sort((a, b) => b.localeCompare(a))
      .map((date) => ({ value: date, label: date }));
  });

  readonly raceOptions = computed((): SearchableSelectOption[] => {
    const raceIds = [
      ...new Set(
        this.awards()
          .map((a) => a.raceId)
          .filter((id): id is string => !!id)
      ),
    ];
    return raceIds
      .map((id) => ({ value: id, label: this.raceLabel(id) }))
      .sort((a, b) => a.label.localeCompare(b.label));
  });

  readonly filteredAwards = computed(() => {
    const badges = new Set(this.appliedBadgeIds());
    const drivers = new Set(this.appliedDriverIds());
    const dates = new Set(this.appliedDates());
    const races = new Set(this.appliedRaceIds());
    return this.awards()
      .filter((award) => {
        if (badges.size && !badges.has(award.badgeId)) return false;
        if (drivers.size && !drivers.has(award.driverId)) return false;
        if (races.size && (!award.raceId || !races.has(award.raceId))) return false;
        if (dates.size) {
          const date = this.raceDate(award.raceId);
          if (!dates.has(date)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const dateA = this.raceDate(a.raceId);
        const dateB = this.raceDate(b.raceId);
        const missingA = dateA === '—';
        const missingB = dateB === '—';
        if (missingA !== missingB) return missingA ? 1 : -1;
        const byDate = dateB.localeCompare(dateA);
        if (byDate) return byDate;
        return b.awardedAt.localeCompare(a.awardedAt);
      });
  });

  readonly totalPages = computed(() =>
    Math.max(1, Math.ceil(this.filteredAwards().length / this.pageSize()))
  );

  readonly pagedAwards = computed(() => {
    const start = (this.page() - 1) * this.pageSize();
    return this.filteredAwards().slice(start, start + this.pageSize());
  });

  async ngOnInit(): Promise<void> {
    await this.reload();
  }

  async reload(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const [definitions, awards, drivers, history, tracks] = await Promise.all([
        this.badgesService.listDefinitions(),
        this.badgesService.listAwards(),
        this.driversService.list(),
        this.racesService.listHistory(),
        this.tracksService.list(),
      ]);
      this.definitions.set(definitions);
      this.awards.set(awards);
      this.drivers.set(drivers);
      this.trackNames.set(
        Object.fromEntries(tracks.map((t) => [t.id, t.name]))
      );

      const byId: Record<string, Race> = Object.fromEntries(
        history.map((r) => [r.id, r])
      );
      const missing = [
        ...new Set(
          awards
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
      this.page.set(1);
    } catch {
      this.error.set(this.i18n.t('common.loadFailed'));
    } finally {
      this.loading.set(false);
    }
  }

  openHelp(): void {
    this.helpOpen.set(true);
  }

  closeHelp(): void {
    this.helpOpen.set(false);
  }

  addDraftBadge(id: string): void {
    if (!id) return;
    this.draftBadgeIds.update((ids) => (ids.includes(id) ? ids : [...ids, id]));
    this.badgePick.set('');
  }

  addDraftDriver(id: string): void {
    if (!id) return;
    this.draftDriverIds.update((ids) =>
      ids.includes(id) ? ids : [...ids, id]
    );
    this.driverPick.set('');
  }

  addDraftDate(date: string): void {
    if (!date) return;
    this.draftDates.update((dates) =>
      dates.includes(date) ? dates : [...dates, date]
    );
    this.datePick.set('');
  }

  addDraftRace(id: string): void {
    if (!id) return;
    this.draftRaceIds.update((ids) => (ids.includes(id) ? ids : [...ids, id]));
    this.racePick.set('');
  }

  removeDraftBadge(id: string): void {
    this.draftBadgeIds.update((ids) => ids.filter((x) => x !== id));
  }

  removeDraftDriver(id: string): void {
    this.draftDriverIds.update((ids) => ids.filter((x) => x !== id));
  }

  removeDraftDate(date: string): void {
    this.draftDates.update((dates) => dates.filter((x) => x !== date));
  }

  removeDraftRace(id: string): void {
    this.draftRaceIds.update((ids) => ids.filter((x) => x !== id));
  }

  applyFilters(): void {
    this.appliedBadgeIds.set([...this.draftBadgeIds()]);
    this.appliedDriverIds.set([...this.draftDriverIds()]);
    this.appliedDates.set([...this.draftDates()]);
    this.appliedRaceIds.set([...this.draftRaceIds()]);
    this.page.set(1);
  }

  clearFilters(): void {
    this.draftBadgeIds.set([]);
    this.draftDriverIds.set([]);
    this.draftDates.set([]);
    this.draftRaceIds.set([]);
    this.appliedBadgeIds.set([]);
    this.appliedDriverIds.set([]);
    this.appliedDates.set([]);
    this.appliedRaceIds.set([]);
    this.page.set(1);
  }

  hasDraftFilters(): boolean {
    return (
      this.draftBadgeIds().length > 0 ||
      this.draftDriverIds().length > 0 ||
      this.draftDates().length > 0 ||
      this.draftRaceIds().length > 0
    );
  }

  setPageSize(size: number): void {
    const next = PAGE_SIZE_OPTIONS.includes(size as (typeof PAGE_SIZE_OPTIONS)[number])
      ? (size as (typeof PAGE_SIZE_OPTIONS)[number])
      : 10;
    this.pageSize.set(next);
    this.page.set(1);
  }

  prevPage(): void {
    this.page.update((value) => Math.max(1, value - 1));
  }

  nextPage(): void {
    this.page.update((value) => Math.min(this.totalPages(), value + 1));
  }

  driverName(driverId: string): string {
    const driver = this.drivers().find((d) => d.id === driverId);
    return driver ? formatDriverName(driver) : driverId;
  }

  badgeName(badgeId: string): string {
    return this.definitions().find((d) => d.id === badgeId)?.name ?? badgeId;
  }

  raceDate(raceId?: string): string {
    if (!raceId) return '—';
    const racedAt = this.racesById()[raceId]?.racedAt;
    return formatLocalDate(racedAt, this.i18n.lang());
  }

  raceLabel(raceId?: string): string {
    if (!raceId) return '—';
    const race = this.racesById()[raceId];
    if (!race) return raceId;
    if (race.name?.trim()) return race.name;
    if (race.abbreviation?.trim()) return race.abbreviation;
    if (race.trackId && this.trackNames()[race.trackId]) {
      return `${this.trackNames()[race.trackId]} Sprint`;
    }
    if (race.roundNumber != null) {
      return `${this.i18n.t('championships.round')} ${race.roundNumber}`;
    }
    return raceId.slice(0, 8);
  }
}
