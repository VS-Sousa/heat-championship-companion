import { Component, Input } from '@angular/core';
import { NgClass } from '@angular/common';

export type SkeletonVariant = 'list' | 'panel' | 'detail' | 'form';

@Component({
  selector: 'app-skeleton',
  standalone: true,
  imports: [NgClass],
  template: `
    <div
      class="heat-skeleton"
      role="status"
      [attr.aria-label]="label || null"
      [attr.aria-busy]="true"
    >
      @switch (variant) {
        @case ('list') {
          <div class="space-y-3">
            @for (_ of rows; track $index) {
              <div class="flex items-center justify-between gap-3 border-b border-heat-border pb-3">
                <div class="min-w-0 flex-1 space-y-2">
                  <div class="heat-skeleton-bar h-5 w-2/5 max-w-[12rem]"></div>
                  <div class="heat-skeleton-bar h-3 w-3/5 max-w-[16rem]"></div>
                </div>
                <div class="heat-skeleton-bar h-8 w-20 shrink-0"></div>
              </div>
            }
          </div>
        }
        @case ('detail') {
          <div class="space-y-6">
            <div class="space-y-3">
              <div class="heat-skeleton-bar h-4 w-24"></div>
              <div class="heat-skeleton-bar h-10 w-2/3 max-w-md"></div>
              <div class="heat-skeleton-bar h-4 w-40"></div>
            </div>
            <div class="heat-panel space-y-3 p-4 sm:p-5">
              <div class="heat-skeleton-bar h-6 w-48"></div>
              @for (_ of rows; track $index) {
                <div class="heat-skeleton-bar h-4 w-full"></div>
              }
            </div>
          </div>
        }
        @case ('form') {
          <div class="space-y-4">
            @for (_ of rows; track $index) {
              <div class="space-y-2">
                <div class="heat-skeleton-bar h-3 w-24"></div>
                <div class="heat-skeleton-bar h-10 w-full"></div>
              </div>
            }
            <div class="heat-skeleton-bar h-10 w-36"></div>
          </div>
        }
        @default {
          <div class="heat-panel space-y-3 p-4 sm:p-5">
            <div class="heat-skeleton-bar h-6 w-40"></div>
            @for (_ of rows; track $index) {
              <div
                class="heat-skeleton-bar h-4"
                [ngClass]="$index % 2 === 0 ? 'w-full' : 'w-4/5'"
              ></div>
            }
          </div>
        }
      }
    </div>
  `,
})
export class SkeletonComponent {
  @Input() variant: SkeletonVariant = 'panel';
  @Input() lines = 4;
  @Input() label = '';

  get rows(): number[] {
    const n = Math.max(1, Math.min(12, this.lines));
    return Array.from({ length: n }, (_, i) => i);
  }
}
