import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { DomainCardSummary } from '../../../character-sheet/models/character-sheet-view.model';
import { domainCardFacts } from '../../utils/domain-access.utils';

/** Pick one domain card the character owns. Beta layout only. */
@Component({
  selector: 'app-owned-card-options',
  templateUrl: './owned-card-options.html',
  styleUrl: './owned-card-options.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OwnedCardOptions {
  readonly cards = input.required<DomainCardSummary[]>();
  readonly prompt = input.required<string>();
  readonly groupName = input.required<string>();
  readonly selectedId = input<number>();
  /** When given, each row says whether its card is in the loadout or the vault. */
  readonly loadoutCardIds = input<number[]>();
  /** Set when the choice depends on a card's level, which a locked card doesn't reveal. */
  readonly needsLevel = input(false);

  readonly cardChosen = output<DomainCardSummary>();

  readonly rows = computed(() => this.cards().map(card => {
    const blocked = this.needsLevel() && card.level === undefined;
    const loadout = this.loadoutCardIds();
    return {
      card,
      blocked,
      facts: blocked ? 'Locked, so it cannot be chosen' : domainCardFacts(card.domainName, card.level),
      place: loadout && (loadout.includes(card.id) ? 'Loadout' : 'Vault'),
    };
  }));
}
