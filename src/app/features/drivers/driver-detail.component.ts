import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  BreakdownStatRow,
  Driver,
  HeadToHeadRow,
  ResultHistoryRow,
  TitleWin,
} from '../../core/models/domain.models';
import { DriversService } from '../../core/services/drivers.service';
import { RacesService } from '../../core/services/races.service';
import { ChampionshipsService } from '../../core/services/championships.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { formatDriverName } from '../../core/utils/driver-display';

@Component({
  selector: 'app-driver-detail',
  standalone: true,
  imports: [RouterLink, TranslatePipe],
  templateUrl: './driver-detail.component.html',
})
export class DriverDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly driversService = inject(DriversService);
  private readonly racesService = inject(RacesService);
  private readonly championshipsService = inject(ChampionshipsService);
  private readonly i18n = inject(I18nService);

  readonly driver = signal<Driver | null>(null);
  readonly history = signal<ResultHistoryRow[]>([]);
  readonly byCar = signal<BreakdownStatRow[]>([]);
  readonly byTrack = signal<BreakdownStatRow[]>([]);
  readonly titles = signal<TitleWin[]>([]);
  readonly duels = signal<HeadToHeadRow[]>([]);
  readonly best = signal<{ position: number; racedAt?: string; trackName?: string } | null>(null);
  readonly error = signal<string | null>(null);
  readonly loading = signal(true);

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
      const [history, byCar, byTrack, titles, duels, best] = await Promise.all([
        this.racesService.getDriverResultHistory(this.driverId),
        this.racesService.getDriverBreakdownByCar(this.driverId),
        this.racesService.getDriverBreakdownByTrack(this.driverId),
        this.championshipsService.getDriverTitles(this.driverId),
        this.racesService.getDriverHeadToHead(this.driverId),
        this.racesService.getDriverBestFinish(this.driverId),
      ]);
      this.driver.set(driver);
      this.history.set(history);
      this.byCar.set(byCar);
      this.byTrack.set(byTrack);
      this.titles.set(titles);
      this.duels.set(duels);
      this.best.set(best);
    } catch {
      this.error.set(this.i18n.t('common.loadFailed'));
    } finally {
      this.loading.set(false);
    }
  }
}
