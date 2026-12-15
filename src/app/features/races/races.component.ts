import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Championship, Race, Track } from '../../core/models/domain.models';
import { ChampionshipsService } from '../../core/services/championships.service';
import { RacesService } from '../../core/services/races.service';
import { TracksService } from '../../core/services/tracks.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { LocalDatePipe } from '../../core/i18n/local-date.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { SearchableSelectComponent } from '../../shared/components/searchable-select/searchable-select.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { SkeletonComponent } from '../../shared/components/skeleton/skeleton.component';

type RaceHistoryFilter =
  | { kind: 'all' }
  | { kind: 'standalone' }
  | { kind: 'series'; seriesId: string }
  | { kind: 'championship'; championshipId: string };

const PAGE_SIZE_OPTIONS = [10, 25, 50] as const;

@Component({
  selector: 'app-races',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    TranslatePipe,
    LocalDatePipe,
    SearchableSelectComponent,
    EmptyStateComponent,
    SkeletonComponent,
  ],
  templateUrl: './races.component.html',
})
export class RacesComponent implements OnInit {
  private readonly racesService = inject(RacesService);
  private readonly championshipsService = inject(ChampionshipsService);
  private readonly tracksService = inject(TracksService);
  private readonly i18n = inject(I18nService);

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly races = signal<Race[]>([]);
  readonly championships = signal<Championship[]>([]);
  readonly tracksById = signal<Record<string, Track>>({});
  readonly filterKey = signal('all');
  readonly page = signal(1);
  readonly pageSize = signal<(typeof PAGE_SIZE_OPTIONS)[number]>(10);
  readonly pageSizeOptions = PAGE_SIZE_OPTIONS;

  readonly filterOptions = computed(() => {
    this.i18n.lang();
    const championships = this.championships();
    const seriesSeen = new Map<string, string>();
    for (const c of championships) {
      if (!seriesSeen.has(c.seriesId)) {
        seriesSeen.set(c.seriesId, c.name);
      }
    }
    return [
      { value: 'all', label: this.i18n.t('races.filterAll') },
      { value: 'standalone', label: this.i18n.t('races.filterStandalone') },
      ...[...seriesSeen.entries()].map(([seriesId, name]) => ({
        value: `series:${seriesId}`,
        label: this.i18n.t('races.filterSeries', { name }),
      })),
      ...championships.map((c) => ({
        value: `championship:${c.id}`,
        label: this.i18n.t('races.filterChampionship', {
          name: `${c.name} · E${c.editionNumber}`,
        }),
      })),
    ];
  });

  readonly filteredRaces = computed(() => {
    const filter = this.parseFilter(this.filterKey());
    const championships = this.championships();
    return this.races().filter((race) => {
      if (filter.kind === 'all') return true;
      if (filter.kind === 'standalone') return race.raceType === 'standalone';
      if (filter.kind === 'championship') {
        return race.championshipId === filter.championshipId;
      }
      const seriesChampionshipIds = new Set(
        championships
          .filter((c) => c.seriesId === filter.seriesId)
          .map((c) => c.id)
      );
      return (
        !!race.championshipId && seriesChampionshipIds.has(race.championshipId)
      );
    });
  });

  readonly totalPages = computed(() =>
    Math.max(1, Math.ceil(this.filteredRaces().length / this.pageSize()))
  );

  readonly pagedRaces = computed(() => {
    const start = (this.page() - 1) * this.pageSize();
    return this.filteredRaces().slice(start, start + this.pageSize());
  });

  async ngOnInit(): Promise<void> {
    await this.reload();
  }

  async reload(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const [races, championships, tracks] = await Promise.all([
        this.racesService.listHistory(),
        this.championshipsService.list(),
        this.tracksService.list(),
      ]);
      this.races.set(races);
      this.championships.set(championships);
      this.tracksById.set(Object.fromEntries(tracks.map((t) => [t.id, t])));
      this.page.set(1);
    } catch {
      this.error.set(this.i18n.t('common.loadFailed'));
    } finally {
      this.loading.set(false);
    }
  }

  onFilterChange(key: string): void {
    this.filterKey.set(key);
    this.page.set(1);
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

  raceLabel(race: Race): string {
    if (race.raceType === 'championship' && race.roundNumber != null) {
      const championship = this.championships().find(
        (c) => c.id === race.championshipId
      );
      const champName = championship
        ? `${championship.name} · E${championship.editionNumber}`
        : this.i18n.t('races.championshipRace');
      return `${champName} · ${this.i18n.t('championships.round')} ${race.roundNumber}`;
    }
    const named = race.name?.trim() || race.abbreviation?.trim();
    if (named) return named;
    const track = race.trackId
      ? this.tracksById()[race.trackId]?.name?.trim()
      : undefined;
    return track ? `${track} Sprint` : this.i18n.t('races.standaloneRace');
  }

  trackName(trackId?: string): string {
    if (!trackId) return '—';
    return this.tracksById()[trackId]?.name ?? '—';
  }

  contextLabel(race: Race): string {
    if (race.raceType === 'standalone') {
      return this.i18n.t('logRace.standalone');
    }
    const championship = this.championships().find(
      (c) => c.id === race.championshipId
    );
    return championship
      ? `${championship.name} · E${championship.editionNumber}`
      : this.i18n.t('races.championshipRace');
  }

  private parseFilter(key: string): RaceHistoryFilter {
    if (key === 'standalone') return { kind: 'standalone' };
    if (key.startsWith('series:')) {
      return { kind: 'series', seriesId: key.slice('series:'.length) };
    }
    if (key.startsWith('championship:')) {
      return {
        kind: 'championship',
        championshipId: key.slice('championship:'.length),
      };
    }
    return { kind: 'all' };
  }
}
