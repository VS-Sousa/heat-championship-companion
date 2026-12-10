import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Association, Driver } from '../../core/models/domain.models';
import { AssociationsService } from '../../core/services/associations.service';
import { DriversService } from '../../core/services/drivers.service';
import { SessionService } from '../../core/services/session.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { formatDriverName } from '../../core/utils/driver-display';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { DialogEscDirective } from '../../shared/directives/dialog-esc.directive';

@Component({
  selector: 'app-associations',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    TranslatePipe,
    EmptyStateComponent,
    DialogEscDirective,
  ],
  templateUrl: './associations.component.html',
})
export class AssociationsComponent implements OnInit {
  private readonly associationsService = inject(AssociationsService);
  private readonly driversService = inject(DriversService);
  private readonly i18n = inject(I18nService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  readonly session = inject(SessionService);

  readonly associations = signal<Association[]>([]);
  readonly drivers = signal<Driver[]>([]);
  readonly memberCounts = signal<Record<string, number>>({});
  readonly selectedMemberIds = signal<string[]>([]);
  readonly error = signal<string | null>(null);
  readonly success = signal<string | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly formOpen = signal(false);

  readonly humanDrivers = computed(() => this.drivers().filter((d) => !d.isLegend));

  readonly formatDriverName = formatDriverName;

  editingId: string | null = null;
  name = '';

  async ngOnInit(): Promise<void> {
    await this.reload();
  }

  async reload(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const [associations, drivers] = await Promise.all([
        this.associationsService.list(),
        this.driversService.list(),
      ]);
      this.associations.set(associations);
      this.drivers.set(drivers);
      const counts: Record<string, number> = {};
      await Promise.all(
        associations.map(async (a) => {
          counts[a.id] = (await this.associationsService.listMemberIds(a.id)).length;
        })
      );
      for (const a of associations) counts[a.id] ??= 0;
      this.memberCounts.set(counts);
    } catch {
      this.error.set(this.i18n.t('common.loadFailed'));
    } finally {
      this.loading.set(false);
    }
  }

  resetForm(): void {
    this.editingId = null;
    this.name = '';
    this.selectedMemberIds.set([]);
  }

  startCreate(): void {
    this.resetForm();
    this.success.set(null);
    this.formOpen.set(true);
  }

  async startEdit(association: Association): Promise<void> {
    this.editingId = association.id;
    this.name = association.name;
    this.success.set(null);
    try {
      this.selectedMemberIds.set(
        await this.associationsService.listMemberIds(association.id)
      );
    } catch {
      this.error.set(this.i18n.t('common.loadFailed'));
      this.selectedMemberIds.set([]);
    }
    this.formOpen.set(true);
  }

  closeForm(): void {
    this.formOpen.set(false);
    this.resetForm();
  }

  isMember(driverId: string): boolean {
    return this.selectedMemberIds().includes(driverId);
  }

  toggleMember(driverId: string, checked: boolean): void {
    this.selectedMemberIds.update((ids) =>
      checked
        ? ids.includes(driverId)
          ? ids
          : [...ids, driverId]
        : ids.filter((id) => id !== driverId)
    );
  }

  async save(): Promise<void> {
    if (this.saving()) return;
    this.error.set(null);
    this.saving.set(true);
    try {
      const payload = {
        name: this.name.trim(),
      };
      if (!payload.name) {
        throw new Error(this.i18n.t('associations.errorRequired'));
      }
      const saved = this.editingId
        ? await this.associationsService.update(this.editingId, payload)
        : await this.associationsService.create(payload);
      await this.associationsService.setMembers(saved.id, this.selectedMemberIds());
      this.closeForm();
      this.success.set(this.i18n.t('common.saved'));
      await this.reload();
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : this.i18n.t('common.saveFailed'));
    } finally {
      this.saving.set(false);
    }
  }

  async remove(association: Association): Promise<void> {
    const confirmed = await this.confirmDialog.confirm({
      title: this.i18n.t('common.confirmDeleteTitle'),
      message: this.i18n.t('common.confirmDeleteMessage', { name: association.name }),
      confirmLabel: this.i18n.t('associations.deleteBtn'),
      cancelLabel: this.i18n.t('common.cancel'),
      danger: true,
    });
    if (!confirmed) return;
    this.error.set(null);
    try {
      await this.associationsService.remove(association.id);
      this.success.set(this.i18n.t('common.deleted'));
      await this.reload();
    } catch {
      this.error.set(this.i18n.t('common.deleteFailed'));
    }
  }
}