import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { CardData } from '../../../../shared/components/daggerheart-card/daggerheart-card.model';
import { domainCardFacts, domainCardLevel } from '../../utils/domain-access.utils';

/** A domain card the player is gaining, with the choice of loadout or vault. Beta layout only. */
@Component({
  selector: 'app-new-card-entry',
  templateUrl: './new-card-entry.html',
  styleUrl: './new-card-entry.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewCardEntry {
  readonly card = input.required<CardData>();
  readonly inLoadout = input.required<boolean>();
  /** Why the card can't go to the loadout; null when it can. */
  readonly loadoutBlocked = input<string | null>(null);

  readonly loadoutChanged = output<boolean>();
  readonly removed = output<void>();

  readonly reasonId = computed(() => `loadout-reason-${this.card().id}`);
  readonly facts = computed(() => domainCardFacts(this.card().subtitle, domainCardLevel(this.card())));

  onChoose(inLoadout: boolean): void {
    if (inLoadout === this.inLoadout() || (inLoadout && this.loadoutBlocked())) return;
    this.loadoutChanged.emit(inLoadout);
  }
}
