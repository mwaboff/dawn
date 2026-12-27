import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { JournalNpc } from '../../../../models/journal-api.model';

/** More would push the text of a new page off a phone's screen. The others are in "Details". */
const MOST = 6;

/** The NPCs without a page, to begin one with their name and sheet. */
@Component({
  selector: 'app-journal-npc-choice',
  template: `
    <p id="journal-npcs">From your NPCs</p>
    <div role="group" aria-labelledby="journal-npcs">
      @for (npc of npcs().slice(0, most); track npc.sheetId) {
        <button type="button" class="btn btn--secondary" (click)="chosen.emit(npc)">{{ npc.name }}</button>
      }
    </div>
  `,
  styles: `
    :host { display: block; margin-top: 14px; }
    p { font-size: .9375rem; color: var(--color-parchment-a70); }
    div { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
    .btn { max-width: 100%; padding-inline: 14px; font-size: .9375rem; overflow-wrap: anywhere; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NpcChoice {
  readonly npcs = input.required<readonly JournalNpc[]>();
  readonly chosen = output<JournalNpc>();
  readonly most = MOST;
}
