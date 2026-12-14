import { Component, ElementRef, HostListener, effect, inject, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ConfirmDialogService } from './confirm-dialog.service';

@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  imports: [FormsModule],
  template: `
    @if (confirm.request(); as req) {
      <div
        class="fixed inset-0 z-[110] flex items-center justify-center bg-black/55 p-4"
        role="dialog"
        aria-modal="true"
        [attr.aria-labelledby]="titleId"
        [attr.aria-describedby]="messageId"
        (click)="confirm.respond(false)"
      >
        <div
          #panel
          class="heat-panel w-full max-w-md space-y-4 p-5 shadow-xl"
          tabindex="-1"
          (click)="$event.stopPropagation()"
        >
          <h2 [id]="titleId" class="font-display text-2xl tracking-wider text-heat-ink">
            {{ req.title }}
          </h2>
          <p [id]="messageId" class="font-body text-sm text-heat-muted whitespace-pre-line">
            {{ req.message }}
          </p>
          @if (req.reasonLabel) {
            <div>
              <label class="heat-label" [attr.for]="reasonId">{{ req.reasonLabel }}</label>
              <textarea
                [id]="reasonId"
                class="heat-input min-h-[4.5rem]"
                rows="3"
                [placeholder]="req.reasonPlaceholder ?? ''"
                [ngModel]="confirm.reasonDraft()"
                (ngModelChange)="confirm.reasonDraft.set($event)"
              ></textarea>
            </div>
          }
          <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" class="heat-btn-secondary" (click)="confirm.respond(false)">
              {{ req.cancelLabel }}
            </button>
            <button
              type="button"
              [class]="req.danger === false ? 'heat-btn-primary' : 'heat-btn-danger'"
              (click)="confirm.respond(true)"
            >
              {{ req.confirmLabel }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class ConfirmDialogComponent {
  readonly confirm = inject(ConfirmDialogService);
  readonly titleId = 'heat-confirm-title';
  readonly messageId = 'heat-confirm-message';
  readonly reasonId = 'heat-confirm-reason';
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  constructor() {
    effect(() => {
      const req = this.confirm.request();
      if (!req) return;
      queueMicrotask(() => this.panel()?.nativeElement.focus());
    });
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.confirm.request()) {
      this.confirm.respond(false);
    }
  }
}
