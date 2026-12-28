import { ChangeDetectionStrategy, Component } from '@angular/core';

/** The sign on both buttons that reorder the tabs: beside the tabs, and in the top row of a phone. */
@Component({
  selector: 'app-reorder-icon',
  template: `
    <svg viewBox="0 0 18 14" width="18" height="14" aria-hidden="true">
      <path d="M5 1 1.5 4.5 5 8M2 4.5h11M13 6l3.5 3.5L13 13M16 9.5H5" fill="none" stroke="currentColor" stroke-width="1.6" />
    </svg>
  `,
  styles: ':host { display: contents; }',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReorderIcon {}
