import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Driver } from '../../core/models/domain.models';
import { AssociationsService } from '../../core/services/associations.service';
import { DriversService } from '../../core/services/drivers.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { formatDriverName } from '../../core/utils/driver-display';
import { SkeletonComponent } from '../../shared/components/skeleton/skeleton.component';
import { toUserMessage } from '../../core/utils/user-facing-error';
import { HasUnsavedChanges } from '../../core/guards/unsaved-changes.guard';

@Component({
  selector: 'app-association-form',
  standalone: true,
  imports: [FormsModule, RouterLink, TranslatePipe, SkeletonComponent],
  templateUrl: './association-form.component.html',
})
export class AssociationFormComponent implements OnInit, HasUnsavedChanges {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly associationsService = inject(AssociationsService);
  private readonly driversService = inject(DriversService);
  private readonly i18n = inject(I18nService);

  readonly editingId: string | null = this.route.snapshot.paramMap.get('id');
  readonly isEdit = this.editingId !== null;

  readonly drivers = signal<Driver[]>([]);
  readonly selectedMemberIds = signal<string[]>([]);
  readonly memberSearch = signal('');
  readonly error = signal<string | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly notFound = signal(false);
  readonly fieldErrors = signal<Record<string, string>>({});

  readonly humanDrivers = computed(() => this.drivers().filter((d) => !d.isLegend));

  readonly filteredHumanDrivers = computed(() => {
    const q = this.memberSearch().trim().toLowerCase();
    const list = this.humanDrivers();
    if (!q) return list;
    return list.filter((d) => {
      const name = d.name.toLowerCase();
      const nick = (d.nickname ?? '').toLowerCase();
      const display = formatDriverName(d).toLowerCase();
      return name.includes(q) || nick.includes(q) || display.includes(q);
    });
  });

  readonly formatDriverName = formatDriverName;

  name = '';

  private pristineSnapshot = '';
  private bypassUnsavedCheck = false;

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const drivers = await this.driversService.list();
      this.drivers.set(drivers);

      if (this.editingId) {
        const associations = await this.associationsService.list();
        const association = associations.find((a) => a.id === this.editingId);
        if (!association) {
          this.notFound.set(true);
          this.error.set(this.i18n.t('common.loadFailed'));
          return;
        }
        this.name = association.name;
        this.selectedMemberIds.set(
          await this.associationsService.listMemberIds(association.id)
        );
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
      selectedMemberIds: [...this.selectedMemberIds()].sort(),
    });
  }

  hasUnsavedChanges(): boolean {
    if (this.bypassUnsavedCheck || this.loading()) return false;
    return this.captureSnapshot() !== this.pristineSnapshot;
  }

  fieldError(field: string): string | null {
    return this.fieldErrors()[field] ?? null;
  }

  validateField(field: 'name'): boolean {
    const message =
      field === 'name' && !this.name.trim() ? this.i18n.t('common.fieldRequired') : null;
    this.fieldErrors.update((errors) => {
      const next = { ...errors };
      if (message) next[field] = message;
      else delete next[field];
      return next;
    });
    return !message;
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
    if (!this.validateField('name')) {
      queueMicrotask(() => document.getElementById('assocName')?.focus());
      return;
    }
    this.saving.set(true);
    try {
      const payload = { name: this.name.trim() };
      const saved = this.editingId
        ? await this.associationsService.update(this.editingId, payload)
        : await this.associationsService.create(payload);
      await this.associationsService.setMembers(saved.id, this.selectedMemberIds());
      this.bypassUnsavedCheck = true;
      await this.router.navigate(['/associations']);
    } catch (err) {
      this.error.set(toUserMessage(err, this.i18n.t('common.saveFailed')));
    } finally {
      this.saving.set(false);
    }
  }
}