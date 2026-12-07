import { Component, Input, Output, EventEmitter } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

@Component({
  selector: 'app-empty-state',
  standalone: true,
  imports: [TranslatePipe, RouterLink],
  template: `
    <div class="space-y-3 py-2">
      <p class="text-heat-muted">{{ messageKey | t }}</p>
      @if (showAction && actionKey) {
        @if (actionLink) {
          <a [routerLink]="actionLink" class="heat-btn-primary inline-block">
            {{ actionKey | t }}
          </a>
        } @else {
          <button type="button" class="heat-btn-primary" (click)="action.emit()">
            {{ actionKey | t }}
          </button>
        }
      }
    </div>
  `,
})
export class EmptyStateComponent {
  @Input({ required: true }) messageKey!: string;
  @Input() actionKey: string | null = null;
  @Input() actionLink: string | null = null;
  @Input() showAction = false;
  @Output() readonly action = new EventEmitter<void>();
}
