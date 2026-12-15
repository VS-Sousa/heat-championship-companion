import { Component, HostListener, inject } from '@angular/core';
import { NgClass, NgTemplateOutlet } from '@angular/common';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map, startWith } from 'rxjs';
import { SessionService } from '../../../core/services/session.service';
import { SupabaseService } from '../../../core/services/supabase.service';
import { ThemeService } from '../../../core/services/theme.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { DATA_PROVIDER } from '../../../core/data/data-provider.token';
import { setStorageModeOverride } from '../../../core/data/resolve-storage-mode';
import { ConfirmDialogService } from '../confirm-dialog/confirm-dialog.service';
import { NavIconComponent } from './nav-icon.component';

type NavLink = {
  path: string;
  labelKey: string;
  icon: string;
  hostOnly: boolean;
};

type NavGroup = {
  id: string;
  labelKey: string;
  icon: string;
  links: NavLink[];
};

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    NgClass,
    NgTemplateOutlet,
    TranslatePipe,
    NavIconComponent,
  ],
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.css',
})
export class ShellComponent {
  readonly session = inject(SessionService);
  readonly i18n = inject(I18nService);
  readonly theme = inject(ThemeService);
  private readonly supabase = inject(SupabaseService);
  private readonly provider = inject(DATA_PROVIDER);
  private readonly router = inject(Router);
  private readonly confirmDialog = inject(ConfirmDialogService);

  menuOpen = false;
  accountOpen = false;
  openNavId: string | null = null;

  private readonly routeUrl = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map(() => this.router.url),
      startWith(this.router.url),
    ),
    { initialValue: this.router.url },
  );

  readonly navGroups: NavGroup[] = [
    {
      id: 'follow',
      labelKey: 'nav.group.follow',
      icon: 'follow',
      links: [
        { path: '/dashboard', labelKey: 'nav.dashboard', icon: 'dashboard', hostOnly: false },
        {
          path: '/championships',
          labelKey: 'nav.championships',
          icon: 'championships',
          hostOnly: false,
        },
        { path: '/races', labelKey: 'nav.races', icon: 'races', hostOnly: false },
        { path: '/log-race', labelKey: 'nav.logRace', icon: 'logRace', hostOnly: true },
        { path: '/badges', labelKey: 'nav.badges', icon: 'badges', hostOnly: false },
      ],
    },
    {
      id: 'configure',
      labelKey: 'nav.group.configure',
      icon: 'configure',
      links: [
        { path: '/drivers', labelKey: 'nav.drivers', icon: 'drivers', hostOnly: false },
        {
          path: '/associations',
          labelKey: 'nav.associations',
          icon: 'associations',
          hostOnly: false,
        },
        { path: '/cars', labelKey: 'nav.cars', icon: 'cars', hostOnly: false },
        { path: '/tracks', labelKey: 'nav.tracks', icon: 'tracks', hostOnly: false },
        {
          path: '/scoring-systems',
          labelKey: 'nav.scoring',
          icon: 'scoring',
          hostOnly: false,
        },
      ],
    },
    {
      id: 'modules',
      labelKey: 'nav.group.modules',
      icon: 'modules',
      links: [
        {
          path: '/garage-upgrades',
          labelKey: 'nav.garage',
          icon: 'garage',
          hostOnly: false,
        },
      ],
    },
  ];

  visibleGroups(): Array<NavGroup & { links: NavLink[] }> {
    return this.navGroups
      .map((group) => ({
        ...group,
        links: group.links.filter((link) => !link.hostOnly || this.session.isHost()),
      }))
      .filter((group) => group.links.length > 0);
  }

  isLinkActive(path: string): boolean {
    const url = (this.routeUrl() ?? this.router.url).split('?')[0];
    if (path === '/dashboard') {
      return url === '/dashboard' || url === '/' || url === '';
    }
    return url === path || url.startsWith(`${path}/`);
  }

  groupHasActive(group: NavGroup): boolean {
    void this.routeUrl();
    return group.links.some((link) => this.isLinkActive(link.path));
  }

  toggleNav(event: MouseEvent, groupId: string): void {
    event.stopPropagation();
    this.accountOpen = false;
    this.openNavId = this.openNavId === groupId ? null : groupId;
  }

  closeNavMenus(): void {
    this.openNavId = null;
  }

  toggleAccount(event: MouseEvent): void {
    event.stopPropagation();
    this.openNavId = null;
    this.accountOpen = !this.accountOpen;
    if (this.accountOpen) this.menuOpen = false;
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    this.accountOpen = false;
    this.openNavId = null;
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.accountOpen = false;
    this.openNavId = null;
    this.menuOpen = false;
  }

  roleLabel(): string {
    return this.i18n.t(`role.${this.session.role()}`);
  }

  displayName(): string {
    if (!this.session.session()?.user) {
      return this.i18n.t('role.guest');
    }
    return this.session.username();
  }

  initials(): string {
    const name = this.displayName().trim();
    if (!name) return 'H';
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  resetDemo(): void {
    this.provider.resetPreview?.();
    window.location.reload();
  }

  async disconnect(): Promise<void> {
    this.accountOpen = false;
    const confirmed = await this.confirmDialog.confirm({
      title: this.i18n.t('common.confirmDisconnectTitle'),
      message: this.i18n.t('common.confirmDisconnectMessage'),
      confirmLabel: this.i18n.t('common.disconnectConfirm'),
      cancelLabel: this.i18n.t('common.cancel'),
      danger: true,
    });
    if (!confirmed) return;

    if (this.session.isPreview() || this.session.isLocal()) {
      setStorageModeOverride(null);
      this.session.clear();
      const base = document.querySelector('base')?.href ?? '/';
      window.location.href = `${base}#/`;
      window.location.reload();
      return;
    }
    await this.supabase.disconnect();
    await this.router.navigateByUrl('/');
  }
}
