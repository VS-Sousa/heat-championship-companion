import { Component, inject, signal } from '@angular/core';
import { NgClass } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { SupabaseService } from '../../core/services/supabase.service';
import { LocalApiService } from '../../core/services/local-api.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { ThemeService } from '../../core/services/theme.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { PrefsBarComponent } from '../../shared/components/prefs-bar/prefs-bar.component';
import {
  resolveStorageMode,
  setStorageModeOverride,
} from '../../core/data/resolve-storage-mode';
import { environment } from '../../../environments/environment';
import { toUserMessage } from '../../core/utils/user-facing-error';

type ConnectField =
  | 'url'
  | 'publishableKey'
  | 'apiBaseUrl'
  | 'email'
  | 'username'
  | 'password';

@Component({
  selector: 'app-connect',
  standalone: true,
  imports: [FormsModule, NgClass, RouterLink, TranslatePipe, PrefsBarComponent],
  templateUrl: './connect.component.html',
  styleUrl: './connect.component.css',
})
export class ConnectComponent {
  private readonly supabase = inject(SupabaseService);
  private readonly localApi = inject(LocalApiService);
  private readonly i18n = inject(I18nService);

  constructor() {
    inject(ThemeService);
    if (resolveStorageMode() === 'local') {
      this.backend = 'local';
    }
  }

  backend: 'supabase' | 'local' = 'supabase';
  url = '';
  publishableKey = '';
  apiBaseUrl = environment.apiBaseUrl;
  email = '';
  username = 'host';
  password = '';
  mode: 'guest' | 'host' = 'guest';

  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly fieldErrors = signal<Record<string, string>>({});

  selectBackend(backend: 'supabase' | 'local'): void {
    this.backend = backend;
    this.error.set(null);
    this.fieldErrors.set({});
  }

  selectMode(mode: 'guest' | 'host'): void {
    this.mode = mode;
    this.fieldErrors.set({});
  }

  fieldError(field: string): string | null {
    return this.fieldErrors()[field] ?? null;
  }

  private fieldRequired(field: ConnectField): boolean {
    if (field === 'url' || field === 'publishableKey') return this.backend === 'supabase';
    if (field === 'apiBaseUrl') return this.backend === 'local';
    if (field === 'email') return this.backend === 'supabase' && this.mode === 'host';
    if (field === 'username') return this.backend === 'local' && this.mode === 'host';
    if (field === 'password') return this.mode === 'host';
    return false;
  }

  private fieldEmpty(field: ConnectField): boolean {
    switch (field) {
      case 'url':
        return !this.url.trim();
      case 'publishableKey':
        return !this.publishableKey.trim();
      case 'apiBaseUrl':
        return !this.apiBaseUrl.trim();
      case 'email':
        return !this.email.trim();
      case 'username':
        return !this.username.trim();
      case 'password':
        return !this.password;
      default:
        return false;
    }
  }

  validateField(field: ConnectField): boolean {
    if (!this.fieldRequired(field)) {
      this.fieldErrors.update((errors) => {
        const next = { ...errors };
        delete next[field];
        return next;
      });
      return true;
    }
    const message = this.fieldEmpty(field) ? this.i18n.t('common.fieldRequired') : null;
    this.fieldErrors.update((errors) => {
      const next = { ...errors };
      if (message) next[field] = message;
      else delete next[field];
      return next;
    });
    return !message;
  }

  private fieldElementId(field: ConnectField): string {
    if (field === 'password' && this.backend === 'local') return 'localPassword';
    return field;
  }

  private activeFields(): ConnectField[] {
    const fields: ConnectField[] =
      this.backend === 'supabase' ? ['url', 'publishableKey'] : ['apiBaseUrl'];
    if (this.mode === 'host') {
      if (this.backend === 'supabase') fields.push('email');
      else fields.push('username');
      fields.push('password');
    }
    return fields;
  }

  private validateAll(): boolean {
    let ok = true;
    for (const field of this.activeFields()) {
      if (!this.validateField(field)) ok = false;
    }
    return ok;
  }

  async submit(): Promise<void> {
    this.error.set(null);
    if (!this.validateAll()) {
      const first = this.activeFields().find((f) => this.fieldError(f));
      if (first) {
        queueMicrotask(() => document.getElementById(this.fieldElementId(first))?.focus());
      }
      return;
    }
    this.loading.set(true);

    try {
      if (this.backend === 'local') {
        await this.submitLocal();
      } else {
        await this.submitSupabase();
      }

      const base = document.querySelector('base')?.href ?? '/';
      window.location.href = `${base}#/dashboard`;
      window.location.reload();
    } catch (err) {
      this.error.set(toUserMessage(err, this.i18n.t('connect.errorFailed')));
    } finally {
      this.loading.set(false);
    }
  }

  private async submitLocal(): Promise<void> {
    const apiBaseUrl = this.apiBaseUrl.trim().replace(/\/$/, '');
    if (!apiBaseUrl) {
      throw new Error(this.i18n.t('connect.errorLocalUrl'));
    }
    setStorageModeOverride('local');
    if (this.mode === 'guest') {
      await this.localApi.connectAsGuest(apiBaseUrl);
      return;
    }
    if (!this.username.trim() || !this.password) {
      throw new Error(this.i18n.t('connect.errorHostAuth'));
    }
    await this.localApi.connectAsHost(
      this.username.trim(),
      this.password,
      apiBaseUrl
    );
  }

  private async submitSupabase(): Promise<void> {
    const config = {
      url: this.url.trim().replace(/\/$/, ''),
      publishableKey: this.publishableKey.trim(),
    };

    if (!config.url || !config.publishableKey) {
      throw new Error(this.i18n.t('connect.errorRequired'));
    }

    setStorageModeOverride('supabase');

    if (this.mode === 'guest') {
      await this.supabase.connectAsGuest(config);
      return;
    }
    if (!this.email.trim() || !this.password) {
      throw new Error(this.i18n.t('connect.errorHostAuth'));
    }
    await this.supabase.connectAsHost(
      config,
      this.email.trim(),
      this.password
    );
  }
}