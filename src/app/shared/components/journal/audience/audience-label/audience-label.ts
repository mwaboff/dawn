import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { AudienceMark } from '../audience-mark';
import { PartSign } from '../part-readers';

/** Who sees a thing, as its sign and in words. */
@Component({
  selector: 'app-journal-audience-label',
  imports: [AudienceMark],
  template: `
    @if (sign().unsure === 'saving') {
      <span class="saving">{{ sign().words }}</span>
    } @else {
      <app-journal-audience-mark [attr.aria-hidden]="hasWords() || null" [audience]="sign().readers" [label]="sign().words" />
      @if (hasWords()) {
        <span class="who__words">{{ sign().words }}</span>
        @if (isOnceSaved()) {
          <span class="who__once">once you save</span>
        }
      }
    }
  `,
  styles: `
    :host { display: inline-flex; align-items: center; gap: 7px; min-width: 0; font-size: .9375rem; line-height: 1.25; color: var(--color-parchment-a85); }
    :host(.is-shared) { color: var(--color-accent-bright); }
    .who__words { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .who__once { flex: none; margin-left: -3px; }
    /* Most answers are here before anybody could read it. Until then nothing is claimed. */
    .saving { color: var(--color-parchment-a70); animation: wait .4s step-end; }
    @keyframes wait { from { opacity: 0; } }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.is-shared]': '!sign().unsure && sign().readers?.kind !== "GM"' },
})
export class AudienceLabel {
  readonly sign = input.required<Pick<PartSign, 'readers' | 'words' | 'unsure'>>();
  readonly hasWords = input(true);
  /** The sign is not true yet. */
  readonly isOnceSaved = input(false);
}
