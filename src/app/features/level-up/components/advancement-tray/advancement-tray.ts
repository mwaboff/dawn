import {
  ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, inject, input, output, viewChild, viewChildren,
} from '@angular/core';
import { FormatTextPipe } from '../../../../shared/pipes/format-text.pipe';
import { CharacterSheetView } from '../../../character-sheet/models/character-sheet-view.model';
import {
  AdvancementChoice, AvailableAdvancement, LevelUpOptionsResponse, TraitEnum,
} from '../../models/level-up-api.model';
import { addBlockedReason, advancementLabel, BOTH_SLOTS_USED, statChange } from '../../utils/advancement-copy.utils';
import { ADVANCEMENT_SLOTS, countOfType, needsConfiguration, slotsUsed } from '../../utils/advancement-selection.utils';
import { AdvancementConfig } from '../advancement-config/advancement-config';

/** One chosen advancement. The key outlives changes to the choice, so its open panel keeps its state. */
export interface AdvancementPick {
  readonly key: number;
  readonly choice: AdvancementChoice;
}

interface TrayEntry {
  key: number;
  option: AvailableAdvancement;
  choice: AdvancementChoice;
  label: string;
  /** What the pick does, beside its name; empty when the open panel says it all. */
  detail: string;
  excludedTraits: TraitEnum[];
  earlierUpgrades: AdvancementChoice[];
}

interface CatalogueRow {
  option: AvailableAdvancement;
  label: string;
  left: number;
  chosen: boolean;
  blocked: boolean;
  /** Said beside the row. Both slots being used is said once, above the list. */
  reason: string | null;
}

/** The beta Advancements step: what the player has chosen on top, each set up in place, and the options below. */
@Component({
  selector: 'app-advancement-tray',
  imports: [AdvancementConfig, FormatTextPipe],
  templateUrl: './advancement-tray.html',
  styleUrl: './advancement-tray.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdvancementTray {
  private readonly injector = inject(Injector);

  readonly picks = input.required<readonly AdvancementPick[]>();
  readonly availableAdvancements = input.required<AvailableAdvancement[]>();
  readonly characterSheet = input.required<CharacterSheetView>();
  readonly levelUpOptions = input.required<LevelUpOptionsResponse>();
  readonly newExperienceDescription = input<string>('');

  readonly added = output<AvailableAdvancement>();
  readonly removed = output<number>();
  readonly configured = output<AdvancementPick>();

  private readonly trayTitle = viewChild.required<ElementRef<HTMLElement>>('trayTitle');
  private readonly entryNames = viewChildren<ElementRef<HTMLElement>>('entryName');

  readonly slots = ADVANCEMENT_SLOTS;
  readonly needsConfig = needsConfiguration;
  private readonly choices = computed(() => this.picks().map(p => p.choice));
  readonly usedSlots = computed(() => slotsUsed(this.choices(), this.availableAdvancements()));
  readonly emptySlots = computed(() => Array.from({ length: Math.max(0, this.slots - this.usedSlots()) }, (_, i) => i));

  readonly catalogueHint = computed(() =>
    this.usedSlots() >= this.slots ? BOTH_SLOTS_USED : 'Each option uses one slot unless it says otherwise.'
  );

  readonly entries = computed<TrayEntry[]>(() => this.picks().flatMap(({ key, choice }, index) => {
    const option = this.availableAdvancements().find(a => a.type === choice.type);
    if (!option) return [];
    const earlier = this.choices().slice(0, index).filter(c => c.type === choice.type);
    return [{
      key, option, choice,
      label: advancementLabel(choice.type),
      detail: this.entryDetail(option, earlier.length),
      excludedTraits: this.choices().filter((_, i) => i !== index).flatMap(c => c.traits ?? []),
      earlierUpgrades: choice.type === 'UPGRADE_SUBCLASS' ? earlier : [],
    }];
  }));

  readonly catalogue = computed<CatalogueRow[]>(() =>
    this.availableAdvancements().filter(a => a.remaining > 0).map(option => {
      const reason = addBlockedReason(option, this.choices(), this.availableAdvancements());
      const count = countOfType(this.choices(), option.type);
      return {
        option,
        label: advancementLabel(option.type),
        left: option.remaining - count,
        chosen: count > 0,
        blocked: reason !== null,
        reason: reason === BOTH_SLOTS_USED ? null : reason,
      };
    })
  );

  readonly unavailable = computed(() =>
    this.availableAdvancements().filter(a => a.remaining <= 0).map(option => ({
      type: option.type,
      label: advancementLabel(option.type),
      reason: addBlockedReason(option, this.choices(), this.availableAdvancements()),
    }))
  );

  onAdd(row: CatalogueRow): void {
    if (row.blocked) return;
    this.added.emit(row.option);
    // Its panel opens in the tray, which may be off screen above the list.
    if (this.needsConfig(row.option.type)) this.focusAfterRender(() => this.entryNames().at(-1));
  }

  onRemove(key: number): void {
    this.removed.emit(key);
    // The button that had focus is gone.
    this.focusAfterRender(() => this.trayTitle());
  }

  private entryDetail(option: AvailableAdvancement, taken: number): string {
    if (option.type === 'GAIN_DOMAIN_CARD') return 'Choose it in the Domain Card step';
    const change = statChange(option.type, this.characterSheet(), taken, 1);
    const cost = option.cost === ADVANCEMENT_SLOTS ? 'Uses both slots' : '';
    return [change && `${change.stat} ${change.before} → ${change.after}`, cost].filter(Boolean).join('. ');
  }

  private focusAfterRender(target: () => ElementRef<HTMLElement> | undefined): void {
    afterNextRender(() => target()?.nativeElement.focus(), { injector: this.injector });
  }
}
