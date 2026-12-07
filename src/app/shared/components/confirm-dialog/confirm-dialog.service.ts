import { Injectable, signal } from '@angular/core';

export interface ConfirmDialogRequest {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  danger?: boolean;
}

@Injectable({ providedIn: 'root' })
export class ConfirmDialogService {
  readonly request = signal<ConfirmDialogRequest | null>(null);
  private resolveFn: ((confirmed: boolean) => void) | null = null;

  confirm(request: ConfirmDialogRequest): Promise<boolean> {
    this.request.set(request);
    return new Promise<boolean>((resolve) => {
      this.resolveFn = resolve;
    });
  }

  respond(confirmed: boolean): void {
    this.request.set(null);
    const resolve = this.resolveFn;
    this.resolveFn = null;
    resolve?.(confirmed);
  }
}
