import { Component, input, output, signal, OnInit, ChangeDetectionStrategy, effect } from '@angular/core';
import { FormatTextPipe } from '../../../../shared/pipes/format-text.pipe';
import { AvailableAdvancement, AdvancementChoice, AdvancementType, TraitEnum, LevelUpOptionsResponse } from '../../models/level-up-api.model';
import { CharacterSheetView, TraitDisplay, ExperienceDisplay } from '../../../character-sheet/models/character-sheet-view.model';
import { MulticlassConfig } from '../multiclass-config/multiclass-config';
import { SubclassUpgradeConfig } from '../subclass-upgrade-config/subclass-upgrade-config';

@Component({
  selector: 'app-advancement-config',
  imports: [FormatTextPipe, MulticlassConfig, SubclassUpgradeConfig],
  templateUrl: './advancement-config.html',
  styleUrl: './advancement-config.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdvancementConfig implements OnInit {
  readonly advancement = input.required<AvailableAdvancement>();
  readonly characterSheet = input.required<CharacterSheetView>();
  readonly levelUpOptions = input.required<LevelUpOptionsResponse>();
  readonly initialChoice = input<AdvancementChoice>();

  readonly newExperienceDescription = input<string>('');
  readonly excludedTraits = input<TraitEnum[]>([]);

  /** Subclass upgrades picked before this one in the same level-up. */
  readonly earlierUpgrades = input<AdvancementChoice[]>([]);

  readonly configChanged = output<AdvancementChoice>();

  readonly boostNewExperience = signal(false);
  readonly selectedTraits = signal<TraitEnum[]>([]);
  readonly selectedExperienceIds = signal<number[]>([]);

  constructor() {
    effect(() => {
      const excluded = this.excludedTraits();
      if (excluded.length === 0) return;

      const current = this.selectedTraits();
      const filtered = current.filter(t => !excluded.includes(t));
      if (filtered.length !== current.length) {
        this.selectedTraits.set(filtered);
        this.configChanged.emit({ type: 'BOOST_TRAITS', traits: filtered });
      }
    });
  }

  get type(): AdvancementType {
    return this.advancement().type;
  }

  get marksWillBeCleared(): boolean {
    const options = this.levelUpOptions();
    return options.tierTransition && (options.nextTier === 3 || options.nextTier === 4);
  }

  get selectableTraits(): TraitDisplay[] {
    if (this.marksWillBeCleared) {
      return this.characterSheet().traits;
    }
    return this.characterSheet().traits.filter(t => !t.marked);
  }

  get experiences(): ExperienceDisplay[] {
    return this.characterSheet().experiences;
  }

  readonly newExperienceBaseModifier = 2;

  ngOnInit(): void {
    const initial = this.initialChoice();
    if (initial) {
      if (initial.traits) this.selectedTraits.set([...initial.traits]);
      if (initial.experienceIds) this.selectedExperienceIds.set([...initial.experienceIds]);
      if (initial.boostNewExperience) this.boostNewExperience.set(true);
    }
  }

  toggleTrait(traitName: string): void {
    const traitEnum = traitName.toUpperCase() as TraitEnum;
    const current = this.selectedTraits();
    const idx = current.indexOf(traitEnum);

    let updated: TraitEnum[];
    if (idx >= 0) {
      updated = current.filter(t => t !== traitEnum);
    } else if (current.length < 2) {
      updated = [...current, traitEnum];
    } else {
      return;
    }

    this.selectedTraits.set(updated);
    this.configChanged.emit({ type: 'BOOST_TRAITS', traits: updated });
  }

  isTraitSelected(traitName: string): boolean {
    return this.selectedTraits().includes(traitName.toUpperCase() as TraitEnum);
  }

  isTraitExcluded(traitName: string): boolean {
    return this.excludedTraits().includes(traitName.toUpperCase() as TraitEnum);
  }

  private get totalExperienceSelections(): number {
    return this.selectedExperienceIds().length + (this.boostNewExperience() ? 1 : 0);
  }

  toggleExperience(id: number): void {
    const current = this.selectedExperienceIds();
    if (current.includes(id)) {
      this.selectedExperienceIds.set(current.filter(e => e !== id));
    } else if (this.totalExperienceSelections < 2) {
      this.selectedExperienceIds.set([...current, id]);
    } else {
      return;
    }
    this.emitExperiences();
  }

  toggleNewExperience(): void {
    this.boostNewExperience.update(selected => !selected);
    this.emitExperiences();
  }

  isExperienceSelected(id: number): boolean {
    return this.selectedExperienceIds().includes(id);
  }

  isExperienceAtMax(): boolean {
    return this.totalExperienceSelections >= 2;
  }

  private emitExperiences(): void {
    this.configChanged.emit({
      type: 'BOOST_EXPERIENCES',
      experienceIds: this.selectedExperienceIds(),
      boostNewExperience: this.boostNewExperience() || undefined,
    });
  }
}
