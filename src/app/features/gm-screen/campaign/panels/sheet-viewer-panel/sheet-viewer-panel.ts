import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';

import { CampaignCharacterSheet } from '../../../../../shared/models/campaign-api.model';
import { CharacterSheetView } from '../../../../character-sheet/models/character-sheet-view.model';
import { FlashOnChange } from '../../flash-on-change.directive';
import { GmScreenContext } from '../../gm-screen-context.service';
import { LiveStatus } from '../../live-status/live-status';
import { PartySheets } from '../../party-sheets.service';
import { PartyMemberDetail } from './components/party-member-detail/party-member-detail';

export interface PartyGroup {
  readonly label: string;
  readonly members: readonly CampaignCharacterSheet[];
}

/**
 * Every campaign character as a vitals-first roster, because mid-combat the GM's question is
 * "what is everyone's Evasion and who is bloodied", not "show me one sheet". Each row expands into
 * the full stat block. {@link PartySheets} loads the sheets and keeps them current.
 */
@Component({
  selector: 'app-sheet-viewer-panel',
  templateUrl: './sheet-viewer-panel.html',
  styleUrl: './sheet-viewer-panel.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FlashOnChange, LiveStatus, PartyMemberDetail],
})
export class SheetViewerPanel {
  private readonly context = inject(GmScreenContext);
  private readonly partySheets = inject(PartySheets);

  readonly expandedId = signal<number | null>(null);

  readonly groups = computed<readonly PartyGroup[]>(() => {
    const campaign = this.context.campaign();
    return [
      { label: 'Player characters', members: campaign?.playerCharacters ?? [] },
      { label: 'NPCs', members: campaign?.nonPlayerCharacters ?? [] },
    ].filter(group => group.members.length > 0);
  });

  readonly hasMembers = computed(() => this.groups().length > 0);

  sheetFor(id: number): CharacterSheetView | null {
    return this.partySheets.sheets().get(id) ?? null;
  }

  hasFailed(id: number): boolean {
    return this.partySheets.failedIds().has(id);
  }

  isExpanded(id: number): boolean {
    return this.expandedId() === id;
  }

  /** One open at a time: two full stat blocks in a panel column is unreadable. */
  toggle(id: number): void {
    this.expandedId.update(current => (current === id ? null : id));
  }
}
