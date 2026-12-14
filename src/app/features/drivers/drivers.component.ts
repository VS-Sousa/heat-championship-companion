import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Association, Car, Driver } from '../../core/models/domain.models';
import { AssociationsService } from '../../core/services/associations.service';
import { CarsService } from '../../core/services/cars.service';
import { DriversService } from '../../core/services/drivers.service';
import { SessionService } from '../../core/services/session.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { formatDriverName } from '../../core/utils/driver-display';
import {
  DriverKindFilter,
  DriverKindFilterComponent,
} from '../../shared/components/driver-kind-filter/driver-kind-filter.component';
import { SearchableSelectComponent } from '../../shared/components/searchable-select/searchable-select.component';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { DialogEscDirective } from '../../shared/directives/dialog-esc.directive';

@Component({
  selector: 'app-drivers',
  standalone: true,
  imports: [
    FormsModule,
    TranslatePipe,
    RouterLink,
    DriverKindFilterComponent,
    SearchableSelectComponent,
    EmptyStateComponent,
    DialogEscDirective,
  ],
  templateUrl: './drivers.component.html',
  styleUrl: './drivers.component.css',
})
export class DriversComponent implements OnInit {
  private readonly driversService = inject(DriversService);
  private readonly carsService = inject(CarsService);
  private readonly associationsService = inject(AssociationsService);
  private readonly i18n = inject(I18nService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  readonly session = inject(SessionService);

  readonly drivers = signal<Driver[]>([]);
  readonly cars = signal<Car[]>([]);
  readonly associations = signal<Association[]>([]);
  /** associationId → member driver ids */
  readonly membership = signal<Record<string, string[]>>({});
  readonly associationFilter = signal('');
  readonly error = signal<string | null>(null);
  readonly success = signal<string | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly formOpen = signal(false);
  readonly listFilter = signal<DriverKindFilter>('human');

  readonly filteredDrivers = computed(() => {
    const filter = this.listFilter();
    const associationId = this.associationFilter();
    let list = this.drivers();
    if (filter === 'human') list = list.filter((d) => !d.isLegend);
    else if (filter === 'legend') list = list.filter((d) => d.isLegend);
    if (associationId) {
      const members = new Set(this.membership()[associationId] ?? []);
      list = list.filter((d) => members.has(d.id));
    }
    return list;
  });

  readonly associationOptions = computed(() => {
    this.i18n.lang();
    return [
      { value: '', label: this.i18n.t('drivers.filterAllAssociations') },
      ...this.associations().map((a) => ({ value: a.id, label: a.name })),
    ];
  });

  readonly carOptions = computed(() =>
    this.cars().map((car) => ({ value: car.id, label: car.name }))
  );

  editingId: string | null = null;
  name = '';
  nickname = '';
  isLegend = false;
  fixedCarId = '';
  favoriteCarId = '';
  favoriteNumber: number | null = null;
  favoriteAbbreviation = '';

  readonly formatDriverName = formatDriverName;

  async ngOnInit(): Promise<void> {
    await this.reload();
  }

  async reload(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const [drivers, cars, associations] = await Promise.all([
        this.driversService.list(),
        this.carsService.list(),
        this.associationsService.list(),
      ]);
      this.drivers.set(drivers);
      this.cars.set(cars);
      this.associations.set(associations);
      const membership: Record<string, string[]> = {};
      await Promise.all(
        associations.map(async (a) => {
          membership[a.id] = await this.associationsService.listMemberIds(a.id);
        })
      );
      this.membership.set(membership);
    } catch {
      this.error.set(this.i18n.t('common.loadFailed'));
    } finally {
      this.loading.set(false);
    }
  }

  carName(id?: string): string {
    if (!id) return '—';
    return this.cars().find((c) => c.id === id)?.name ?? 'Missing car';
  }

  carColor(id?: string): string {
    if (!id) return 'transparent';
    return this.cars().find((c) => c.id === id)?.colorHex ?? 'transparent';
  }

  resetForm(): void {
    this.editingId = null;
    this.name = '';
    this.nickname = '';
    this.isLegend = false;
    this.fixedCarId = '';
    this.favoriteCarId = '';
    this.favoriteNumber = null;
    this.favoriteAbbreviation = '';
  }

  startCreate(): void {
    this.resetForm();
    this.success.set(null);
    this.formOpen.set(true);
  }

  startEdit(driver: Driver): void {
    this.editingId = driver.id;
    this.name = driver.name;
    this.nickname = driver.nickname ?? '';
    this.isLegend = driver.isLegend;
    this.fixedCarId = driver.fixedCarId ?? '';
    this.favoriteCarId = driver.favoriteCarId ?? '';
    this.favoriteNumber = driver.favoriteNumber ?? null;
    this.favoriteAbbreviation = driver.favoriteAbbreviation ?? '';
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
      if (!this.name.trim()) {
        throw new Error(this.i18n.t('championships.errorNameRequired'));
      }
      if (this.isLegend && !this.fixedCarId) {
        throw new Error(this.i18n.t('championships.errorLegendCar'));
      }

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
      this.closeForm();
      this.success.set(this.i18n.t('common.saved'));
      await this.reload();
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : this.i18n.t('common.saveFailed'));
    } finally {
      this.saving.set(false);
    }
  }

  async remove(driver: Driver): Promise<void> {
    const displayName = formatDriverName(driver);
    const confirmed = await this.confirmDialog.confirm({
      title: this.i18n.t('common.confirmDeleteTitle'),
      message: this.i18n.t('common.confirmDeleteMessage', { name: displayName }),
      confirmLabel: this.i18n.t('drivers.deleteBtn'),
      cancelLabel: this.i18n.t('common.cancel'),
      danger: true,
    });
    if (!confirmed) return;
    this.error.set(null);
    try {
      await this.driversService.remove(driver.id);
      this.success.set(this.i18n.t('common.deleted'));
      await this.reload();
    } catch {
      this.error.set(this.i18n.t('common.deleteFailed'));
    }
  }
}