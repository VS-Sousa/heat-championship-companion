import { Component, Input } from '@angular/core';

@Component({
  selector: 'app-nav-icon',
  standalone: true,
  styles: [
    `
      :host {
        display: inline-flex;
        line-height: 0;
        color: inherit;
      }

      svg {
        color: inherit;
      }
    `,
  ],
  template: `
    <svg
      class="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.75"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      @switch (name) {
        @case ('dashboard') {
          <rect x="3" y="3" width="7" height="9" />
          <rect x="14" y="3" width="7" height="5" />
          <rect x="14" y="12" width="7" height="9" />
          <rect x="3" y="16" width="7" height="5" />
        }
        @case ('championships') {
          <path d="M8 21h8" />
          <path d="M12 17v4" />
          <path d="M7 4h10v5a5 5 0 0 1-10 0V4Z" />
          <path d="M17 6h2a2 2 0 0 1 0 4h-2" />
          <path d="M7 6H5a2 2 0 0 0 0 4h2" />
        }
        @case ('drivers') {
          <circle cx="12" cy="8" r="4" />
          <path d="M4 20c1.5-4 4.5-6 8-6s6.5 2 8 6" />
        }
        @case ('cars') {
          <path d="M3 14h18" />
          <path d="M5 14l1.5-5a2 2 0 0 1 1.9-1.4h7.2a2 2 0 0 1 1.9 1.4L19 14" />
          <circle cx="7.5" cy="16.5" r="1.5" />
          <circle cx="16.5" cy="16.5" r="1.5" />
          <path d="M7 9h10" />
        }
        @case ('tracks') {
          <path d="M4 15c2-1 4-1 6 0s4 1 6 0 4-1 6 0" />
          <path d="M4 19c2-1 4-1 6 0s4 1 6 0 4-1 6 0" />
          <path d="M14 4l6 3-6 3V4Z" />
          <path d="M14 4v11" />
        }
        @case ('associations') {
          <circle cx="8" cy="9" r="3" />
          <circle cx="17" cy="10" r="2.5" />
          <path d="M2 20c.8-3.5 3-5 6-5s5.2 1.5 6 5" />
          <path d="M15 15.5c2.5-.3 4.7.9 5.5 4.5" />
        }
        @case ('scoring') {
          <path d="M5 4h14v16H5z" />
          <path d="M9 9h6" />
          <path d="M9 13h6" />
          <path d="M9 17h3" />
        }
        @case ('garage') {
          <path d="M3 10l9-6 9 6v10H3V10Z" />
          <path d="M8 20v-6h8v6" />
          <path d="M8 17h8" />
        }
        @case ('badges') {
          <circle cx="12" cy="9" r="5" />
          <path d="M9 13.5L7 21l5-3 5 3-2-7.5" />
        }
        @case ('logRace') {
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        }
        @case ('races') {
          <path d="M4 19V5" />
          <path d="M4 19h16" />
          <path d="M8 15V9" />
          <path d="M12 15v-3" />
          <path d="M16 15V7" />
        }
        @case ('more') {
          <circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none" />
          <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
          <circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none" />
        }
        @case ('follow') {
          <path d="M3 3v18h18" />
          <path d="M7 14l4-4 3 3 5-6" />
        }
        @case ('configure') {
          <circle cx="12" cy="12" r="3" />
          <path
            d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
          />
        }
        @case ('modules') {
          <rect x="3" y="3" width="8" height="8" rx="1" />
          <rect x="13" y="3" width="8" height="8" rx="1" />
          <rect x="3" y="13" width="8" height="8" rx="1" />
          <path d="M16 16h4M18 14v4" />
        }
      }
    </svg>
  `,
})
export class NavIconComponent {
  @Input({ required: true }) name!: string;
}
