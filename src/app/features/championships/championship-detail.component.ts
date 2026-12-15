import { NgClass } from '@angular/common';
import {
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { distinctUntilChanged, filter, map } from 'rxjs';
import {
  Car,
  Championship,
  ChampionshipEntry,
  ChampionshipProgression,
  ConstructorStandingRow,
  Driver,
  GarageUpgrade,
  GarageUpgradeSet,
  GarageUpgradeTier,
  Race,
  RaceResultDetailRow,
  SeriesChampionRow,
  StandingRow,
  Track,
} from '../../core/models/domain.models';
import { ChampionshipsService } from '../../core/services/championships.service';
import { RacesService } from '../../core/services/races.service';
import { TracksService } from '../../core/services/tracks.service';
import { CarsService } from '../../core/services/cars.service';
import { DriversService } from '../../core/services/drivers.service';
import { GarageUpgradesService } from '../../core/services/garage-upgrades.service';
import { SessionService } from '../../core/services/session.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { LocalDatePipe } from '../../core/i18n/local-date.pipe';
import { TrackRaffleModalComponent } from '../../shared/components/track-raffle/track-raffle-modal.component';
import {
  SearchableSelectComponent,
  SearchableSelectOption,
} from '../../shared/components/searchable-select/searchable-select.component';
import { formatDriverName } from '../../core/utils/driver-display';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { BadgeLeadersPanelComponent } from '../../shared/components/badge-leaders-panel/badge-leaders-panel.component';
import { DialogEscDirective } from '../../shared/directives/dialog-esc.directive';
import { SkeletonComponent } from '../../shared/components/skeleton/skeleton.component';
import { toUserMessage } from '../../core/utils/user-facing-error';
import {
  GARAGE_SETS,
  GARAGE_TIERS,
} from '../garage-upgrades/garage-upgrades.component';

type StandingsView = 'table' | 'chart';
type StandingsTab = 'drivers' | 'constructors';
type CalendarView = 'list' | 'table';
type DetailTab = 'standings' | 'calendar' | 'paddock' | 'legacy';

interface ChartPoint {
  x: number;
  y: number;
}

interface ChartSeriesPath {
  driverId: string;
  abbreviation: string;
  color: string;
  points: ChartPoint[];
  path: string;
}

interface ChartLayout {
  width: number;
  height: number;
  padL: number;
  padR: number;
  padT: number;
  padB: number;
  maxPoints: number;
  plotW: number;
  plotH: number;
  rounds: number[];
  yTicks: number[];
  series: ChartSeriesPath[];
}

@Component({
  selector: 'app-championship-detail',
  standalone: true,
  imports: [
    NgClass,
    RouterLink,
    FormsModule,
    TranslatePipe,
    LocalDatePipe,
    TrackRaffleModalComponent,
    SearchableSelectComponent,
    BadgeLeadersPanelComponent,
    DialogEscDirective,
    SkeletonComponent,
  ],
  templateUrl: './championship-detail.component.html',
  styleUrl: './championship-detail.component.css',
})
export class ChampionshipDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly championshipsService = inject(ChampionshipsService);
  private readonly racesService = inject(RacesService);
  private readonly tracksService = inject(TracksService);
  private readonly carsService = inject(CarsService);
  private readonly driversService = inject(DriversService);
  private readonly garageService = inject(GarageUpgradesService);
  private readonly i18n = inject(I18nService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  readonly session = inject(SessionService);

  readonly championship = signal<Championship | null>(null);
  readonly races = signal<Race[]>([]);
  readonly standings = signal<StandingRow[]>([]);
  readonly constructorStandings = signal<ConstructorStandingRow[]>([]);
  readonly entries = signal<ChampionshipEntry[]>([]);
  readonly championshipCarIds = signal<string[]>([]);
  readonly allDrivers = signal<Driver[]>([]);
  readonly allCars = signal<Car[]>([]);
  readonly upgrades = signal<GarageUpgrade[]>([]);
  readonly previousChampionId = signal<string | null>(null);
  readonly computingTitleFight = signal(false);
  readonly entryError = signal<string | null>(null);
  readonly entryFieldErrors = signal<Record<string, string>>({});
  readonly savingEntry = signal(false);
  readonly progression = signal<ChampionshipProgression>({
    rounds: [],
    series: [],
  });
  readonly hall = signal<SeriesChampionRow[]>([]);
  readonly tracks = signal<Track[]>([]);
  readonly error = signal<string | null>(null);
  readonly loading = signal(true);
  readonly finalizing = signal(false);

  readonly detailTab = signal<DetailTab>('standings');
  readonly standingsTab = signal<StandingsTab>('drivers');
  readonly standingsView = signal<StandingsView>('table');
  readonly calendarView = signal<CalendarView>('list');

  // --- entries form draft ---
  readonly entryDriverId = signal('');
  readonly entryCarId = signal('');
  readonly entryNumber = signal<number | null>(null);
  readonly entryAbbreviation = signal('');
  readonly editingEntryId = signal<string | null>(null);

  readonly garagePickerEntryId = signal<string | null>(null);
  readonly garagePickerDraftIds = signal<string[]>([]);
  readonly garagePickerSaving = signal(false);
  readonly garagePickerSearch = signal('');
  readonly garagePickerSet = signal<GarageUpgradeSet | ''>('');
  readonly garagePickerTier = signal<GarageUpgradeTier | ''>('');
  readonly garageSets = GARAGE_SETS;
  readonly garageTiers = GARAGE_TIERS;

  /** Host-only edits while the championship is still open. */
  readonly canEditEntries = computed(() => {
    const c = this.championship();
    return !!c && this.session.isHost() && c.isActive && !c.finishedAt;
  });

  /** Finalize is enabled when every race is completed or cancelled. */
  readonly finalizeReady = computed(() => {
    const races = this.races();
    if (!races.length) return false;
    return races.every(
      (r) => r.status === 'completed' || r.status === 'cancelled'
    );
  });

  /** Previous editions in the series (excludes the current championship). */
  readonly previousChampions = computed(() => {
    const currentId = this.championship()?.id;
    return this.hall().filter((row) => row.championshipId !== currentId);
  });

  readonly showGarageUpgrades = computed(
    () => !!this.championship()?.useGarage
  );

  readonly entryDriverOptions = computed((): SearchableSelectOption[] => {
    this.i18n.lang();
    const editing = this.editingEntryId();
    const taken = new Set(
      this.entries()
        .filter((e) => e.id !== editing)
        .map((e) => e.driverId)
    );
    const legend = this.i18n.t('logRace.legend');
    return this.allDrivers().map((d) => ({
      value: d.id,
      label: `${formatDriverName(d)}${d.isLegend ? ` ${legend}` : ''}`,
      disabled: taken.has(d.id),
    }));
  });

  /** Championship cars that are free (or already held by the entry being edited). */
  readonly entryCarOptions = computed((): SearchableSelectOption[] => {
    const editing = this.editingEntryId();
    const used = new Set(
      this.entries()
        .filter((e) => e.id !== editing)
        .map((e) => e.carId)
    );
    const allowed = new Set(this.championshipCarIds());
    return this.allCars()
      .filter((c) => allowed.has(c.id))
      .map((c) => ({ value: c.id, label: c.name, disabled: used.has(c.id) }));
  });

  readonly selectedEntryDriver = computed(
    () => this.allDrivers().find((d) => d.id === this.entryDriverId()) ?? null
  );

  raffleRaceId: string | null = null;
  readonly addingRound = signal(false);
  readonly editingPlannedId = signal<string | null>(null);
  readonly editTrackId = signal('');
  readonly savingPlanned = signal(false);
  readonly raceModal = signal<{
    race: Race;
    results: RaceResultDetailRow[];
    loading: boolean;
  } | null>(null);

  readonly trackOptions = computed((): SearchableSelectOption[] => {
    this.i18n.lang();
    return [
      { value: '', label: this.i18n.t('championships.trackOptional') },
      ...this.tracks().map((track) => ({
        value: track.id,
        label: track.name,
      })),
    ];
  });

  readonly formatDriverName = formatDriverName;

  readonly leaderPoints = computed(
    () => this.standings()[0]?.points ?? 0
  );

  readonly chartLayout = computed<ChartLayout | null>(() => {
    const prog = this.progression();
    if (!prog.rounds.length || !prog.series.length) return null;

    const width = Math.max(560, 96 + prog.rounds.length * 88);
    const height = 280;
    const padL = 56;
    const padR = 24;
    const padT = 20;
    const padB = 44;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const maxPoints = Math.max(
      1,
      ...prog.series.flatMap((s) => s.pointsAfterRound)
    );
    const yTicks = this.buildTicks(maxPoints);

    const xForIndex = (index: number): number => {
      if (prog.rounds.length === 1) return padL + plotW / 2;
      return padL + (index / (prog.rounds.length - 1)) * plotW;
    };
    const yForPts = (pts: number): number =>
      padT + plotH - (pts / maxPoints) * plotH;

    const series: ChartSeriesPath[] = prog.series.map((s) => {
      const points: ChartPoint[] = s.pointsAfterRound.map((pts, i) => ({
        x: xForIndex(i),
        y: yForPts(pts),
      }));
      const path = points
        .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
        .join(' ');
      return {
        driverId: s.driverId,
        abbreviation: s.abbreviation,
        color: s.color,
        points,
        path,
      };
    });

    return {
      width,
      height,
      padL,
      padR,
      padT,
      padB,
      maxPoints,
      plotW,
      plotH,
      rounds: prog.rounds.map((r) => r.roundNumber),
      yTicks,
      series,
    };
  });

  readonly matrixDrivers = computed(() => this.progression().series);

  ngOnInit(): void {
    this.route.paramMap
      .pipe(
        map((params) => params.get('id')),
        filter((id): id is string => !!id),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((id) => {
        this.closeRaceModal();
        this.cancelEditPlanned();
        void this.load(id);
      });

    this.route.queryParamMap
      .pipe(
        map((params) => params.get('tab')),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((tab) => {
        this.detailTab.set(this.parseDetailTab(tab));
      });
  }

  private parseDetailTab(raw: string | null): DetailTab {
    if (
      raw === 'standings' ||
      raw === 'calendar' ||
      raw === 'paddock' ||
      raw === 'legacy'
    ) {
      return raw;
    }
    return 'standings';
  }

  trackName(id?: string): string {
    if (!id) return '—';
    return this.tracks().find((t) => t.id === id)?.name ?? id;
  }

  pointsGap(row: StandingRow): string {
    const leader = this.leaderPoints();
    if (row.points === leader) return '—';
    return `−${leader - row.points}`;
  }

  setDetailTab(tab: DetailTab): void {
    if (this.detailTab() === tab) return;
    this.detailTab.set(tab);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  setStandingsView(view: StandingsView): void {
    this.standingsView.set(view);
  }

  setStandingsTab(tab: StandingsTab): void {
    this.standingsTab.set(tab);
  }

  /** Marks which drivers can still win the title; cleared on the next reload. */
  async computeTitleFight(): Promise<void> {
    const c = this.championship();
    if (!c) return;
    this.computingTitleFight.set(true);
    this.error.set(null);
    try {
      this.standings.set(await this.championshipsService.computeTitleFight(c.id));
    } catch (err) {
      this.error.set(toUserMessage(err, this.i18n.t('common.actionFailed')));
    } finally {
      this.computingTitleFight.set(false);
    }
  }

  // ---------------------------------------------------------------- entries

  driverName(driverId: string): string {
    const d = this.allDrivers().find((x) => x.id === driverId);
    return d ? formatDriverName(d) : driverId;
  }

  isLegendDriver(driverId: string): boolean {
    return !!this.allDrivers().find((x) => x.id === driverId)?.isLegend;
  }

  carName(carId: string): string {
    return this.allCars().find((c) => c.id === carId)?.name ?? carId;
  }

  carColor(carId: string): string {
    return this.allCars().find((c) => c.id === carId)?.colorHex ?? '#888';
  }

  onEntryDriverChange(driverId: string): void {
    this.entryDriverId.set(driverId);
    const driver = this.allDrivers().find((d) => d.id === driverId);
    if (!driver) return;
    const free = new Set(
      this.entryCarOptions()
        .filter((o) => !o.disabled)
        .map((o) => o.value)
    );
    if (driver.isLegend) {
      this.entryCarId.set(
        driver.fixedCarId && free.has(driver.fixedCarId) ? driver.fixedCarId : ''
      );
    } else if (
      !this.entryCarId() ||
      !free.has(this.entryCarId())
    ) {
      const fav = driver.favoriteCarId;
      this.entryCarId.set(fav && free.has(fav) ? fav : '');
    }
    if (this.entryNumber() == null && driver.favoriteNumber != null) {
      this.entryNumber.set(driver.favoriteNumber);
    }
    if (!this.entryAbbreviation().trim() && driver.favoriteAbbreviation) {
      this.entryAbbreviation.set(driver.favoriteAbbreviation);
    }
    if (this.entryFieldError('driver')) this.validateEntryField('driver');
    if (this.entryFieldError('car')) this.validateEntryField('car');
  }

  resetEntryForm(): void {
    this.editingEntryId.set(null);
    this.entryDriverId.set('');
    this.entryCarId.set('');
    this.entryNumber.set(null);
    this.entryAbbreviation.set('');
    this.entryError.set(null);
    this.entryFieldErrors.set({});
  }

  startEditEntry(entry: ChampionshipEntry): void {
    if (!this.canEditEntries()) return;
    this.editingEntryId.set(entry.id);
    this.entryDriverId.set(entry.driverId);
    this.entryCarId.set(entry.carId);
    this.entryNumber.set(entry.number);
    this.entryAbbreviation.set(entry.abbreviation);
    this.entryError.set(null);
    this.entryFieldErrors.set({});
  }

  entryFieldError(field: string): string | null {
    return this.entryFieldErrors()[field] ?? null;
  }

  validateEntryField(
    field: 'driver' | 'car' | 'number' | 'abbreviation'
  ): boolean {
    let message: string | null = null;
    if (field === 'driver' && !this.entryDriverId()) {
      message = this.i18n.t('common.fieldRequired');
    }
    if (field === 'car') {
      const driver = this.selectedEntryDriver();
      const carId = this.entryCarId();
      if (!carId) {
        message = this.i18n.t('common.fieldRequired');
      } else if (
        driver?.isLegend &&
        driver.fixedCarId &&
        carId !== driver.fixedCarId
      ) {
        message = this.i18n.t('championships.errorLegendCar');
      }
    }
    if (field === 'number') {
      const number = Number(this.entryNumber());
      if (!Number.isInteger(number) || number < 1) {
        message = this.i18n.t('championships.errorEntryNumber');
      }
    }
    if (field === 'abbreviation' && !this.entryAbbreviation().trim()) {
      message = this.i18n.t('championships.errorEntryAbbreviation');
    }
    this.entryFieldErrors.update((errors) => {
      const next = { ...errors };
      if (message) next[field] = message;
      else delete next[field];
      return next;
    });
    return !message;
  }

  private validateEntryFields(): boolean {
    const driverOk = this.validateEntryField('driver');
    const carOk = this.validateEntryField('car');
    const numberOk = this.validateEntryField('number');
    const abbrOk = this.validateEntryField('abbreviation');
    return driverOk && carOk && numberOk && abbrOk;
  }

  private async validateEntryDraft(
    c: Championship
  ): Promise<{ driverId: string; carId: string; number: number; abbreviation: string } | null> {
    if (!this.validateEntryFields()) return null;

    const driver = this.selectedEntryDriver()!;
    const carId = this.entryCarId();
    const number = Number(this.entryNumber());
    const abbreviation = this.entryAbbreviation().trim().toUpperCase();
    const others = this.entries().filter((e) => e.driverId !== driver.id);

    if (others.some((e) => e.carId === carId)) {
      this.entryFieldErrors.update((errors) => ({
        ...errors,
        car: this.i18n.t('championships.errorEntryCarTaken'),
      }));
      return null;
    }
    if (others.some((e) => e.number === number)) {
      this.entryFieldErrors.update((errors) => ({
        ...errors,
        number: this.i18n.t('championships.errorEntryNumberTaken'),
      }));
      return null;
    }
    if (others.some((e) => e.abbreviation.toUpperCase() === abbreviation)) {
      this.entryFieldErrors.update((errors) => ({
        ...errors,
        abbreviation: this.i18n.t('championships.errorEntryAbbreviationTaken'),
      }));
      return null;
    }
    if (number === 1 && !driver.isLegend) {
      const champion = await this.championshipsService.getPreviousSeriesChampionDriverId(
        c.seriesId,
        c.editionNumber
      );
      this.previousChampionId.set(champion);
      if (champion !== driver.id) {
        this.entryFieldErrors.update((errors) => ({
          ...errors,
          number: this.i18n.t('championships.errorNumberOne'),
        }));
        return null;
      }
    }
    return { driverId: driver.id, carId, number, abbreviation };
  }

  async saveEntry(): Promise<void> {
    const c = this.championship();
    if (!c || !this.canEditEntries()) return;
    this.entryError.set(null);
    this.savingEntry.set(true);
    try {
      const draft = await this.validateEntryDraft(c);
      if (!draft) {
        queueMicrotask(() => {
          const focusId = this.entryFieldError('driver')
            ? 'entryDriver'
            : this.entryFieldError('car')
              ? 'entryCar'
              : this.entryFieldError('number')
                ? 'entryNumber'
                : 'entryAbbr';
          document.getElementById(focusId)?.focus();
        });
        return;
      }
      await this.championshipsService.upsertEntry(c.id, draft);
      this.resetEntryForm();
      await this.refreshEntries(c.id);
    } catch (err) {
      this.entryError.set(toUserMessage(err, this.i18n.t('common.saveFailed')));
    } finally {
      this.savingEntry.set(false);
    }
  }

  async deleteEntry(entry: ChampionshipEntry): Promise<void> {
    const c = this.championship();
    if (!c || !this.canEditEntries()) return;
    const entryLabel = `#${entry.number} ${entry.abbreviation} · ${this.driverName(entry.driverId)}`;
    const confirmed = await this.confirmDialog.confirm({
      title: this.i18n.t('common.confirmDeleteTitle'),
      message: this.i18n.t('common.confirmDeleteMessage', { name: entryLabel }),
      confirmLabel: this.i18n.t('championships.deleteBtn'),
      cancelLabel: this.i18n.t('common.cancel'),
      danger: true,
    });
    if (!confirmed) return;
    this.entryError.set(null);
    try {
      await this.championshipsService.removeEntry(c.id, entry.id);
      if (this.editingEntryId() === entry.id) this.resetEntryForm();
      await this.refreshEntries(c.id);
    } catch (err) {
      this.entryError.set(toUserMessage(err, this.i18n.t('common.deleteFailed')));
    }
  }

  upgradeName(id: string): string {
    return this.upgrades().find((u) => u.id === id)?.name ?? id;
  }

  entryUpgrades(entry: ChampionshipEntry): GarageUpgrade[] {
    const ids = entry.garageUpgradeIds ?? [];
    const byId = new Map(this.upgrades().map((u) => [u.id, u]));
    return ids
      .map((id) => byId.get(id))
      .filter((u): u is GarageUpgrade => !!u);
  }

  readonly garagePickerFiltered = computed(() => {
    const q = this.garagePickerSearch().trim().toLowerCase();
    const set = this.garagePickerSet();
    const tier = this.garagePickerTier();
    return this.upgrades().filter((u) => {
      if (set && u.set !== set) return false;
      if (tier && u.tier !== tier) return false;
      if (!q) return true;
      const hay = [u.name, u.summary, u.ruleText, ...u.tags]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  });

  openGaragePicker(entry: ChampionshipEntry): void {
    if (!this.canEditEntries() || this.isLegendDriver(entry.driverId)) return;
    this.garagePickerEntryId.set(entry.id);
    this.garagePickerDraftIds.set([...(entry.garageUpgradeIds ?? [])]);
    this.garagePickerSearch.set('');
    this.garagePickerSet.set('');
    this.garagePickerTier.set('');
    this.entryError.set(null);
  }

  closeGaragePicker(): void {
    if (this.garagePickerSaving()) return;
    this.garagePickerEntryId.set(null);
    this.garagePickerDraftIds.set([]);
    this.garagePickerSearch.set('');
    this.garagePickerSet.set('');
    this.garagePickerTier.set('');
  }

  private resetGaragePickerState(): void {
    this.garagePickerEntryId.set(null);
    this.garagePickerDraftIds.set([]);
    this.garagePickerSearch.set('');
    this.garagePickerSet.set('');
    this.garagePickerTier.set('');
  }

  isDraftUpgradeSelected(upgradeId: string): boolean {
    return this.garagePickerDraftIds().includes(upgradeId);
  }

  toggleDraftUpgrade(upgradeId: string, checked: boolean): void {
    this.garagePickerDraftIds.update((ids) => {
      if (checked) {
        return ids.includes(upgradeId) ? ids : [...ids, upgradeId];
      }
      return ids.filter((id) => id !== upgradeId);
    });
  }

  async applyGaragePicker(): Promise<void> {
    const c = this.championship();
    const entryId = this.garagePickerEntryId();
    const entry = this.entries().find((e) => e.id === entryId);
    if (
      !c ||
      !entryId ||
      !entry ||
      this.isLegendDriver(entry.driverId) ||
      !this.canEditEntries() ||
      this.garagePickerSaving()
    ) {
      return;
    }
    this.garagePickerSaving.set(true);
    this.entryError.set(null);
    try {
      const updated = await this.championshipsService.setEntryUpgrades(
        c.id,
        entryId,
        this.garagePickerDraftIds()
      );
      this.entries.update((list) =>
        list.map((e) => (e.id === updated.id ? updated : e))
      );
      this.resetGaragePickerState();
    } catch (err) {
      this.entryError.set(
        toUserMessage(err, this.i18n.t('championships.entryGarageSaveFailed'))
      );
    } finally {
      this.garagePickerSaving.set(false);
    }
  }

  async removeEntryUpgrade(
    entry: ChampionshipEntry,
    upgradeId: string
  ): Promise<void> {
    const c = this.championship();
    if (!c || !this.canEditEntries() || this.isLegendDriver(entry.driverId)) {
      return;
    }
    const next = (entry.garageUpgradeIds ?? []).filter((id) => id !== upgradeId);
    this.entryError.set(null);
    try {
      const updated = await this.championshipsService.setEntryUpgrades(
        c.id,
        entry.id,
        next
      );
      this.entries.update((list) =>
        list.map((e) => (e.id === updated.id ? updated : e))
      );
    } catch (err) {
      this.entryError.set(
        toUserMessage(err, this.i18n.t('championships.entryGarageSaveFailed'))
      );
    }
  }

  private async refreshEntries(championshipId: string): Promise<void> {
    const [entries, carIds] = await Promise.all([
      this.championshipsService.listEntries(championshipId),
      this.championshipsService.listCars(championshipId),
    ]);
    this.entries.set(entries);
    this.championshipCarIds.set(carIds);
  }

  setCalendarView(view: CalendarView): void {
    this.calendarView.set(view);
  }

  async addRound(): Promise<void> {
    const c = this.championship();
    if (!c || !this.canEditEntries() || this.addingRound()) return;
    const nextRound =
      Math.max(0, ...this.races().map((r) => r.roundNumber ?? 0)) + 1;
    this.error.set(null);
    this.addingRound.set(true);
    try {
      await this.championshipsService.addPlannedRounds(c.id, [
        { roundNumber: nextRound },
      ]);
      await this.load(c.id);
    } catch (err) {
      this.error.set(toUserMessage(err, this.i18n.t('common.saveFailed')));
    } finally {
      this.addingRound.set(false);
    }
  }

  startEditPlanned(race: Race): void {
    if (!this.canEditEntries() || race.status !== 'planned') return;
    this.editingPlannedId.set(race.id);
    this.editTrackId.set(race.trackId ?? '');
  }

  cancelEditPlanned(): void {
    this.editingPlannedId.set(null);
    this.editTrackId.set('');
  }

  async savePlannedTrack(): Promise<void> {
    const raceId = this.editingPlannedId();
    if (!raceId || !this.canEditEntries() || this.savingPlanned()) return;
    this.error.set(null);
    this.savingPlanned.set(true);
    try {
      const trackId = this.editTrackId().trim();
      await this.championshipsService.updatePlannedRaceTrack(
        raceId,
        trackId || null
      );
      this.cancelEditPlanned();
      const id = this.championship()?.id;
      if (id) await this.load(id);
    } catch (err) {
      this.error.set(toUserMessage(err, this.i18n.t('common.saveFailed')));
    } finally {
      this.savingPlanned.set(false);
    }
  }

  finishInRace(driverId: string, race: Race): string {
    if (race.status !== 'completed') return '—';
    const prog = this.progression();
    const idx = prog.rounds.findIndex((r) => r.raceId === race.id);
    if (idx < 0) return '—';
    const series = prog.series.find((s) => s.driverId === driverId);
    if (!series) return '—';
    const pos = series.finishPositionByRound[idx];
    return pos == null ? '—' : String(pos);
  }

  shortTrackLabel(race: Race): string {
    const name = this.trackName(race.trackId);
    if (name === '—') return `E${race.roundNumber ?? '?'}`;
    return name.length > 14 ? `${name.slice(0, 12)}…` : name;
  }

  async load(id: string): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const championship = await this.championshipsService.getById(id);
      if (!championship) throw new Error('Championship not found.');
      const [
        races,
        standings,
        constructors,
        progression,
        hall,
        tracks,
        entries,
        carIds,
        drivers,
        cars,
        upgrades,
        previousChampionId,
      ] = await Promise.all([
        this.championshipsService.listRaces(id),
        this.championshipsService.getStandings(id),
        this.championshipsService.getConstructorStandings(id),
        this.championshipsService.getProgression(id),
        this.championshipsService.getSeriesChampions(championship.seriesId),
        this.tracksService.list(),
        this.championshipsService.listEntries(id),
        this.championshipsService.listCars(id),
        this.driversService.list(),
        this.carsService.list(),
        this.garageService.list(),
        this.championshipsService.getPreviousSeriesChampionDriverId(
          championship.seriesId,
          championship.editionNumber
        ),
      ]);
      this.championship.set(championship);
      this.races.set(races);
      // Reloading standings drops any previously computed title-fight flags.
      this.standings.set(standings);
      this.constructorStandings.set(constructors);
      this.entries.set(entries);
      this.championshipCarIds.set(carIds);
      this.allDrivers.set(drivers);
      this.allCars.set(cars);
      this.upgrades.set(upgrades);
      this.previousChampionId.set(previousChampionId);
      this.progression.set(progression);
      this.hall.set(hall);
      this.tracks.set(tracks);
    } catch {
      this.error.set(this.i18n.t('common.loadFailed'));
    } finally {
      this.loading.set(false);
    }
  }

  async reload(): Promise<void> {
    const id = this.championship()?.id ?? this.route.snapshot.paramMap.get('id');
    if (id) await this.load(id);
  }

  async openRaceResults(race: Race): Promise<void> {
    if (race.status !== 'completed') return;
    this.raceModal.set({ race, results: [], loading: true });
    try {
      const [raw, drivers, cars] = await Promise.all([
        this.racesService.listResultsByRace(race.id),
        this.driversService.list(),
        this.carsService.list(),
      ]);
      const results: RaceResultDetailRow[] = raw.map((r) => {
        const driver = drivers.find((d) => d.id === r.driverId);
        const car = cars.find((c) => c.id === r.carId);
        return {
          driverId: r.driverId,
          driverName: driver?.name ?? r.driverId,
          nickname: driver?.nickname,
          carId: r.carId,
          carName: car?.name ?? r.carId,
          carColorHex: car?.colorHex,
          gridPosition: r.gridPosition,
          position: r.position,
          pointsAwarded: r.pointsAwarded,
          driverOfTheDay: r.driverOfTheDay,
        };
      });
      this.raceModal.set({ race, results, loading: false });
    } catch (err) {
      this.raceModal.set(null);
      this.error.set(toUserMessage(err, this.i18n.t('common.loadFailed')));
    }
  }

  closeRaceModal(): void {
    this.raceModal.set(null);
  }

  editRace(race: Race): void {
    const championship = this.championship();
    if (!championship || !this.canEditEntries()) return;
    this.closeRaceModal();
    void this.router.navigate(['/log-race'], {
      queryParams: {
        championshipId: championship.id,
        raceId: race.id,
      },
    });
  }

  async cancelRace(race: Race): Promise<void> {
    if (!this.canEditEntries()) return;
    if (race.status === 'completed' || race.status === 'cancelled') return;
    const roundLabel = `${this.i18n.t('championships.round')} ${race.roundNumber} · ${this.trackName(race.trackId)}`;
    const result = await this.confirmDialog.confirmDetailed({
      title: this.i18n.t('championships.cancelRace'),
      message: this.i18n.t('common.confirmDeleteMessage', { name: roundLabel }),
      confirmLabel: this.i18n.t('championships.cancelRace'),
      cancelLabel: this.i18n.t('common.cancel'),
      danger: true,
      reasonLabel: this.i18n.t('championships.cancelReason'),
      reasonPlaceholder: this.i18n.t('championships.cancelReasonPlaceholder'),
    });
    if (!result.confirmed) return;
    this.error.set(null);
    try {
      await this.racesService.cancelRace(race.id, result.reason || undefined);
      const id = this.championship()?.id;
      if (id) await this.load(id);
    } catch (err) {
      this.error.set(toUserMessage(err, this.i18n.t('common.actionFailed')));
    }
  }

  async deleteRace(race: Race): Promise<void> {
    if (!this.canEditEntries()) return;
    const roundLabel = `${this.i18n.t('championships.round')} ${race.roundNumber} · ${this.trackName(race.trackId)}`;
    const confirmed = await this.confirmDialog.confirm({
      title: this.i18n.t('championships.deleteRace'),
      message: this.i18n.t('races.deleteMessage', { name: roundLabel }),
      confirmLabel: this.i18n.t('championships.deleteRace'),
      cancelLabel: this.i18n.t('common.cancel'),
      danger: true,
    });
    if (!confirmed) return;
    this.error.set(null);
    try {
      await this.racesService.deleteRace(race.id);
      const id = this.championship()?.id;
      if (id) await this.load(id);
    } catch (err) {
      this.error.set(toUserMessage(err, this.i18n.t('common.deleteFailed')));
    }
  }

  async finalize(): Promise<void> {
    const c = this.championship();
    if (!c || this.finalizing()) return;
    const confirmed = await this.confirmDialog.confirm({
      title: this.i18n.t('championships.confirmFinalizeTitle'),
      message: this.i18n.t('championships.confirmFinalizeMessage', { name: c.name }),
      confirmLabel: this.i18n.t('logRace.finalizeConfirm'),
      cancelLabel: this.i18n.t('common.cancel'),
      danger: false,
    });
    if (!confirmed) return;
    this.error.set(null);
    this.finalizing.set(true);
    try {
      await this.championshipsService.finalizeChampionship(c.id);
      await this.load(c.id);
    } catch (err) {
      this.error.set(toUserMessage(err, this.i18n.t('common.actionFailed')));
    } finally {
      this.finalizing.set(false);
    }
  }

  closeRaffle(): void {
    const wasOpen = !!this.raffleRaceId;
    this.raffleRaceId = null;
    if (wasOpen) {
      const id = this.championship()?.id;
      if (id) void this.load(id);
    }
  }

  async onTrackRaffled(trackId: string): Promise<void> {
    if (!this.raffleRaceId) return;
    try {
      await this.championshipsService.updatePlannedRaceTrack(
        this.raffleRaceId,
        trackId
      );
      if (this.editingPlannedId() === this.raffleRaceId) {
        this.editTrackId.set(trackId);
      }
    } catch (err) {
      this.error.set(toUserMessage(err, this.i18n.t('common.saveFailed')));
      this.raffleRaceId = null;
    }
  }

  private buildTicks(max: number): number[] {
    if (max <= 5) return Array.from({ length: max + 1 }, (_, i) => i);
    const step = Math.max(1, Math.ceil(max / 5));
    const ticks: number[] = [];
    for (let v = 0; v <= max; v += step) ticks.push(v);
    if (ticks[ticks.length - 1] !== max) ticks.push(max);
    return ticks;
  }
}
