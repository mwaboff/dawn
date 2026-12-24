import { CdkTrapFocus } from '@angular/cdk/a11y';
import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, inject, input, output, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';

import { DiceRollerService } from '../../../../../../../core/services/dice-roller.service';
import { ResourceTracker } from '../../../../../../../shared/components/resource-tracker/resource-tracker';
import { ScreenLayout } from '../../../../../../../shared/services/screen-layout.service';
import { characterSheetPath } from '../../../../../../character-sheet/character-sheet-routes';
import { injectNow } from '../../../../data-age';
import { GmScreenContext } from '../../../../gm-screen-context.service';
import { PartySheets } from '../../../../party-sheets.service';
import { hpLeftText, partyNumbers, stressLeftText } from '../../party-numbers';
import { injectStaleText } from '../../stale-text';
import { PartyMemberDetail } from '../party-member-detail/party-member-detail';

/** Ids must be unique in the document. */
let nextTitleId = 0;

/**
 * One character in full, over the stage, with the party still in view beside it. Where the party isn't
 * beside the stage, it covers the screen. The GM screen page decides when it is there, one per character.
 */
@Component({
  selector: 'app-party-character',
  templateUrl: './party-character.html',
  styleUrl: './party-character.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CdkTrapFocus, PartyMemberDetail, ResourceTracker, RouterLink],
  host: { '[class.covers-all]': 'coversAll()', '(document:keydown.escape)': 'onEscape($event)' },
})
export class PartyCharacter {
  private readonly context = inject(GmScreenContext);
  private readonly partySheets = inject(PartySheets);
  private readonly staleText = injectStaleText();
  private readonly now = injectNow();
  private readonly screen = inject(ScreenLayout);
  private readonly dice = inject(DiceRollerService);

  readonly characterId = input.required<number>();
  /** The name that opened it, which gets the focus back. */
  readonly origin = input.required<HTMLElement>();
  readonly closed = output<void>();

  private readonly closeButton = viewChild.required<ElementRef<HTMLButtonElement>>('closeButton');

  protected readonly titleId = `party-character-${nextTitleId++}`;
  /** It covers everything then, so the focus stays inside. */
  protected readonly coversAll = computed(() => this.screen.isPhone() || this.screen.kind() === 'upright');

  readonly member = computed(() => {
    const campaign = this.context.campaign();
    return [...(campaign?.playerCharacters ?? []), ...(campaign?.nonPlayerCharacters ?? [])]
      .find(member => member.id === this.characterId());
  });
  readonly sheet = computed(() => this.partySheets.sheets().get(this.characterId()) ?? null);
  readonly numbers = computed(() => {
    const sheet = this.sheet();
    return sheet ? partyNumbers(sheet) : null;
  });
  readonly name = computed(() => this.member()?.name ?? this.sheet()?.name ?? '');
  readonly classes = computed(() => (this.sheet()?.classEntries ?? []).map(entry => entry.className).join(', '));
  readonly sheetPath = computed(() => characterSheetPath(this.characterId()));
  readonly stale = computed(() => this.staleText(this.characterId(), this.now()));
  readonly hasFailed = computed(() => this.partySheets.failedSince().has(this.characterId()));

  protected readonly hpLeftText = hpLeftText;
  protected readonly stressLeftText = stressLeftText;

  constructor() {
    // The dice would stay open out of sight, and take the first Escape.
    if (this.coversAll()) this.dice.close();
    afterNextRender(() => this.closeButton().nativeElement.focus({ preventScroll: true }));
  }

  protected close(): void {
    // A character who has left the campaign has no name to go back to.
    const target = this.origin().isConnected ? this.origin() : document.getElementById('party-title');
    target?.focus();
    this.closed.emit();
  }

  protected onEscape(event: Event): void {
    // The dice tray or a small window in front of this one takes the key first.
    if (event.defaultPrevented) return;
    event.preventDefault();
    this.close();
  }
}
