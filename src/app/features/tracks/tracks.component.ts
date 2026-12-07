import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Track, TrackCorner } from '../../core/models/domain.models';
import { TracksService } from '../../core/services/tracks.service';
import { SessionService } from '../../core/services/session.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { SearchableSelectComponent } from '../../shared/components/searchable-select/searchable-select.component';
import { countryLabel, countryOptions, resolveCountryCode } from '../../core/data/countries';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { DialogEscDirective } from '../../shared/directives/dialog-esc.directive';

@Component({
  selector: 'app-tracks',
  standalone: true,
  imports: [
    FormsModule,
    TranslatePipe,
    RouterLink,
    SearchableSelectComponent,
    EmptyStateComponent,
    DialogEscDirective,
  ],
  templateUrl: './tracks.component.html',
  styleUrl: './tracks.component.css',
})
export class TracksComponent implements OnInit {
  private readonly tracksService = inject(TracksService);
  private readonly i18n = inject(I18nService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  readonly session = inject(SessionService);

  readonly countryOptions = computed(() => countryOptions(this.i18n.lang()));

  readonly tracks = signal<Track[]>([]);
  readonly error = signal<string | null>(null);
  readonly success = signal<string | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly formOpen = signal(false);

  editingId: string | null = null;
  name = '';
  country = '';
  lengthSpaces: number | null = null;
  laps: number | null = null;
  corners: TrackCorner[] = [];

  async ngOnInit(): Promise<void> {
    await this.reload();
  }

  async reload(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      this.tracks.set(await this.tracksService.list());
    } catch {
      this.error.set(this.i18n.t('common.loadFailed'));
    } finally {
      this.loading.set(false);
    }
  }

  countryText(value: string): string {
    return countryLabel(value, this.i18n.lang());
  }

  addCorner(): void {
    this.corners = [
      ...this.corners,
      { order: this.corners.length + 1, name: '', maxSpeed: 0 },
    ];
  }

  removeCorner(index: number): void {
    this.corners = this.corners.filter((_, i) => i !== index);
  }

  resetForm(): void {
    this.editingId = null;
    this.name = '';
    this.country = '';
    this.lengthSpaces = null;
    this.laps = null;
    this.corners = [];
  }

  startCreate(): void {
    this.resetForm();
    this.success.set(null);
    this.formOpen.set(true);
  }

  startEdit(track: Track): void {
    this.editingId = track.id;
    this.name = track.name;
    this.country = resolveCountryCode(track.country) || track.country;
    this.lengthSpaces = track.lengthSpaces ?? null;
    this.laps = track.laps ?? null;
    this.corners = (track.corners ?? []).map((c) => ({ ...c }));
    this.success.set(null);
    this.formOpen.set(true);
  }

  closeForm(): void {
    this.formOpen.set(false);
    this.resetForm();
  }

  async save(): Promise<void> {
    if (this.saving()) return;
    this.error.set(null);
    this.saving.set(true);
    try {
      const payload = {
        name: this.name.trim(),
        country: this.country.trim(),
        lengthSpaces: this.lengthSpaces ? Number(this.lengthSpaces) : undefined,
        laps: this.laps ? Number(this.laps) : undefined,
        corners: this.corners
          .map((c, i) => ({
            order: Number(c.order) || i + 1,
            name: (c.name ?? '').trim(),
            maxSpeed: Number(c.maxSpeed) || 0,
          }))
          .sort((a, b) => a.order - b.order),
      };
      if (!payload.name || !payload.country) {
        throw new Error(this.i18n.t('common.saveFailed'));
      }
      if (this.editingId) {
        await this.tracksService.update(this.editingId, payload);
      } else {
        await this.tracksService.create(payload);
      }
      this.closeForm();
      this.success.set(this.i18n.t('common.saved'));
      await this.reload();
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : this.i18n.t('common.saveFailed'));
    } finally {
      this.saving.set(false);
    }
  }

  async remove(track: Track): Promise<void> {
    const confirmed = await this.confirmDialog.confirm({
      title: this.i18n.t('common.confirmDeleteTitle'),
      message: this.i18n.t('common.confirmDeleteMessage', { name: track.name }),
      confirmLabel: this.i18n.t('tracks.deleteBtn'),
      cancelLabel: this.i18n.t('common.cancel'),
      danger: true,
    });
    if (!confirmed) return;
    this.error.set(null);
    try {
      await this.tracksService.remove(track.id);
      this.success.set(this.i18n.t('common.deleted'));
      await this.reload();
    } catch {
      this.error.set(this.i18n.t('common.deleteFailed'));
    }
  }
}