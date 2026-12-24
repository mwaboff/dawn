import {
  ChangeDetectionStrategy, Component, ElementRef, Injector, computed, inject, input, output, signal, viewChild,
} from '@angular/core';

import { ELITE_ADVERSARY_TYPES } from '../../../../../shared/utils/battle-points.utils';
import { focusAfterRender } from '../../../../../shared/utils/focus.utils';
import { titleCase } from '../../../../../shared/utils/text.utils';
import { TIERS } from '../../../../../shared/utils/tier.utils';
import { isPersonal, stepDown, stepUp } from '../../fight-roster.utils';
import { FightCopy, FightRow as FightRowData } from '../../fight.model';
import { QuantityStepper } from '../../../../../shared/components/quantity-stepper/quantity-stepper';

/** The server's limit. */
const MAX_LABEL_LENGTH = 100;

/**
 * One adversary in the fight, however many there are of it. Its name opens the copies, each with a name
 * and a tier of its own. A row that is taken out stays where it is until the next save, so that nothing
 * moves under the pointer, and offers to undo it.
 */
@Component({
  selector: 'app-fight-row',
  templateUrl: './fight-row.html',
  styleUrl: './fight-row.css',
  imports: [QuantityStepper],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FightRow {
  private readonly injector = inject(Injector);

  readonly row = input.required<FightRowData>();
  readonly partySize = input.required<number>();

  /** One press of + or −. */
  readonly stepped = output<1 | -1>();
  readonly copyRemoved = output<string>();
  readonly removalsUndone = output<void>();
  readonly named = output<{ localId: string; label: string }>();
  readonly tierChanged = output<{ localId: string; tier: number | undefined }>();

  private readonly nameButton = viewChild<ElementRef<HTMLElement>>('nameButton');
  private readonly undoButton = viewChild<ElementRef<HTMLElement>>('undoButton');

  readonly maxLabelLength = MAX_LABEL_LENGTH;
  readonly open = signal(false);

  readonly adversary = computed(() => this.row().adversary);
  readonly id = computed(() => `fight-row-${this.adversary().id}`);
  readonly count = computed(() => this.row().copies.length);
  readonly isGone = computed(() => this.count() === 0);
  readonly isElite = computed(() => ELITE_ADVERSARY_TYPES.has(this.row().type ?? ''));
  readonly stepUp = computed(() => stepUp(this.row(), this.partySize()));
  readonly stepDown = computed(() => stepDown(this.row(), this.partySize()));
  /** The bestiary doesn't offer adversaries the user can't see, so + only takes back what − took out. */
  readonly canAdd = computed(() => !this.adversary().restricted || this.row().removed.length > 0);

  /** Type and tier, and what is only visible after opening the row. */
  readonly facts = computed(() => {
    const { type, copies } = this.row();
    const { tier, expansionName } = this.adversary();
    const names = copies.flatMap(copy => copy.label || []);
    return [
      type ? titleCase(type) : `From ${expansionName ?? 'a book you don’t have'}`,
      describeTiers(copies, tier),
      names.length === 1 ? `“${names[0]}”` : names.length > 1 && `${names.length} named`,
    ].filter(Boolean).join(', ');
  });

  /** Says what was taken out when the row is empty, or when a name or tier went with it. */
  readonly removal = computed(() => {
    const { removed } = this.row();
    if (!this.isGone() && !removed.some(isPersonal)) return '';
    const names = removed.flatMap(copy => copy.label ? `“${copy.label}”` : []);
    const what = removed.length > 1 ? `${removed.length} removed` : 'Removed';
    return names.length ? `${what}: ${names.join(', ')}` : what;
  });

  /** The printed tier is not a choice of its own: choosing it takes the change back. */
  tiersFor(copy: FightCopy): { value: number | ''; label: string; selected: boolean }[] {
    const printed = this.adversary().tier;
    const chosen = copy.tierOverride ?? printed;
    return TIERS.map(tier => ({
      value: tier === printed ? '' : tier,
      label: tier === printed ? `Tier ${tier}` : `Tier ${tier}, was ${printed}`,
      selected: tier === chosen,
    }));
  }

  copyLabel(index: number): string {
    return this.count() > 1 ? `${this.adversary().name} ${index + 1}` : this.adversary().name;
  }

  stepLess(): void {
    this.stepped.emit(-1);
    this.focusUndoWhenGone();
  }

  removeCopy(localId: string): void {
    this.copyRemoved.emit(localId);
    focusAfterRender(() => this.nameButton(), this.injector);
    this.focusUndoWhenGone();
  }

  undo(): void {
    this.removalsUndone.emit();
    focusAfterRender(() => this.nameButton(), this.injector);
  }

  onLabelInput(localId: string, event: Event): void {
    this.named.emit({ localId, label: (event.target as HTMLInputElement).value });
  }

  onTierChange(localId: string, event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.tierChanged.emit({ localId, tier: value ? Number(value) : undefined });
  }

  /** The button that was pressed is gone with the last copy. */
  private focusUndoWhenGone(): void {
    focusAfterRender(() => (this.isGone() ? this.undoButton() : undefined), this.injector);
  }
}

function describeTiers(copies: readonly FightCopy[], printed: number | undefined): string {
  const tiers = new Set(copies.map(copy => copy.tierOverride ?? printed));
  if (tiers.size > 1) return 'mixed tiers';
  const [tier = printed] = tiers;
  if (tier === undefined) return '';
  return tier === printed || printed === undefined ? `tier ${tier}` : `tier ${tier}, was ${printed}`;
}
