import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output } from '@angular/core';

import { ResourceTracker } from '../../../../../../../shared/components/resource-tracker/resource-tracker';
import { FlashOnChange } from '../../../../flash-on-change.directive';
import { PartySheet } from '../../../../party-sheets.service';
import { PartyNumbers, armorSlots, hpLeftText, partyNumbers, stressLeftText } from '../../party-numbers';
import { RecentChange, changeText, followChange } from '../../recent-change';

/**
 * One character as the GM glances at it: what is left, what it takes to hit them, and what just changed.
 * The height is the same in every state, so that nothing below ever moves. The name opens the character;
 * nothing else can be pressed, because the GM can't change a character's numbers.
 */
@Component({
  selector: 'app-party-card',
  templateUrl: './party-card.html',
  styleUrl: './party-card.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FlashOnChange, ResourceTracker],
  host: {
    '[class.is-danger]': 'isInDanger()',
    '[class.is-old]': '!!stale()',
    '[class.is-short]': 'isShort()',
  },
})
export class PartyCard {
  readonly name = input.required<string>();
  /** Null until it has loaded once. */
  readonly sheet = input.required<PartySheet | null>();
  readonly hasFailed = input(false);
  /** Why the numbers may be old, and how old. Empty while they are current. */
  readonly stale = input('');
  readonly now = input.required<number>();
  readonly isOpen = input(false);
  /** One line with the name and what changes most: HP, Stress and Hope. */
  readonly isShort = input(false);

  /** The name was pressed. Carries its button, for the focus to come back to. */
  readonly opened = output<HTMLElement>();

  readonly numbers = computed(() => {
    const sheet = this.sheet();
    return sheet ? partyNumbers(sheet) : null;
  });
  readonly armorSlots = computed(() => {
    const sheet = this.sheet();
    return sheet ? armorSlots(sheet) : 0;
  });
  readonly isInDanger = computed(() => {
    const numbers = this.numbers();
    return !!numbers && (numbers.hpLeft <= 1 || numbers.stressLeft === 0);
  });

  /** Lives as long as the card, which is as long as the character is in the party. */
  private readonly change = linkedSignal<PartyNumbers | null, RecentChange | null>({
    source: this.numbers,
    computation: (latest, previous) => (latest ? followChange(previous?.value ?? null, latest, Date.now()) : null),
  });
  readonly note = computed(() => this.stale() || changeText(this.change(), this.now()));

  protected readonly hpLeftText = hpLeftText;
  protected readonly stressLeftText = stressLeftText;
}
