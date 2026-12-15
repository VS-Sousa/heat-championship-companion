import { Component, EventEmitter, Input, Output } from '@angular/core';
import { Track } from '../../../core/models/domain.models';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { FocusTrapDirective } from '../../directives/focus-trap.directive';
import { TrackRaffleComponent } from './track-raffle.component';

@Component({
  selector: 'app-track-raffle-modal',
  standalone: true,
  imports: [TranslatePipe, TrackRaffleComponent, FocusTrapDirective],
  template: `
    <div
      class="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4"
      role="dialog"
      aria-modal="true"
      (click)="requestClose()"
    >
      <div
        class="heat-panel w-full max-w-md space-y-4 p-5 shadow-xl"
        tabindex="-1"
        appFocusTrap
        (click)="$event.stopPropagation()"
      >
        <div class="flex items-start justify-between gap-3">
          <div>
            <p class="heat-subtitle">{{ 'raffle.drawTrack' | t }}</p>
            <h2 class="font-display text-2xl tracking-wider text-heat-ink">
              {{ 'raffle.modalTitle' | t }}
            </h2>
          </div>
          <button
            type="button"
            class="heat-btn-ghost text-sm"
            (click)="requestClose()"
          >
            {{ 'common.close' | t }}
          </button>
        </div>
        <app-track-raffle
          [tracks]="tracks"
          (selected)="onSelected($event)"
        />
      </div>
    </div>
  `,
})
export class TrackRaffleModalComponent {
  @Input({ required: true }) tracks: Track[] = [];
  @Output() selected = new EventEmitter<string>();
  @Output() closed = new EventEmitter<void>();

  private closing = false;
  private closeTimer?: ReturnType<typeof setTimeout>;

  onSelected(trackId: string): void {
    if (this.closing) return;
    this.closing = true;
    this.selected.emit(trackId);
    clearTimeout(this.closeTimer);
    this.closeTimer = setTimeout(() => {
      this.closed.emit();
      this.closing = false;
    }, 2500);
  }

  requestClose(): void {
    if (this.closing) return;
    clearTimeout(this.closeTimer);
    this.closed.emit();
  }
}
