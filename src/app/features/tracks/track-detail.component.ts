import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  Track,
  TrackCorner,
  TrackCarHistoryRow,
  TrackDriverHistoryRow,
} from '../../core/models/domain.models';
import { TracksService } from '../../core/services/tracks.service';
import { RacesService } from '../../core/services/races.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { countryLabel } from '../../core/data/countries';
import { SkeletonComponent } from '../../shared/components/skeleton/skeleton.component';

@Component({
  selector: 'app-track-detail',
  standalone: true,
  imports: [RouterLink, TranslatePipe, DecimalPipe, SkeletonComponent],
  templateUrl: './track-detail.component.html',
})
export class TrackDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly tracksService = inject(TracksService);
  private readonly racesService = inject(RacesService);
  private readonly i18n = inject(I18nService);

  readonly track = signal<Track | null>(null);
  readonly drivers = signal<TrackDriverHistoryRow[]>([]);
  readonly cars = signal<TrackCarHistoryRow[]>([]);
  readonly spinsByOrder = signal<Record<number, number>>({});
  readonly error = signal<string | null>(null);
  readonly loading = signal(true);
  private trackId: string | null = null;

  readonly cornersWithSpins = computed(() => {
    const corners = this.track()?.corners ?? [];
    const spins = this.spinsByOrder();
    return corners.map((corner: TrackCorner) => ({
      ...corner,
      spins: spins[corner.order] ?? 0,
    }));
  });

  countryText(value: string): string {
    return countryLabel(value, this.i18n.lang());
  }

  async ngOnInit(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) return;
    this.trackId = id;
    await this.reload();
  }

  async reload(): Promise<void> {
    if (!this.trackId) return;
    this.loading.set(true);
    this.error.set(null);
    try {
      const [track, drivers, cars, cornerSpins] = await Promise.all([
        this.tracksService.getById(this.trackId),
        this.racesService.getTrackDriverHistory(this.trackId),
        this.racesService.getTrackCarHistory(this.trackId),
        this.racesService.getTrackCornerSpins(this.trackId),
      ]);
      if (!track) throw new Error('Track not found.');
      this.track.set(track);
      this.drivers.set(drivers);
      this.cars.set(cars);
      this.spinsByOrder.set(
        Object.fromEntries(cornerSpins.map((row) => [row.order, row.spins]))
      );
    } catch {
      this.error.set(this.i18n.t('common.loadFailed'));
    } finally {
      this.loading.set(false);
    }
  }
}
