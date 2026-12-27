import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';

import { ConfirmDialog } from '../../confirm-dialog/confirm-dialog';
import { StoredDraft } from '../journal-drafts.service';

/** Longer titles are cut: beside the list there is little room. */
const MAX_TITLE = 42;

/** Says what was written on this device and not saved, and leads back to it. Several are folded into one line. */
@Component({
  selector: 'app-journal-unsaved-drafts',
  imports: [ConfirmDialog, NgTemplateOutlet],
  template: `
    @if (drafts().length > 1) {
      <details class="journal-notice journal-fold">
        <summary>{{ drafts().length }} unsaved pages</summary>
        <ul>
          @for (draft of drafts(); track draft.key) {
            <li><ng-container [ngTemplateOutlet]="offer" [ngTemplateOutletContext]="{ $implicit: draft }" /></li>
          }
        </ul>
      </details>
    } @else {
      @for (draft of drafts(); track draft.key) {
        <div class="journal-notice"><ng-container [ngTemplateOutlet]="offer" [ngTemplateOutletContext]="{ $implicit: draft }" /></div>
      }
    }

    <ng-template #offer let-draft>
      <p>{{ textFor(draft) }}</p>
      <span class="acts">
        <button type="button" class="journal-link" (click)="goOn.emit(draft)">Continue</button>
        <button type="button" class="journal-link quiet" (click)="asking.set(draft)">Discard</button>
      </span>
    </ng-template>

    @if (asking(); as draft) {
      <app-confirm-dialog title="Discard your changes?" message="You can’t get them back." confirmLabel="Discard" cancelLabel="Keep them" surface="sheet"
        (confirmed)="asking.set(null); discard.emit(draft)" (cancelled)="asking.set(null)" />
    }
  `,
  styles: `
    details.journal-notice { display: block; padding-block: 2px; }
    ul { list-style: none; padding-bottom: 6px; }
    li { padding-top: 8px; border-top: 1px solid var(--color-accent-a30); }
    p { overflow-wrap: anywhere; }
    .acts { display: flex; gap: 16px; }
    .quiet { color: var(--color-parchment-a70); }
  `,
  styleUrl: '../journal-shared.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnsavedDrafts {
  readonly drafts = input.required<readonly StoredDraft[]>();
  /** The page that is open, which needs no name. */
  readonly pageId = input<string | null>(null);
  readonly goOn = output<StoredDraft>();
  readonly discard = output<StoredDraft>();
  readonly asking = signal<StoredDraft | null>(null);

  textFor({ pageId, start, form }: StoredDraft): string {
    if (pageId !== null) return `Your changes to ${pageId === this.pageId() ? 'this page' : quoted(start.title)} aren’t saved.`;
    const title = form.title.trim();
    const name = title && ` ${quoted(title)}`;
    return form.answers ? `Your campaign frame${name} isn’t finished.` : `Your new page${name} isn’t saved.`;
  }
}

function quoted(title: string): string {
  return title.length > MAX_TITLE ? `“${title.slice(0, MAX_TITLE - 2).trim()}…”` : `“${title}”`;
}
