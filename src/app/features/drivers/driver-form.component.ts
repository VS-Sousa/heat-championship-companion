import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Car } from '../../core/models/domain.models';
import { CarsService } from '../../core/services/cars.service';
import { DriversService } from '../../core/services/drivers.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { SearchableSelectComponent } from '../../shared/components/searchable-select/searchable-select.component';
import { SkeletonComponent } from '../../shared/components/skeleton/skeleton.component';
import { toUserMessage } from '../../core/utils/user-facing-error';
import { HasUnsavedChanges } from '../../core/guards/unsaved-changes.guard';

@Component({
  selector: 'app-driver-form',
  standalone: true,
  imports: [FormsModule, RouterLink, TranslatePipe, SearchableSelectComponent, SkeletonComponent],
  templateUrl: './driver-form.component.html',
  styleUrl: './drivers.component.css',
})
export class DriverFormComponent implements OnInit, HasUnsavedChanges {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly driversService = inject(DriversService);
  private readonly carsService = inject(CarsService);
  private readonly i18n = inject(I18nService);

  readonly editingId: string | null = this.route.snapshot.paramMap.get('id');
  readonly isEdit = this.editingId !== null;

  readonly cars = signal<Car[]>([]);
  readonly error = signal<string | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly notFound = signal(false);
  readonly fieldErrors = signal<Record<string, string>>({});

  readonly carOptions = computed(() =>
    this.cars().map((car) => ({ value: car.id, label: car.name }))
  );

  name = '';
  nickname = '';
  isLegend = false;
  fixedCarId = '';
  favoriteCarId = '';
  favoriteNumber: number | null = null;
  favoriteAbbreviation = '';

  private pristineSnapshot = '';
  private bypassUnsavedCheck = false;

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const cars = await this.carsService.list();
      this.cars.set(cars);

      if (this.editingId) {
        const drivers = await this.driversService.list();
        const driver = drivers.find((d) => d.id === this.editingId);
        if (!driver) {
          this.notFound.set(true);
          this.error.set(this.i18n.t('common.loadFailed'));
          return;
        }
        this.name = driver.name;
        this.nickname = driver.nickname ?? '';
        this.isLegend = driver.isLegend;
        this.fixedCarId = driver.fixedCarId ?? '';
        this.favoriteCarId = driver.favoriteCarId ?? '';
        this.favoriteNumber = driver.favoriteNumber ?? null;
        this.favoriteAbbreviation = driver.favoriteAbbreviation ?? '';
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
      nickname: this.nickname,
      isLegend: this.isLegend,
      fixedCarId: this.fixedCarId,
      favoriteCarId: this.favoriteCarId,
      favoriteNumber: this.favoriteNumber,
      favoriteAbbreviation: this.favoriteAbbreviation,
    });
  }

  hasUnsavedChanges(): boolean {
    if (this.bypassUnsavedCheck || this.loading()) return false;
    return this.captureSnapshot() !== this.pristineSnapshot;
  }

  carColor(id?: string): string {
    if (!id) return 'transparent';
    return this.cars().find((c) => c.id === id)?.colorHex ?? 'transparent';
  }

  fieldError(field: string): string | null {
    return this.fieldErrors()[field] ?? null;
  }

  validateField(field: 'name' | 'fixedCarId'): boolean {
    let message: string | null = null;
    if (field === 'name' && !this.name.trim()) {
      message = this.i18n.t('common.fieldRequired');
    }
    if (field === 'fixedCarId' && this.isLegend && !this.fixedCarId) {
      message = this.i18n.t('championships.errorLegendCar');
    }
    this.fieldErrors.update((errors) => {
      const next = { ...errors };
      if (message) next[field] = message;
      else delete next[field];
      return next;
    });
    return !message;
  }

  private validateForm(): boolean {
    const nameOk = this.validateField('name');
    const carOk = this.validateField('fixedCarId');
    return nameOk && carOk;
  }

  async save(): Promise<void> {
    if (this.saving()) return;
    this.error.set(null);
    if (!this.validateForm()) {
      queueMicrotask(() => {
        const first =
          document.getElementById(this.fieldError('name') ? 'driverName' : 'fixedCar') ??
          document.getElementById('driverName');
        first?.focus();
      });
      return;
    }
    this.saving.set(true);
    try {
      const favoriteCarId =
        this.isLegend && this.fixedCarId
          ? this.fixedCarId
          : this.favoriteCarId || undefined;

      const favoriteNumber =
        this.favoriteNumber !== null &&
        Number.isInteger(this.favoriteNumber) &&
        this.favoriteNumber >= 1
          ? this.favoriteNumber
          : undefined;
      const favoriteAbbreviation =
        this.favoriteAbbreviation.trim().toUpperCase() || undefined;

      const payload = {
        name: this.name.trim(),
        nickname: this.nickname.trim() || undefined,
        isLegend: this.isLegend,
        fixedCarId: this.isLegend ? this.fixedCarId : undefined,
        favoriteCarId,
        favoriteNumber,
        favoriteAbbreviation,
      };

      if (this.editingId) {
        await this.driversService.update(this.editingId, payload);
      } else {
        await this.driversService.create(payload);
      }
      this.bypassUnsavedCheck = true;
      await this.router.navigate(['/drivers']);
    } catch (err) {
      this.error.set(toUserMessage(err, this.i18n.t('common.saveFailed')));
    } finally {
      this.saving.set(false);
    }
  }
}