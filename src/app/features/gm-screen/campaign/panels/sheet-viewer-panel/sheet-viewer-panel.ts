import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { CampaignCharacterSheet } from '../../../../../shared/models/campaign-api.model';
import { injectNow } from '../../data-age';
import { GmScreenContext } from '../../gm-screen-context.service';
import { PartySheet, PartySheets } from '../../party-sheets.service';
import { PartyCard } from './components/party-card/party-card';
import { injectStaleText } from './stale-text';

export interface PartyGroup {
  readonly label: string;
  readonly members: readonly CampaignCharacterSheet[];
}

/** A character whose name was pressed, and the button it was pressed on. */
export interface PressedCharacter {
  readonly id: number;
  readonly origin: HTMLElement;
}

/**
 * Every campaign character, one card each, because mid-combat the GM's question is "who is nearly down
 * and what does it take to hit them". {@link PartySheets} loads the sheets and keeps them current.
 */
@Component({
  selector: 'app-sheet-viewer-panel',
  templateUrl: './sheet-viewer-panel.html',
  styleUrl: './sheet-viewer-panel.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PartyCard],
  host: { '[class.is-short]': 'isShort()' },
})
export class SheetViewerPanel {
  private readonly context = inject(GmScreenContext);
  private readonly partySheets = inject(PartySheets);
  protected readonly staleText = injectStaleText();
  protected readonly now = injectNow();

  /** Whose character is open over the stage. */
  readonly openId = input<number | null>(null);
  /** Each character on one line, for a page that needs the room. */
  readonly isShort = input(false);
  readonly pressed = output<PressedCharacter>();

  readonly groups = computed<readonly PartyGroup[]>(() => {
    const campaign = this.context.campaign();
    return [
      { label: 'Player characters', members: campaign?.playerCharacters ?? [] },
      { label: 'NPCs', members: campaign?.nonPlayerCharacters ?? [] },
    ].filter(group => group.members.length > 0);
  });

  readonly hasMembers = computed(() => this.groups().length > 0);

  sheetFor(id: number): PartySheet | null {
    return this.partySheets.sheets().get(id) ?? null;
  }

  hasFailed(id: number): boolean {
    return this.partySheets.failedSince().has(id);
  }
}
