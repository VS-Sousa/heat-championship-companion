import { Component, Input, forwardRef } from '@angular/core';
import { ControlValueAccessor, FormsModule, NG_VALUE_ACCESSOR } from '@angular/forms';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import {
  clampChannel,
  hexToRgb,
  rgbToHex,
  tryParseHex,
} from '../../../core/data/shared/color-convert';

@Component({
  selector: 'app-color-input',
  standalone: true,
  imports: [FormsModule, TranslatePipe],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => ColorInputComponent),
      multi: true,
    },
  ],
  template: `
    <div class="space-y-3">
      <div class="flex items-center gap-3">
        <span
          class="h-12 w-12 shrink-0 rounded-sm border border-heat-border shadow-inner"
          [style.backgroundColor]="hex"
          [attr.aria-label]="'cars.colorPreview' | t"
          role="img"
        ></span>
        <div class="min-w-0 flex-1">
          <label class="heat-label" [attr.for]="pickerId">{{ 'cars.colorPicker' | t }}</label>
          <input
            [id]="pickerId"
            class="heat-input h-11 w-full cursor-pointer p-1"
            type="color"
            [ngModel]="hex"
            [disabled]="disabled"
            (ngModelChange)="onPickerChange($event)"
          />
        </div>
      </div>

      <div>
        <label class="heat-label" [attr.for]="hexId">{{ 'cars.colorHex' | t }}</label>
        <input
          [id]="hexId"
          class="heat-input font-mono uppercase"
          type="text"
          maxlength="7"
          autocomplete="off"
          spellcheck="false"
          [ngModel]="hexDraft"
          [disabled]="disabled"
          (ngModelChange)="onHexDraft($event)"
          (blur)="commitHexDraft()"
        />
      </div>

      <div class="grid grid-cols-3 gap-2">
        <div>
          <label class="heat-label" [attr.for]="rId">{{ 'cars.colorR' | t }}</label>
          <input
            [id]="rId"
            class="heat-input font-mono"
            type="number"
            min="0"
            max="255"
            inputmode="numeric"
            [ngModel]="r"
            [disabled]="disabled"
            (ngModelChange)="onChannel('r', $event)"
          />
        </div>
        <div>
          <label class="heat-label" [attr.for]="gId">{{ 'cars.colorG' | t }}</label>
          <input
            [id]="gId"
            class="heat-input font-mono"
            type="number"
            min="0"
            max="255"
            inputmode="numeric"
            [ngModel]="g"
            [disabled]="disabled"
            (ngModelChange)="onChannel('g', $event)"
          />
        </div>
        <div>
          <label class="heat-label" [attr.for]="bId">{{ 'cars.colorB' | t }}</label>
          <input
            [id]="bId"
            class="heat-input font-mono"
            type="number"
            min="0"
            max="255"
            inputmode="numeric"
            [ngModel]="b"
            [disabled]="disabled"
            (ngModelChange)="onChannel('b', $event)"
          />
        </div>
      </div>
    </div>
  `,
})
export class ColorInputComponent implements ControlValueAccessor {
  @Input() inputId = 'color';

  hex = '#E1221C';
  hexDraft = '#E1221C';
  r = 225;
  g = 34;
  b = 28;
  disabled = false;

  private onChange: (value: string) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  get pickerId(): string {
    return `${this.inputId}-picker`;
  }

  get hexId(): string {
    return `${this.inputId}-hex`;
  }

  get rId(): string {
    return `${this.inputId}-r`;
  }

  get gId(): string {
    return `${this.inputId}-g`;
  }

  get bId(): string {
    return `${this.inputId}-b`;
  }

  writeValue(value: string | null): void {
    this.applyHex(value || '#E1221C', false);
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled = isDisabled;
  }

  onPickerChange(value: string): void {
    this.applyHex(value, true);
    this.onTouched();
  }

  onHexDraft(value: string): void {
    this.hexDraft = value;
    const parsed = tryParseHex(value);
    if (parsed) {
      this.applyHex(parsed, true);
    }
  }

  commitHexDraft(): void {
    const parsed = tryParseHex(this.hexDraft);
    if (parsed) {
      this.applyHex(parsed, true);
    } else {
      this.hexDraft = this.hex;
    }
    this.onTouched();
  }

  onChannel(channel: 'r' | 'g' | 'b', raw: number | string | null): void {
    const n = clampChannel(typeof raw === 'number' ? raw : Number(raw));
    this[channel] = n;
    const next = rgbToHex(this.r, this.g, this.b);
    if (next) {
      this.applyHex(next, true);
    }
    this.onTouched();
  }

  private applyHex(value: string, emit: boolean): void {
    const parsed = tryParseHex(value);
    if (!parsed) return;
    const rgb = hexToRgb(parsed);
    if (!rgb) return;
    this.hex = parsed;
    this.hexDraft = parsed;
    this.r = rgb.r;
    this.g = rgb.g;
    this.b = rgb.b;
    if (emit) {
      this.onChange(parsed);
    }
  }
}
