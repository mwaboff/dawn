import { ChangeDetectionStrategy, Component, booleanAttribute, input, output, signal } from '@angular/core';

import { JournalPageKind } from '../../../models/journal-api.model';
import { Popover } from '../../popover/popover';

/** What a GM can begin from "New". */
export const WRITABLE_KINDS: readonly { readonly kind: JournalPageKind; readonly label: string }[] = [
  { kind: 'PERSON', label: 'Person' },
  { kind: 'PLACE', label: 'Place' },
  { kind: 'MAP', label: 'Map' },
  { kind: 'QUEST', label: 'Quest' },
  { kind: 'HISTORY', label: 'History' },
  { kind: 'PICTURE', label: 'Picture' },
  { kind: 'FRAME', label: 'Campaign frame' },
  { kind: 'OTHER', label: 'Other' },
];

export interface PageStart {
  readonly kind: JournalPageKind;
  readonly title: string;
  /** The button it was begun with. */
  readonly origin: HTMLElement;
}

/** The button for a new page, and the window that asks what it is about. */
@Component({
  selector: 'app-journal-new-page',
  imports: [Popover],
  template: `
    <button #opener type="button" aria-haspopup="dialog" [class]="hasWords() ? 'btn btn--secondary' : 'journal-icon'"
      [attr.aria-label]="hasWords() ? null : 'New page'" [attr.aria-expanded]="isOpen()" (click)="isOpen() ? isOpen.set(false) : open()">
      @if (hasWords()) {
        New page
      } @else {
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
      }
    </button>
    @if (isOpen()) {
      <app-popover title="New" [origin]="opener" (closed)="isOpen.set(false)">
        @for (choice of kinds; track choice.kind) {
          <button type="button" class="journal-option" (click)="choose(choice.kind, opener)">{{ choice.label }}</button>
        }
      </app-popover>
    }
  `,
  styles: '.btn { --control-min-h: 44px; font-size: .9375rem; }',
  styleUrl: '../journal-shared.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewPage {
  /** "New page" instead of the sign alone. */
  readonly hasWords = input(false, { transform: booleanAttribute });
  readonly chosen = output<PageStart>();
  readonly isOpen = signal(false);
  readonly kinds = WRITABLE_KINDS;
  private title = '';

  /** Asks what the page is about, which may have a title already. */
  open(title = ''): void {
    this.title = title;
    this.isOpen.set(true);
  }

  choose(kind: JournalPageKind, origin: HTMLElement): void {
    this.isOpen.set(false);
    this.chosen.emit({ kind, title: this.title, origin });
  }
}
