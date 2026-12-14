import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  GarageUpgrade,
  GarageUpgradeModifier,
  GarageUpgradeModifierTiming,
  GarageUpgradeSet,
  GarageUpgradeTier,
} from '../../core/models/domain.models';
import { GarageUpgradesService } from '../../core/services/garage-upgrades.service';
import { SessionService } from '../../core/services/session.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { DialogEscDirective } from '../../shared/directives/dialog-esc.directive';

export const GARAGE_SETS: GarageUpgradeSet[] = [
  'basegame',
  'heavy_rain',
  'tunnel_vision',
  'rocky_roads',
  'homebrew',
];

export const GARAGE_TIERS: GarageUpgradeTier[] = ['regular', 'advanced'];

export const MODIFIER_TYPES = [
  'heat',
  'scrap',
  'speed_limit',
  'cool_down',
  'slipstream_boost',
  'reduce_stress',
  'renew',
  'recover',
  'direct_play',
  'accelerate_plus',
  'plus_resolve',
] as const;

export const MODIFIER_TIMINGS: GarageUpgradeModifierTiming[] = [
  'reveal_and_move',
  'reaction',
  'discard_refill',
  'passive',
];

@Component({
  selector: 'app-garage-upgrades',
  standalone: true,
  imports: [FormsModule, TranslatePipe, EmptyStateComponent, DialogEscDirective],
  templateUrl: './garage-upgrades.component.html',
})
export class GarageUpgradesComponent implements OnInit {
  private readonly service = inject(GarageUpgradesService);
  private readonly i18n = inject(I18nService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  readonly session = inject(SessionService);

  readonly sets = GARAGE_SETS;
  readonly tiers = GARAGE_TIERS;
  readonly modifierTypes = MODIFIER_TYPES;
  readonly modifierTimings = MODIFIER_TIMINGS;

  readonly upgrades = signal<GarageUpgrade[]>([]);
  readonly error = signal<string | null>(null);
  readonly success = signal<string | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly formOpen = signal(false);
  readonly expandedId = signal<string | null>(null);

  readonly search = signal('');
  readonly filterSet = signal<GarageUpgradeSet | ''>('');
  readonly filterTier = signal<GarageUpgradeTier | ''>('');
  readonly filterTag = signal('');

  editingId: string | null = null;
  name = '';
  set: GarageUpgradeSet = 'basegame';
  tier: GarageUpgradeTier = 'regular';
  speedSummary = '';
  speedOptionsText = '';
  tagsText = '';
  summary = '';
  ruleText = '';
  modifiers: GarageUpgradeModifier[] = [];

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

  resetForm(): void {
    this.editingId = null;
    this.name = '';
    this.set = 'basegame';
    this.tier = 'regular';
    this.speedSummary = '';
    this.speedOptionsText = '';
    this.tagsText = '';
    this.summary = '';
    this.ruleText = '';
    this.modifiers = [];
  }

  startCreate(): void {
    this.resetForm();
    this.success.set(null);
    this.formOpen.set(true);
  }

  startEdit(upgrade: GarageUpgrade): void {
    this.editingId = upgrade.id;
    this.name = upgrade.name;
    this.set = upgrade.set;
    this.tier = upgrade.tier;
    this.speedSummary = upgrade.speedSummary ?? '';
    this.speedOptionsText = upgrade.speedOptions.join(', ');
    this.tagsText = upgrade.tags.join(', ');
    this.summary = upgrade.summary;
    this.ruleText = upgrade.ruleText;
    this.modifiers = upgrade.modifiers.map((m) => ({ ...m }));
    this.success.set(null);
    this.formOpen.set(true);
  }

  closeForm(): void {
    this.formOpen.set(false);
    this.resetForm();
  }

  addModifier(): void {
    this.modifiers = [
      ...this.modifiers,
      { type: 'cool_down', required: false, timing: 'reaction', value: 1 },
    ];
  }

  removeModifier(index: number): void {
    this.modifiers = this.modifiers.filter((_, i) => i !== index);
  }

  private parseSpeedOptions(text: string): number[] {
    if (!text.trim()) return [];
    return text
      .split(/[,;\s]+/)
      .map((p) => Number(p.trim()))
      .filter((n) => Number.isFinite(n));
  }

  private parseTags(text: string): string[] {
    if (!text.trim()) return [];
    return [
      ...new Set(
        text
          .split(/[,;]+/)
          .map((t) => t.trim())
          .filter(Boolean),
      ),
    ];
  }

  private buildPayload(): Omit<GarageUpgrade, 'id'> {
    return {
      name: this.name.trim(),
      set: this.set,
      tier: this.tier,
      speedSummary: this.speedSummary.trim() || null,
      speedOptions: this.parseSpeedOptions(this.speedOptionsText),
      tags: this.parseTags(this.tagsText),
      summary: this.summary.trim(),
      ruleText: this.ruleText.trim(),
      modifiers: this.modifiers.map((m) => ({
        type: String(m.type).trim() || 'unknown',
        required: Boolean(m.required),
        timing: m.timing,
        value:
          m.value === null || m.value === undefined || (m.value as unknown) === ''
            ? null
            : Number(m.value),
      })),
    };
  }

  async save(): Promise<void> {
    if (this.saving()) return;
    this.error.set(null);
    this.saving.set(true);
    try {
      const payload = this.buildPayload();
      if (!payload.name) {
        throw new Error(this.i18n.t('garage.errorRequired'));
      }
      if (this.editingId) {
        await this.service.update(this.editingId, payload);
      } else {
        await this.service.create(payload);
      }
      this.closeForm();
      this.success.set(this.i18n.t('common.saved'));
      await this.reload();
    } catch (err) {
      this.error.set(
        err instanceof Error ? err.message : this.i18n.t('common.saveFailed'),
      );
    } finally {
      this.saving.set(false);
    }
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
