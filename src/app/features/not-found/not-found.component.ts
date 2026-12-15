import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SessionService } from '../../core/services/session.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { PrefsBarComponent } from '../../shared/components/prefs-bar/prefs-bar.component';

@Component({
  selector: 'app-not-found',
  standalone: true,
  imports: [RouterLink, TranslatePipe, PrefsBarComponent],
  template: `
    <div class="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      <div class="pointer-events-none absolute inset-0 bg-checkered opacity-[0.07]"></div>
      <div class="absolute right-4 top-4 z-20 sm:right-6 sm:top-6">
        <app-prefs-bar />
      </div>

      <section class="heat-tape relative z-10 w-full max-w-lg space-y-5 p-6 sm:p-8">
        <p class="heat-subtitle">404</p>
        <h1 class="heat-title text-heat-red">{{ 'notFound.title' | t }}</h1>
        <p class="text-heat-muted">{{ 'notFound.lead' | t }}</p>
        <div class="flex flex-wrap gap-3">
          <a routerLink="/" class="heat-btn-secondary">{{ 'notFound.home' | t }}</a>
          @if (session.session()) {
            <a routerLink="/dashboard" class="heat-btn-primary">{{
              'notFound.dashboard' | t
            }}</a>
          } @else {
            <a routerLink="/connect" class="heat-btn-primary">{{ 'nav.enter' | t }}</a>
          }
        </div>
      </section>
    </div>
  `,
})
export class NotFoundComponent {
  readonly session = inject(SessionService);
}
