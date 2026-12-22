import { Component, input, output, signal, computed, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { AdvancementConfig } from '../advancement-config/advancement-config';
import { FormatTextPipe } from '../../../../shared/pipes/format-text.pipe';
import { AvailableAdvancement, AdvancementChoice, AdvancementType, TraitEnum, LevelUpOptionsResponse } from '../../models/level-up-api.model';
import { CharacterSheetView } from '../../../character-sheet/models/character-sheet-view.model';
import { ADVANCEMENT_SLOTS, canAddAdvancement, countOfType, slotsUsed } from '../../utils/advancement-selection.utils';
import { formatComboDie, stepComboDie } from '../../../character-sheet/utils/combo-die.utils';

@Component({
  selector: 'app-advancements-step',
  imports: [AdvancementConfig, FormatTextPipe],
  templateUrl: './advancements-step.html',
  styleUrl: './advancements-step.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdvancementsStep implements OnInit {
  readonly availableAdvancements = input.required<AvailableAdvancement[]>();
  readonly characterSheet = input.required<CharacterSheetView>();
  readonly levelUpOptions = input.required<LevelUpOptionsResponse>();
  readonly initialAdvancements = input<AdvancementChoice[]>([]);
  readonly newExperienceDescription = input<string>('');

  readonly advancementsChanged = output<AdvancementChoice[]>();

  readonly selectedChoices = signal<AdvancementChoice[]>([]);

  readonly advancementSlots = ADVANCEMENT_SLOTS;
  readonly usedSlots = computed(() => slotsUsed(this.selectedChoices(), this.availableAdvancements()));

  ngOnInit(): void {
    const initial = this.initialAdvancements();
    if (initial.length > 0) {
      this.selectedChoices.set([...initial]);
    }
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

  needsConfig(type: AdvancementType): boolean {
    return ['BOOST_TRAITS', 'BOOST_EXPERIENCES', 'UPGRADE_SUBCLASS', 'MULTICLASS'].includes(type);
  }

  toggleAdvancement(adv: AvailableAdvancement): void {
    if (this.isSelected(adv.type)) {
      this.updateChoices(this.selectedChoices().filter(c => c.type !== adv.type));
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
    const current = this.selectedChoices();
    const lastIdx = current.map(c => c.type).lastIndexOf(adv.type);
    if (lastIdx < 0) return;

    this.updateChoices(current.filter((_, i) => i !== lastIdx));
  }

  onConfigChangedForInstance(type: AdvancementType, instanceIndex: number, choice: AdvancementChoice): void {
    const previous = this.getChoiceForInstance(type, instanceIndex);
    // A later upgrade follows on from this one, so it can't outlive a change of card here.
    const resetsLaterUpgrades = type === 'UPGRADE_SUBCLASS' && previous?.subclassCardId !== choice.subclassCardId;

    let matchIndex = -1;
    this.updateChoices(this.selectedChoices().map(c => {
      if (c.type !== type) return c;
      matchIndex++;
      if (matchIndex === instanceIndex) return choice;
      return resetsLaterUpgrades && matchIndex > instanceIndex ? { type } : c;
    }));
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
    if (count === 0) return null;
    const sheet = this.characterSheet();
    if (type === 'GAIN_HP') {
      const cur = sheet.hitPointMax.modified;
      return `${cur} → ${cur + count}`;
    }
    if (type === 'GAIN_STRESS') {
      const cur = sheet.stressMax.modified;
      return `${cur} → ${cur + count}`;
    }
    if (type === 'BOOST_EVASION') {
      const base = sheet.evasion.base;
      const modified = sheet.evasion.modified;
      if (sheet.evasion.hasModifier) {
        return `Base ${base} → ${base + count}, Total ${modified} → ${modified + count}`;
      }
      return `${base} → ${base + count}`;
    }
    if (type === 'BOOST_PROFICIENCY') {
      const cur = sheet.proficiency.modified;
      return `${cur} → ${cur + count}`;
    }
    if (type === 'UPGRADE_COMBO_DIE') {
      const cur = sheet.comboDie ?? 'D4';
      return `${formatComboDie(cur)} → ${formatComboDie(stepComboDie(cur, count))}`;
    }
    return null;
  }

  formatTypeLabel(type: AdvancementType): string {
    const labels: Record<AdvancementType, string> = {
      BOOST_TRAITS: 'Boost Traits',
      GAIN_HP: 'Boost HP Max',
      GAIN_STRESS: 'Boost Stress Max',
      BOOST_EXPERIENCES: 'Boost Experiences',
      GAIN_DOMAIN_CARD: 'Gain Extra Domain Card',
      BOOST_EVASION: 'Boost Evasion',
      UPGRADE_SUBCLASS: 'Upgrade Subclass',
      BOOST_PROFICIENCY: 'Boost Proficiency',
      MULTICLASS: 'Multiclass',
      FEATURE_DOMAIN_CARD: 'Bonus Domain Card',
      UPGRADE_COMBO_DIE: 'Upgrade Combo Die',
    };
    return labels[type] ?? type;
  }

  private addChoice(adv: AvailableAdvancement): void {
    if (!this.canAdd(adv)) return;
    this.updateChoices([...this.selectedChoices(), { type: adv.type }]);
  }

  private updateChoices(choices: AdvancementChoice[]): void {
    this.selectedChoices.set(choices);
    this.advancementsChanged.emit(choices);
  }
}
