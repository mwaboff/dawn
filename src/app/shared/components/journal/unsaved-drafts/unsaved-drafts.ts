import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';

import { ConfirmDialog } from '../../confirm-dialog/confirm-dialog';
import { StoredDraft } from '../journal-drafts.service';

/** Says what was written on this device and not saved, and leads back to it. */
@Component({
  selector: 'app-journal-unsaved-drafts',
  imports: [ConfirmDialog],
  template: `
    @for (draft of drafts(); track draft.key) {
      <div class="journal-notice">
        <p>{{ textFor(draft) }}</p>
        <span class="acts">
          <button type="button" class="journal-link" (click)="goOn.emit(draft)">Continue</button>
          <button type="button" class="journal-link quiet" (click)="asking.set(draft)">Discard</button>
        </span>
      </div>
    }
    @if (asking(); as draft) {
      <app-confirm-dialog title="Discard your changes?" message="You can’t get them back." confirmLabel="Discard" cancelLabel="Keep them" surface="sheet"
        (confirmed)="asking.set(null); discard.emit(draft)" (cancelled)="asking.set(null)" />
    }
  `,
  styles: `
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
    if (pageId !== null) return `Your changes to ${pageId === this.pageId() ? 'this page' : `“${start.title}”`} aren’t saved.`;
    const title = form.title.trim();
    return `Your new page${title && ` “${title}”`} isn’t saved.`;
  }
}
