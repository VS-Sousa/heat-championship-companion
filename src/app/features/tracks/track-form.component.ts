import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Track, TrackCorner } from '../../core/models/domain.models';
import { TracksService } from '../../core/services/tracks.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { SearchableSelectComponent } from '../../shared/components/searchable-select/searchable-select.component';
import { countryOptions, resolveCountryCode } from '../../core/data/countries';
import { SkeletonComponent } from '../../shared/components/skeleton/skeleton.component';
import { toUserMessage } from '../../core/utils/user-facing-error';
import { HasUnsavedChanges } from '../../core/guards/unsaved-changes.guard';

@Component({
  selector: 'app-track-form',
  standalone: true,
  imports: [FormsModule, RouterLink, TranslatePipe, SearchableSelectComponent, SkeletonComponent],
  templateUrl: './track-form.component.html',
  styleUrl: './tracks.component.css',
})
export class TrackFormComponent implements OnInit, HasUnsavedChanges {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly tracksService = inject(TracksService);
  private readonly i18n = inject(I18nService);

  readonly editingId: string | null = this.route.snapshot.paramMap.get('id');
  readonly isEdit = this.editingId !== null;

  readonly error = signal<string | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly notFound = signal(false);
  readonly fieldErrors = signal<Record<string, string>>({});

  readonly countryOptions = computed(() => countryOptions(this.i18n.lang()));

  name = '';
  country = '';
  lengthSpaces: number | null = null;
  laps: number | null = null;
  corners: TrackCorner[] = [];

  private pristineSnapshot = '';
  private bypassUnsavedCheck = false;

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      if (this.editingId) {
        const tracks = await this.tracksService.list();
        const track = tracks.find((t) => t.id === this.editingId);
        if (!track) {
          this.notFound.set(true);
          this.error.set(this.i18n.t('common.loadFailed'));
          return;
        }
        this.name = track.name;
        this.country = resolveCountryCode(track.country) || track.country;
        this.lengthSpaces = track.lengthSpaces ?? null;
        this.laps = track.laps ?? null;
        this.corners = (track.corners ?? []).map((c) => ({ ...c }));
      }
    } catch (err) {
      this.error.set(toUserMessage(err, this.i18n.t('common.loadFailed')));
    } finally {
      this.loading.set(false);
      this.pristineSnapshot = this.captureSnapshot();
    }
  }

  private captureSnapshot(): string {
    return JSON.stringify({
      name: this.name,
      country: this.country,
      lengthSpaces: this.lengthSpaces,
      laps: this.laps,
      corners: this.corners,
    });
  }

  hasUnsavedChanges(): boolean {
    if (this.bypassUnsavedCheck || this.loading()) return false;
    return this.captureSnapshot() !== this.pristineSnapshot;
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

  fieldError(field: string): string | null {
    return this.fieldErrors()[field] ?? null;
  }

  onCountryFocusOut(event: FocusEvent): void {
    const current = event.currentTarget as HTMLElement;
    const related = event.relatedTarget as Node | null;
    if (related && current.contains(related)) return;
    this.validateField('country');
  }

  validateField(field: 'name' | 'country'): boolean {
    let message: string | null = null;
    if (field === 'name' && !this.name.trim()) {
      message = this.i18n.t('common.fieldRequired');
    }
    if (field === 'country' && !this.country.trim()) {
      message = this.i18n.t('common.fieldRequired');
    }
    this.fieldErrors.update((errors) => {
      const next = { ...errors };
      if (message) next[field] = message;
      else delete next[field];
      return next;
    });
    return !message;
  }

  async save(): Promise<void> {
    if (this.saving()) return;
    this.error.set(null);
    const nameOk = this.validateField('name');
    const countryOk = this.validateField('country');
    if (!nameOk || !countryOk) {
      if (!nameOk) queueMicrotask(() => document.getElementById('trackName')?.focus());
      return;
    }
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
      if (this.editingId) {
        await this.tracksService.update(this.editingId, payload);
      } else {
        await this.tracksService.create(payload);
      }
      this.bypassUnsavedCheck = true;
      await this.router.navigate(['/tracks']);
    } catch (err) {
      this.error.set(toUserMessage(err, this.i18n.t('common.saveFailed')));
    } finally {
      this.saving.set(false);
    }
  }
}