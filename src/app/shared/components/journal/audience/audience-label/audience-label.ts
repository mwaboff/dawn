import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { AudienceMark } from '../audience-mark';
import { PartSign } from '../part-readers';

/** Who sees a thing, as its sign and in words. */
@Component({
  selector: 'app-journal-audience-label',
  imports: [AudienceMark],
  template: `
    @if (isSaving()) {
      <span class="saving">Saving</span>
    } @else {
      <app-journal-audience-mark [attr.aria-hidden]="hasWords() || null" [audience]="sign().readers" />
      @if (hasWords()) {
        <span class="who__words">{{ sign().words }}</span>
      }
    }
  `,
  styles: `
    :host { display: inline-flex; align-items: center; gap: 7px; min-width: 0; font-size: .9375rem; line-height: 1.25; color: var(--color-parchment-a85); }
    :host(.is-shared) { color: var(--color-accent-bright); }
    .who__words { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    /* Most answers are here before anybody could read it. Until then nothing is claimed. */
    .saving { color: var(--color-parchment-a70); animation: wait .4s step-end; }
    @keyframes wait { from { opacity: 0; } }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.is-shared]': '!isSaving() && sign().readers !== null && sign().readers!.kind !== "GM"' },
})
export class AudienceLabel {
  readonly sign = input.required<Pick<PartSign, 'readers' | 'words'>>();
  readonly hasWords = input(true);
  /** On its way to the server, so that neither the old nor the new is sure. */
  readonly isSaving = input(false);
}
