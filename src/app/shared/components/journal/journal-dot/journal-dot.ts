import { ChangeDetectionStrategy, Component } from '@angular/core';

/** Marks what the reader has not opened yet. */
@Component({
  selector: 'app-journal-dot',
  template: '<span class="sr-only">New</span>',
  styles: ':host { position: relative; flex: none; display: inline-block; width: 9px; height: 9px; border-radius: 50%; background: var(--color-accent-bright); }',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JournalDot {}
