import { Injectable, signal } from '@angular/core';

export interface ConfirmDialogRequest {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  danger?: boolean;
  /** When set, shows an optional text field for a reason. */
  reasonLabel?: string;
  reasonPlaceholder?: string;
}

export interface ConfirmDialogResult {
  confirmed: boolean;
  reason: string;
}

@Injectable({ providedIn: 'root' })
export class ConfirmDialogService {
  readonly request = signal<ConfirmDialogRequest | null>(null);
  readonly reasonDraft = signal('');
  private resolveFn: ((result: ConfirmDialogResult) => void) | null = null;

  confirm(request: ConfirmDialogRequest): Promise<boolean> {
    return this.confirmDetailed(request).then((r) => r.confirmed);
  }

  confirmDetailed(request: ConfirmDialogRequest): Promise<ConfirmDialogResult> {
    this.reasonDraft.set('');
    this.request.set(request);
    return new Promise<ConfirmDialogResult>((resolve) => {
      this.resolveFn = resolve;
    });
  }

  respond(confirmed: boolean): void {
    const reason = this.reasonDraft().trim();
    this.request.set(null);
    this.reasonDraft.set('');
    const resolve = this.resolveFn;
    this.resolveFn = null;
    resolve?.({ confirmed, reason });
  }
}
