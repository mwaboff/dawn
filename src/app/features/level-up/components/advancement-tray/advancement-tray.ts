import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, computed, inject, input, output, viewChild, viewChildren,
} from '@angular/core';
import { FormatTextPipe } from '../../../../shared/pipes/format-text.pipe';
import { focusAfterRender } from '../../../../shared/utils/focus.utils';
import { CharacterSheetView } from '../../../character-sheet/models/character-sheet-view.model';
import {
  AdvancementChoice, AvailableAdvancement, LevelUpOptionsResponse, TraitEnum,
} from '../../models/level-up-api.model';
import { addBlockedReason, advancementLabel, BOTH_SLOTS_USED, statChange, unfinishableReason } from '../../utils/advancement-copy.utils';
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

const DOUBLE_CLICK_MS = 500;
/** Less than the distance between two rows, more than a finger drifts between two taps. */
const DOUBLE_CLICK_PX = 24;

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

  /** The click that last added or removed a pick. */
  private lastMove?: MouseEvent;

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
      const reason = addBlockedReason(option, this.choices(), this.availableAdvancements())
        ?? unfinishableReason(option, this.choices(), this.characterSheet(), this.levelUpOptions());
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

  constructor() {
    const document = inject(DOCUMENT);
    const listener = (event: MouseEvent) => this.dropSecondClick(event);
    document.addEventListener('click', listener, { capture: true });
    inject(DestroyRef).onDestroy(() => document.removeEventListener('click', listener, { capture: true }));
  }

  onAdd(row: CatalogueRow, event: MouseEvent): void {
    if (row.blocked) return;
    this.lastMove = event;
    this.added.emit(row.option);
    // Its panel opens in the tray, which may be off screen above the list.
    if (this.needsConfig(row.option.type)) focusAfterRender(() => this.entryNames().at(-1), this.injector);
  }

  onRemove(key: number, event: MouseEvent): void {
    this.lastMove = event;
    this.removed.emit(key);
    // The button that had focus is gone.
    focusAfterRender(() => this.trayTitle(), this.injector);
  }

  /**
   * Adding or removing a pick moves the page under the pointer, so the second half of a double-click
   * would land on something the player never aimed at. Judged by time and place, so it doesn't depend
   * on how a browser counts clicks and taps. A click from the keyboard has a count of 0. An ignored
   * click does not start the wait again, so pressing steadily still gets through.
   */
  private dropSecondClick(event: MouseEvent): void {
    const last = this.lastMove;
    if (!last || event.detail === 0) return;
    const soon = event.timeStamp - last.timeStamp < DOUBLE_CLICK_MS;
    const near = Math.hypot(event.clientX - last.clientX, event.clientY - last.clientY) < DOUBLE_CLICK_PX;
    if (!soon || !near) return;
    event.preventDefault();
    event.stopPropagation();
  }

  private entryDetail(option: AvailableAdvancement, taken: number): string {
    if (option.type === 'GAIN_DOMAIN_CARD') return 'Choose it in the Domain Card step';
    const change = statChange(option.type, this.characterSheet(), this.levelUpOptions(), taken, 1);
    const cost = option.cost === ADVANCEMENT_SLOTS ? 'Uses both slots' : '';
    return [change && `${change.stat} ${change.before} → ${change.after}`, cost].filter(Boolean).join('. ');
  }
}
