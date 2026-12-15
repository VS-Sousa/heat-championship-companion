import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Association } from '../../core/models/domain.models';
import { AssociationsService } from '../../core/services/associations.service';
import { SessionService } from '../../core/services/session.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { SkeletonComponent } from '../../shared/components/skeleton/skeleton.component';

@Component({
  selector: 'app-associations',
  standalone: true,
  imports: [RouterLink, TranslatePipe, EmptyStateComponent, SkeletonComponent],
  templateUrl: './associations.component.html',
})
export class AssociationsComponent implements OnInit {
  private readonly associationsService = inject(AssociationsService);
  private readonly i18n = inject(I18nService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  readonly session = inject(SessionService);

  readonly associations = signal<Association[]>([]);
  readonly memberCounts = signal<Record<string, number>>({});
  readonly error = signal<string | null>(null);
  readonly success = signal<string | null>(null);
  readonly loading = signal(true);

  async ngOnInit(): Promise<void> {
    await this.reload();
  }

  async reload(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const associations = await this.associationsService.list();
      this.associations.set(associations);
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