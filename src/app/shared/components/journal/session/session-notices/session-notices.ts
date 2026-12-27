import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';

import { ConfirmDialog } from '../../../confirm-dialog/confirm-dialog';
import { SaveProblem } from '../../../save-problem/save-problem';
import { JournalSession } from '../journal-session';

/** What a GM has to know about sessions wherever they are: one that nobody ended, one that didn't start, lines that are left over. */
@Component({
  selector: 'app-journal-session-notices',
  imports: [ConfirmDialog, SaveProblem],
  template: `
    @let start = session().start;
    @if (start.failed() !== null) {
      <app-save-problem message="Couldn’t start the session." retryLabel="Try again to start the session" (retry)="start.start()" />
    }
    @if (session().forgotten(); as forgotten) {
      <div class="journal-notice">
        <p>{{ forgotten }}</p>
        <button type="button" class="journal-link" (click)="start.start()">Start session {{ session().nextNumber() }}</button>
      </div>
    }
    @for (line of session().lines.leftOver(); track line.key) {
      <div class="journal-notice">
        <p>This line isn’t saved. No session is running.</p>
        <p class="text">{{ line.text }}</p>
        <button type="button" class="journal-link" (click)="asking.set(line.key)">Discard</button>
      </div>
    }
    @if (asking(); as key) {
      <app-confirm-dialog title="Discard this line?" message="You can’t get it back." confirmLabel="Discard" cancelLabel="Keep it" surface="sheet"
        (confirmed)="asking.set(null); session().lines.discard(key)" (cancelled)="asking.set(null)" />
    }
  `,
  styles: `
    p { flex: 1 0 100%; overflow-wrap: anywhere; }
    .text { white-space: pre-wrap; color: var(--color-parchment-a85); }
    app-save-problem { --control-min-h: 44px; margin: 12px 18px 0; }
  `,
  styleUrl: '../../journal-shared.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionNotices {
  readonly session = input.required<JournalSession>();
  protected readonly asking = signal<string | null>(null);
}
