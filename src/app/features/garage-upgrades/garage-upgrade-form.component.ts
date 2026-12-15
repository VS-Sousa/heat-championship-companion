import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { GarageUpgrade, GarageUpgradeModifier } from '../../core/models/domain.models';
import { GarageUpgradesService } from '../../core/services/garage-upgrades.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { SkeletonComponent } from '../../shared/components/skeleton/skeleton.component';
import { toUserMessage } from '../../core/utils/user-facing-error';
import {
  GARAGE_SETS,
  GARAGE_TIERS,
  MODIFIER_TIMINGS,
  MODIFIER_TYPES,
} from './garage-upgrade.constants';
import { HasUnsavedChanges } from '../../core/guards/unsaved-changes.guard';

@Component({
  selector: 'app-garage-upgrade-form',
  standalone: true,
  imports: [FormsModule, RouterLink, TranslatePipe, SkeletonComponent],
  templateUrl: './garage-upgrade-form.component.html',
})
export class GarageUpgradeFormComponent implements OnInit, HasUnsavedChanges {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly service = inject(GarageUpgradesService);
  private readonly i18n = inject(I18nService);

  readonly editingId: string | null = this.route.snapshot.paramMap.get('id');
  readonly isEdit = this.editingId !== null;

  readonly sets = GARAGE_SETS;
  readonly tiers = GARAGE_TIERS;
  readonly modifierTypes = MODIFIER_TYPES;
  readonly modifierTimings = MODIFIER_TIMINGS;

  readonly error = signal<string | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly notFound = signal(false);
  readonly fieldErrors = signal<Record<string, string>>({});

  name = '';
  set: GarageUpgrade['set'] = 'basegame';
  tier: GarageUpgrade['tier'] = 'regular';
  speedSummary = '';
  speedOptionsText = '';
  tagsText = '';
  summary = '';
  ruleText = '';
  modifiers: GarageUpgradeModifier[] = [];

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
        const upgrades = await this.service.list();
        const upgrade = upgrades.find((u) => u.id === this.editingId);
        if (!upgrade) {
          this.notFound.set(true);
          this.error.set(this.i18n.t('common.loadFailed'));
          return;
        }
        this.name = upgrade.name;
        this.set = upgrade.set;
        this.tier = upgrade.tier;
        this.speedSummary = upgrade.speedSummary ?? '';
        this.speedOptionsText = upgrade.speedOptions.join(', ');
        this.tagsText = upgrade.tags.join(', ');
        this.summary = upgrade.summary;
        this.ruleText = upgrade.ruleText;
        this.modifiers = upgrade.modifiers.map((m) => ({ ...m }));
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
      set: this.set,
      tier: this.tier,
      speedSummary: this.speedSummary,
      speedOptionsText: this.speedOptionsText,
      tagsText: this.tagsText,
      summary: this.summary,
      ruleText: this.ruleText,
      modifiers: this.modifiers,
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
      field === 'name' && !this.name.trim()
        ? this.i18n.t('common.fieldRequired')
        : null;
    this.fieldErrors.update((errors) => {
      const next = { ...errors };
      if (message) next[field] = message;
      else delete next[field];
      return next;
    });
    return !message;
  }

  private validateForm(): boolean {
    return this.validateField('name');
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
          .filter(Boolean)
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
    if (!this.validateForm()) {
      queueMicrotask(() => document.getElementById('guName')?.focus());
      return;
    }
    this.saving.set(true);
    try {
      const payload = this.buildPayload();
      if (this.editingId) {
        await this.service.update(this.editingId, payload);
      } else {
        await this.service.create(payload);
      }
      this.bypassUnsavedCheck = true;
      await this.router.navigate(['/garage-upgrades']);
    } catch (err) {
      this.error.set(toUserMessage(err, this.i18n.t('common.saveFailed')));
    } finally {
      this.saving.set(false);
    }
  }
}