import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  GarageUpgrade,
  GarageUpgradeSet,
  GarageUpgradeTier,
} from '../../core/models/domain.models';
import { GarageUpgradesService } from '../../core/services/garage-upgrades.service';
import { SessionService } from '../../core/services/session.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { SkeletonComponent } from '../../shared/components/skeleton/skeleton.component';
import {
  GARAGE_SETS,
  GARAGE_TIERS,
  MODIFIER_TIMINGS,
  MODIFIER_TYPES,
} from './garage-upgrade.constants';

export { GARAGE_SETS, GARAGE_TIERS, MODIFIER_TIMINGS, MODIFIER_TYPES };

@Component({
  selector: 'app-garage-upgrades',
  standalone: true,
  imports: [FormsModule, RouterLink, TranslatePipe, EmptyStateComponent, SkeletonComponent],
  templateUrl: './garage-upgrades.component.html',
})
export class GarageUpgradesComponent implements OnInit {
  private readonly service = inject(GarageUpgradesService);
  private readonly i18n = inject(I18nService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  readonly session = inject(SessionService);

  readonly sets = GARAGE_SETS;
  readonly tiers = GARAGE_TIERS;

  readonly upgrades = signal<GarageUpgrade[]>([]);
  readonly error = signal<string | null>(null);
  readonly success = signal<string | null>(null);
  readonly loading = signal(true);
  readonly expandedId = signal<string | null>(null);

  readonly search = signal('');
  readonly filterSet = signal<GarageUpgradeSet | ''>('');
  readonly filterTier = signal<GarageUpgradeTier | ''>('');
  readonly filterTag = signal('');

  readonly availableTags = computed(() => {
    const tags = new Set<string>();
    for (const u of this.upgrades()) {
      for (const t of u.tags) tags.add(t);
    }
    return [...tags].sort((a, b) => a.localeCompare(b));
  });

  readonly filteredUpgrades = computed(() => {
    const q = this.search().trim().toLowerCase();
    const set = this.filterSet();
    const tier = this.filterTier();
    const tag = this.filterTag();
    return this.upgrades().filter((u) => {
      if (set && u.set !== set) return false;
      if (tier && u.tier !== tier) return false;
      if (tag && !u.tags.includes(tag)) return false;
      if (!q) return true;
      const hay = [u.name, u.summary, u.ruleText, ...u.tags]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  });

  async ngOnInit(): Promise<void> {
    await this.reload();
  }

  async reload(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      this.upgrades.set(await this.service.list());
    } catch {
      this.error.set(this.i18n.t('common.loadFailed'));
    } finally {
      this.loading.set(false);
    }
  }

  onSearchInput(value: string): void {
    this.search.set(value);
  }

  onFilterSet(value: string): void {
    this.filterSet.set((value || '') as GarageUpgradeSet | '');
  }

  onFilterTier(value: string): void {
    this.filterTier.set((value || '') as GarageUpgradeTier | '');
  }

  onFilterTag(value: string): void {
    this.filterTag.set(value || '');
  }

  clearFilters(): void {
    this.search.set('');
    this.filterSet.set('');
    this.filterTier.set('');
    this.filterTag.set('');
  }

  toggleExpanded(id: string): void {
    this.expandedId.set(this.expandedId() === id ? null : id);
  }

  async remove(upgrade: GarageUpgrade): Promise<void> {
    const confirmed = await this.confirmDialog.confirm({
      title: this.i18n.t('common.confirmDeleteTitle'),
      message: this.i18n.t('common.confirmDeleteMessage', { name: upgrade.name }),
      confirmLabel: this.i18n.t('garage.deleteBtn'),
      cancelLabel: this.i18n.t('common.cancel'),
      danger: true,
    });
    if (!confirmed) return;
    this.error.set(null);
    try {
      await this.service.remove(upgrade.id);
      this.success.set(this.i18n.t('common.deleted'));
      await this.reload();
    } catch {
      this.error.set(this.i18n.t('common.deleteFailed'));
    }
  }
}