import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Championship, StandingRow } from '../../core/models/domain.models';
import { ChampionshipsService } from '../../core/services/championships.service';
import { SessionService } from '../../core/services/session.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { formatDriverName } from '../../core/utils/driver-display';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { SkeletonComponent } from '../../shared/components/skeleton/skeleton.component';

@Component({
  selector: 'app-championships',
  standalone: true,
  imports: [RouterLink, TranslatePipe, EmptyStateComponent, SkeletonComponent],
  templateUrl: './championships.component.html',
  styleUrl: './championships.component.css',
})
export class ChampionshipsComponent implements OnInit {
  private readonly championshipsService = inject(ChampionshipsService);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18nService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  readonly session = inject(SessionService);

  readonly championships = signal<Championship[]>([]);
  readonly standings = signal<StandingRow[]>([]);
  readonly error = signal<string | null>(null);
  readonly success = signal<string | null>(null);
  readonly loading = signal(true);

  readonly sortedChampionships = computed(() => {
    const list = [...this.championships()];
    return list.sort((a, b) => {
      const aFinished = !a.isActive || !!a.finishedAt;
      const bFinished = !b.isActive || !!b.finishedAt;
      if (aFinished !== bFinished) return aFinished ? 1 : -1;
      return 0;
    });
  });

  viewingId: string | null = null;

  readonly formatDriverName = formatDriverName;

  async ngOnInit(): Promise<void> {
    await this.reload();
  }

  async reload(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      this.championships.set(await this.championshipsService.list());
    } catch {
      this.error.set(this.i18n.t('common.loadFailed'));
    } finally {
      this.loading.set(false);
    }
  }

  startCreate(): void {
    void this.router.navigate(['/championships', 'new']);
  }

  startEdit(c: Championship): void {
    void this.router.navigate(['/championships', c.id, 'edit']);
  }

  async viewStandings(c: Championship): Promise<void> {
    this.viewingId = c.id;
    try {
      this.standings.set(await this.championshipsService.getStandings(c.id));
    } catch {
      this.error.set(this.i18n.t('common.loadFailed'));
    }
  }

  async finalize(c: Championship): Promise<void> {
    const confirmed = await this.confirmDialog.confirm({
      title: this.i18n.t('championships.confirmFinalizeTitle'),
      message: this.i18n.t('championships.confirmFinalizeMessage', { name: c.name }),
      confirmLabel: this.i18n.t('championships.finalizeNamed'),
      cancelLabel: this.i18n.t('common.cancel'),
      danger: false,
    });
    if (!confirmed) return;
    this.error.set(null);
    try {
      await this.championshipsService.finalizeChampionship(c.id);
      this.success.set(this.i18n.t('common.saved'));
      await this.reload();
    } catch {
      this.error.set(this.i18n.t('common.saveFailed'));
    }
  }

  async remove(c: Championship): Promise<void> {
    const confirmed = await this.confirmDialog.confirm({
      title: this.i18n.t('common.confirmDeleteTitle'),
      message: this.i18n.t('common.confirmDeleteMessage', { name: c.name }),
      confirmLabel: this.i18n.t('championships.deleteBtn'),
      cancelLabel: this.i18n.t('common.cancel'),
      danger: true,
    });
    if (!confirmed) return;
    this.error.set(null);
    try {
      await this.championshipsService.remove(c.id);
      if (this.viewingId === c.id) {
        this.viewingId = null;
        this.standings.set([]);
      }
      this.success.set(this.i18n.t('common.deleted'));
      await this.reload();
    } catch {
      this.error.set(this.i18n.t('common.deleteFailed'));
    }
  }
}