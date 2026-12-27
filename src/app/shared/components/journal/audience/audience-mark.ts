import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { JournalAudience, JournalPlayer } from '../../../models/journal-api.model';
import { audienceWords } from './audience-words';
import { NOT_KNOWN } from './part-readers';

/** A lock, an eye, one figure. Always with its words, for those who don't see the shape. */
const SIGNS: Record<JournalAudience['kind'], string> = {
  GM: 'M5 10.5h14V20H5zM8 10.5V7.8a4 4 0 0 1 8 0v2.7',
  ALL: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM9.2 12a2.8 2.8 0 1 0 5.6 0a2.8 2.8 0 1 0-5.6 0',
  SOME: 'M8.4 8a3.6 3.6 0 1 0 7.2 0a3.6 3.6 0 1 0-7.2 0M4.8 19.5c.6-4 3.4-6 7.2-6s6.6 2 7.2 6',
};
const QUESTION_MARK = 'M8.5 8.8a3.6 3.6 0 1 1 5.4 3.1c-1.2.7-1.9 1.4-1.9 2.9M12 18.6v.1';

/** Who sees a thing, as its sign. Only ever for a GM. */
@Component({
  selector: 'app-journal-audience-mark',
  template: `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path [attr.d]="sign()" />
    </svg>
    <span class="sr-only">{{ words() }}</span>
  `,
  styles: `
    :host { position: relative; display: inline-flex; flex: none; color: var(--color-parchment-a70); }
    :host([data-kind='ALL']), :host([data-kind='SOME']) { color: var(--color-accent); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[attr.data-kind]': 'audience()?.kind', '[title]': 'words()' },
})
export class AudienceMark {
  /** Null while nobody can say. */
  readonly audience = input.required<JournalAudience | null>();
  /** The players of the campaign, for the names. */
  readonly players = input<readonly JournalPlayer[]>([]);

  readonly sign = computed(() => {
    const audience = this.audience();
    return audience ? SIGNS[audience.kind] : QUESTION_MARK;
  });
  readonly words = computed(() => {
    const audience = this.audience();
    return audience ? audienceWords(audience, this.players()) : NOT_KNOWN.words;
  });
}
