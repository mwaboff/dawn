import { Component, input, output, signal, computed, inject, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { AdvancementConfig } from '../advancement-config/advancement-config';
import { AdvancementPick, AdvancementTray } from '../advancement-tray/advancement-tray';
import { PreferencesService } from '../../../../core/services/preferences.service';
import { FlowStep, provideFlowStep } from '../../../../shared/models/flow-step.model';
import { FormatTextPipe } from '../../../../shared/pipes/format-text.pipe';
import { AvailableAdvancement, AdvancementChoice, AdvancementType, TraitEnum, LevelUpOptionsResponse } from '../../models/level-up-api.model';
import { CharacterSheetView } from '../../../character-sheet/models/character-sheet-view.model';
import { ADVANCEMENT_SLOTS, canAddAdvancement, countOfType, needsConfiguration, slotsUsed } from '../../utils/advancement-selection.utils';
import { advancementLabel, missingAdvancement, statChange } from '../../utils/advancement-copy.utils';

@Component({
  selector: 'app-advancements-step',
  imports: [AdvancementConfig, AdvancementTray, FormatTextPipe],
  templateUrl: './advancements-step.html',
  styleUrl: './advancements-step.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [provideFlowStep(() => AdvancementsStep)],
})
export class AdvancementsStep implements OnInit, FlowStep {
  readonly sheetLayout = inject(PreferencesService).sheetLayout;

  readonly availableAdvancements = input.required<AvailableAdvancement[]>();
  readonly characterSheet = input.required<CharacterSheetView>();
  readonly levelUpOptions = input.required<LevelUpOptionsResponse>();
  readonly initialAdvancements = input<AdvancementChoice[]>([]);
  readonly newExperienceDescription = input<string>('');

  readonly advancementsChanged = output<AdvancementChoice[]>();

  private nextKey = 0;
  readonly picks = signal<readonly AdvancementPick[]>([]);
  readonly selectedChoices = computed(() => this.picks().map(p => p.choice));

  readonly advancementSlots = ADVANCEMENT_SLOTS;
  readonly usedSlots = computed(() => slotsUsed(this.selectedChoices(), this.availableAdvancements()));

  readonly missing = computed(() => missingAdvancement(this.selectedChoices(), this.availableAdvancements()));

  ngOnInit(): void {
    this.picks.set(this.initialAdvancements().map(choice => this.newPick(choice)));
  }

  readonly selectedTypes = computed(() => this.selectedChoices().map(c => c.type));

  isSelected(type: AdvancementType): boolean {
    return this.selectedTypes().includes(type);
  }

  isDisabled(adv: AvailableAdvancement): boolean {
    return !this.isSelected(adv.type) && !this.canAdd(adv);
  }

  canAdd(adv: AvailableAdvancement): boolean {
    return canAddAdvancement(adv, this.selectedChoices(), this.availableAdvancements());
  }

  selectionCount(type: AdvancementType): number {
    return countOfType(this.selectedChoices(), type);
  }

  getSelectionInstances(type: AdvancementType): number[] {
    const count = this.selectionCount(type);
    return Array.from({ length: count }, (_, i) => i);
  }

  getChoiceForInstance(type: AdvancementType, instanceIndex: number): AdvancementChoice | undefined {
    const choices = this.selectedChoices().filter(c => c.type === type);
    return choices[instanceIndex];
  }

  readonly needsConfig = needsConfiguration;

  toggleAdvancement(adv: AvailableAdvancement): void {
    if (this.isSelected(adv.type)) {
      this.updatePicks(this.picks().filter(p => p.choice.type !== adv.type));
    } else {
      this.addChoice(adv);
    }
  }

  incrementAdvancement(adv: AvailableAdvancement, event: Event): void {
    event.stopPropagation();
    this.addChoice(adv);
  }

  decrementAdvancement(adv: AvailableAdvancement, event: Event): void {
    event.stopPropagation();
    const last = this.picks().filter(p => p.choice.type === adv.type).at(-1);
    if (last) this.removePick(last.key);
  }

  addChoice(adv: AvailableAdvancement): void {
    if (!this.canAdd(adv)) return;
    this.updatePicks([...this.picks(), this.newPick({ type: adv.type })]);
  }

  removePick(key: number): void {
    const index = this.picks().findIndex(p => p.key === key);
    if (index < 0) return;
    const resetsLater = this.picks()[index].choice.type === 'UPGRADE_SUBCLASS';
    this.updatePicks(this.withLaterUpgradesReset(index, resetsLater).filter(p => p.key !== key));
  }

  configurePick(key: number, choice: AdvancementChoice): void {
    const index = this.picks().findIndex(p => p.key === key);
    if (index < 0) return;
    const resetsLater = choice.type === 'UPGRADE_SUBCLASS' && this.picks()[index].choice.subclassCardId !== choice.subclassCardId;
    this.updatePicks(this.withLaterUpgradesReset(index, resetsLater).map(p => p.key === key ? { key, choice } : p));
  }

  onConfigChangedForInstance(type: AdvancementType, instanceIndex: number, choice: AdvancementChoice): void {
    const pick = this.picks().filter(p => p.choice.type === type)[instanceIndex];
    if (pick) this.configurePick(pick.key, choice);
  }

  getEarlierUpgrades(instanceIndex: number): AdvancementChoice[] {
    return this.selectedChoices().filter(c => c.type === 'UPGRADE_SUBCLASS').slice(0, instanceIndex);
  }

  getExcludedTraits(instanceIndex: number): TraitEnum[] {
    const choices = this.selectedChoices().filter(c => c.type === 'BOOST_TRAITS');
    return choices
      .filter((_, i) => i !== instanceIndex)
      .flatMap(c => c.traits ?? []);
  }

  /** The options shown on this page that can't be combined with `adv`. */
  exclusiveLabels(adv: AvailableAdvancement): string {
    return adv.mutuallyExclusiveWith
      .filter(type => this.availableAdvancements().some(a => a.type === type))
      .map(type => this.formatTypeLabel(type))
      .join(' and ');
  }

  getStatArrow(type: AdvancementType): string | null {
    const count = this.selectionCount(type);
    const change = count > 0 ? statChange(type, this.characterSheet(), this.levelUpOptions(), 0, count) : null;
    if (!change) return null;

    const arrow = `${change.before} → ${change.after}`;
    const evasion = this.characterSheet().evasion;
    return type === 'BOOST_EVASION' && evasion.hasModifier
      ? `Base ${evasion.base} → ${evasion.base + count}, Total ${arrow}`
      : arrow;
  }

  formatTypeLabel(type: AdvancementType): string {
    return advancementLabel(type);
  }

  /** A later upgrade follows on from this one, so it can't outlive a change or removal of the card here. */
  private withLaterUpgradesReset(index: number, reset: boolean): AdvancementPick[] {
    return this.picks().map((pick, i) =>
      reset && i > index && pick.choice.type === 'UPGRADE_SUBCLASS'
        ? { key: pick.key, choice: { type: 'UPGRADE_SUBCLASS' } }
        : pick
    );
  }

  private newPick(choice: AdvancementChoice): AdvancementPick {
    return { key: this.nextKey++, choice };
  }

  private updatePicks(picks: readonly AdvancementPick[]): void {
    this.picks.set(picks);
    this.advancementsChanged.emit(this.selectedChoices());
  }
}
