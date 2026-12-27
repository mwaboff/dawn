import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { AudienceMark } from '../../audience/audience-mark';
import { JournalText } from '../../markdown/journal-text/journal-text';
import { PartForm } from '../../page-editor/page-form';

/** The page that the answers make, before it is made: what is in it, and which parts are meant for players. */
@Component({
  selector: 'app-journal-frame-review',
  imports: [AudienceMark, JournalText],
  template: `
    <p class="page-readers">
      <app-journal-audience-mark aria-hidden="true" [audience]="{ kind: 'GM' }" />
      {{ parts().length > 0 ? 'One page, GM only until you share it.' : 'An empty page, GM only until you share it.' }}
    </p>
    @for (part of parts(); track part.key) {
      @let isForGm = part.audience?.kind === 'GM';
      @let words = isForGm ? 'Always GM only' : 'For players';
      <section [class.is-for-gm]="isForGm">
        <div class="top">
          <h2>{{ part.heading }}</h2>
          <button type="button" class="btn-quiet" [attr.aria-label]="words + ', ' + part.heading + '. Change'" [disabled]="isSaving()" (click)="switched.emit(part.key)">
            <app-journal-audience-mark aria-hidden="true" [audience]="{ kind: isForGm ? 'GM' : 'ALL' }" />
            {{ words }}
          </button>
        </div>
        <app-journal-text [text]="part.text" [campaignId]="campaignId()" />
      </section>
    }
  `,
  styles: `
    .page-readers { display: flex; align-items: center; gap: 7px; margin-top: 8px; color: var(--color-parchment-a85); }
    section { margin-top: 14px; padding: 6px 0 14px; border-top: 1px solid var(--journal-line); }
    .is-for-gm { margin-inline: -8px; padding-inline: 8px; border: 1px solid var(--color-parchment-a25); border-radius: 5px; background: color-mix(in srgb, var(--color-text-darker) 50%, transparent); }
    .top { display: flex; align-items: center; justify-content: space-between; gap: 4px 12px; margin-bottom: 4px; }
    h2 { min-width: 0; font-size: 1.1875rem; line-height: 1.3; color: var(--color-accent-bright); overflow-wrap: anywhere; }
    .btn-quiet { display: inline-flex; flex: none; align-items: center; gap: 7px; min-height: 44px; font-size: .9375rem; }
    /* Its own tip speaks of the page as it is now, not of what the part is meant for. */
    app-journal-audience-mark { pointer-events: none; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FrameReview {
  readonly campaignId = input.required<number>();
  readonly parts = input.required<readonly PartForm[]>();
  readonly isSaving = input(false);
  /** The key of the part that is now meant for the others. */
  readonly switched = output<string>();
}
