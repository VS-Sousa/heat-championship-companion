import {
  Component,
  Input,
  OnChanges,
  SimpleChanges,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  BadgeDefinition,
  BadgeLeadersRow,
  BadgeLeadersScope,
  Driver,
} from '../../../core/models/domain.models';
import { BadgesService } from '../../../core/services/badges.service';
import { DriversService } from '../../../core/services/drivers.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { formatDriverName } from '../../../core/utils/driver-display';

@Component({
  selector: 'app-badge-leaders-panel',
  standalone: true,
  imports: [FormsModule, RouterLink, TranslatePipe],
  templateUrl: './badge-leaders-panel.component.html',
})
export class BadgeLeadersPanelComponent implements OnChanges {
  private readonly badgesService = inject(BadgesService);
  private readonly driversService = inject(DriversService);

  @Input({ required: true }) scope!: BadgeLeadersScope;
  @Input() associationId?: string;
  @Input() championshipId?: string;
  @Input() seriesId?: string;
  @Input() titleKey = 'badges.leaders';
  @Input() topN = 3;
  /** Championship detail: switch between edition and series leaders. */
  @Input() showScopeSwitcher = false;
  /** Render without the outer heat-panel chrome (for nested sections). */
  @Input() embedded = false;
  /** Optional lead under the title (e.g. scope hint). */
  @Input() leadKey: string | null = null;

  readonly activeScope = signal<BadgeLeadersScope>('championship');
  readonly loading = signal(true);
  readonly error = signal(false);
  readonly rows = signal<BadgeLeadersRow[]>([]);
  readonly definitions = signal<BadgeDefinition[]>([]);
  readonly driversById = signal<Record<string, Driver>>({});

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['scope'] && (!this.showScopeSwitcher || changes['scope'].firstChange)) {
      this.activeScope.set(this.scope);
    }
    if (
      changes['scope'] ||
      changes['associationId'] ||
      changes['championshipId'] ||
      changes['seriesId'] ||
      changes['topN'] ||
      changes['showScopeSwitcher']
    ) {
      void this.reload();
    }
  }

  onScopeChange(scope: BadgeLeadersScope): void {
    this.activeScope.set(scope);
    void this.reload();
  }

  async reload(): Promise<void> {
    this.loading.set(true);
    this.error.set(false);
    try {
      const scope = this.showScopeSwitcher ? this.activeScope() : this.scope;
      const [rows, definitions, drivers] = await Promise.all([
        this.badgesService.listLeaders({
          scope,
          associationId: this.associationId,
          championshipId: this.championshipId,
          seriesId: this.seriesId,
          topN: this.topN,
        }),
        this.definitions().length
          ? Promise.resolve(this.definitions())
          : this.badgesService.listDefinitions(),
        Object.keys(this.driversById()).length
          ? Promise.resolve(Object.values(this.driversById()))
          : this.driversService.list(),
      ]);
      this.rows.set(rows);
      this.definitions.set(definitions);
      this.driversById.set(
        Object.fromEntries(drivers.map((d) => [d.id, d]))
      );
    } catch {
      this.error.set(true);
      this.rows.set([]);
    } finally {
      this.loading.set(false);
    }
  }

  badgeName(badgeId: string): string {
    return this.definitions().find((d) => d.id === badgeId)?.name ?? badgeId;
  }

  driverName(driverId: string): string {
    const driver = this.driversById()[driverId];
    return driver ? formatDriverName(driver) : driverId;
  }
}
