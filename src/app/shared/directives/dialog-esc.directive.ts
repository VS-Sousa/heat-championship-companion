import { Directive, EventEmitter, HostListener, Output } from '@angular/core';

/** Emits when Escape is pressed while the host dialog is mounted. */
@Directive({
  selector: '[appDialogEsc]',
  standalone: true,
})
export class DialogEscDirective {
  @Output() readonly appDialogEsc = new EventEmitter<void>();

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.appDialogEsc.emit();
  }
}
