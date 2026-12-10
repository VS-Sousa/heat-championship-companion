import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Car } from '../../core/models/domain.models';
import { CarsService } from '../../core/services/cars.service';
import { SessionService } from '../../core/services/session.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { ColorInputComponent } from '../../shared/components/color-input/color-input.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { DialogEscDirective } from '../../shared/directives/dialog-esc.directive';

@Component({
  selector: 'app-cars',
  standalone: true,
  imports: [
    FormsModule,
    TranslatePipe,
    RouterLink,
    EmptyStateComponent,
    DialogEscDirective,
    ColorInputComponent,
  ],
  templateUrl: './cars.component.html',
  styleUrl: './cars.component.css',
})
export class CarsComponent implements OnInit {
  private readonly carsService = inject(CarsService);
  private readonly i18n = inject(I18nService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  readonly session = inject(SessionService);

  readonly cars = signal<Car[]>([]);
  readonly error = signal<string | null>(null);
  readonly success = signal<string | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly formOpen = signal(false);

  editingId: string | null = null;
  name = '';
  colorHex = '#E1221C';

  async ngOnInit(): Promise<void> {
    await this.reload();
  }

  async reload(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      this.cars.set(await this.carsService.list());
    } catch {
      this.error.set(this.i18n.t('common.loadFailed'));
    } finally {
      this.loading.set(false);
    }
  }

  resetForm(): void {
    this.editingId = null;
    this.name = '';
    this.colorHex = '#E1221C';
  }

  startCreate(): void {
    this.resetForm();
    this.success.set(null);
    this.formOpen.set(true);
  }

  startEdit(car: Car): void {
    this.editingId = car.id;
    this.name = car.name;
    this.colorHex = car.colorHex;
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
        colorHex: this.colorHex,
        colorKey: this.colorHex.toLowerCase(),
      };
      if (!payload.name) throw new Error(this.i18n.t('common.saveFailed'));
      if (this.editingId) {
        await this.carsService.update(this.editingId, payload);
      } else {
        await this.carsService.create(payload);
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

  async remove(car: Car): Promise<void> {
    const confirmed = await this.confirmDialog.confirm({
      title: this.i18n.t('common.confirmDeleteTitle'),
      message: this.i18n.t('common.confirmDeleteMessage', { name: car.name }),
      confirmLabel: this.i18n.t('cars.deleteBtn'),
      cancelLabel: this.i18n.t('common.cancel'),
      danger: true,
    });
    if (!confirmed) return;
    this.error.set(null);
    try {
      await this.carsService.remove(car.id);
      this.success.set(this.i18n.t('common.deleted'));
      await this.reload();
    } catch {
      this.error.set(this.i18n.t('common.deleteFailed'));
    }
  }
}
