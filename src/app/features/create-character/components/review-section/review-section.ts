import { Component, ChangeDetectionStrategy, ElementRef, input, output, computed, effect, viewChild } from '@angular/core';
import { KeyValuePipe } from '@angular/common';
import { RouterLink } from '@angular/router';

import { CardData } from '../../../../shared/components/daggerheart-card/daggerheart-card.model';
import { TraitAssignments, TRAITS } from '../../models/trait.model';
import { Experience, isExperienceComplete } from '../../../../shared/models/experience.model';
import { ReviewPanel } from '../../../../shared/components/review-panel/review-panel';
import { CompanionRecap } from '../../../character-sheet/components/companion-panel/components/companion-recap/companion-recap';
import { DisplayStat } from '../../../character-sheet/models/character-sheet-view.model';
import { STANDARD_STARTING_ITEMS, StartingItem } from '../../utils/starting-items.utils';
import { previewCharacterSheet } from '../../utils/starting-stats.utils';
import { TabId } from '../../models/create-character.model';
import { MixedAncestrySelection } from '../ancestry-selector/ancestry-selector';
import { SubmitError } from '../../models/submit-error.model';
import { CompanionDraft } from '../../models/companion-draft.model';
import { isCompanionDraftReady } from '../../utils/companion-draft.utils';
import { submitLabel } from '../../utils/submit-label.utils';

interface CoreStat {
  label: string;
  value: string;
  /** The value before modifiers, or null when nothing changes it. */
  base: number | null;
}

function coreStat(label: string, stat: DisplayStat, format = (total: number) => `${total}`): CoreStat {
  return { label, value: format(stat.modified), base: stat.hasModifier ? stat.base : null };
}

@Component({
  selector: 'app-review-section',
  imports: [KeyValuePipe, RouterLink, ReviewPanel, CompanionRecap],
  templateUrl: './review-section.html',
  styleUrls: ['../../../../shared/styles/review-recap.css', './review-section.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReviewSection {
  readonly classCard = input.required<CardData>();
  readonly subclassCard = input.required<CardData>();
  readonly ancestryCard = input.required<CardData>();
  readonly communityCard = input.required<CardData>();
  readonly traits = input.required<TraitAssignments>();
  readonly primaryWeapon = input<CardData | null>(null);
  readonly secondaryWeapon = input<CardData | null>(null);
  readonly armor = input<CardData | null>(null);
  readonly startingItems = input<readonly StartingItem[]>([]);
  readonly experiences = input.required<Experience[]>();
  readonly domainCards = input.required<CardData[]>();
  readonly companionDraft = input<CompanionDraft | null>(null);
  /** Whether this character can have a companion at all. Driven by the parent's existing
   * feature check rather than re-derived, so the review can't disagree with the step. */
  readonly showCompanion = input(false);

  /** `'beta'` draws sheet panels with a link back to each step. */
  readonly cardFormat = input<'classic' | 'beta'>('classic');
  /** Which ancestry each feature of a mix came from. */
  readonly ancestryMix = input<MixedAncestrySelection | null>(null);
  readonly martialStances = input<CardData[]>([]);
  /** The Favor a new character starts with, for a class that has any. */
  readonly favor = input<number | null>(null);
  /** Off while the steps are locked, when an Edit link would go nowhere. */
  readonly editable = input(false);
  readonly edit = output<TabId>();

  /** Off in beta, where the page footer submits. */
  readonly showSubmit = input(true);
  readonly submitClicked = output<void>();
  readonly submitting = input<boolean>(false);
  /** Set once the character exists, when only the remaining details can still be saved. */
  readonly createdSheetId = input<number | null>(null);
  readonly submitError = input<SubmitError | null>(null);

  readonly traitList = TRAITS;
  readonly submitLabel = submitLabel;
  readonly isBeta = computed(() => this.cardFormat() === 'beta');

  /** The traits as the sheet will show them: equipment can change what was assigned. */
  readonly traitRows = computed(() =>
    this.sheet().traits.map(({ name, modifier }) => ({
      name,
      value: this.formatModifier(modifier.modified),
      base: modifier.hasModifier ? this.formatModifier(modifier.base) : null,
    })),
  );

  readonly mixedFeatures = computed(() => {
    const mix = this.ancestryMix();
    return mix
      ? [{ ancestry: mix.ancestry1.name, feature: mix.feature1.name }, { ancestry: mix.ancestry2.name, feature: mix.feature2.name }]
      : [];
  });

  readonly heritage = computed<{ step: TabId; label: string; name: string; details: string[] }[]>(() => [
    { step: 'class', label: 'Class', name: this.classCard().name, details: [] },
    { step: 'subclass', label: 'Subclass', name: this.subclassCard().name, details: [this.subclassCard().subtitleSecondary ?? []].flat() },
    {
      step: 'ancestry',
      label: 'Ancestry',
      name: this.ancestryCard().name,
      details: this.mixedFeatures().map(({ ancestry, feature }) => `${feature}, from ${ancestry}`),
    },
    { step: 'community', label: 'Community', name: this.communityCard().name, details: [] },
  ]);

  isChosenItem(item: StartingItem): boolean {
    return !STANDARD_STARTING_ITEMS.some(standard => standard.name === item.name);
  }

  private readonly errorMessage = viewChild<ElementRef<HTMLElement>>('errorMessage');

  constructor() {
    // The footer's button can be a whole screen away from this message, so bring the player to it.
    effect(() => {
      if (!this.showSubmit()) this.errorMessage()?.nativeElement.focus();
    });
  }

  private readonly sheet = computed(() =>
    previewCharacterSheet({
      name: '',
      classCard: this.classCard(),
      subclassCard: this.subclassCard(),
      ancestryCard: this.ancestryCard(),
      communityCard: this.communityCard(),
      traits: this.traits(),
      primaryWeapon: this.primaryWeapon(),
      secondaryWeapon: this.secondaryWeapon(),
      armor: this.armor(),
      experiences: this.experiences(),
      domainCards: this.domainCards(),
    }),
  );

  readonly gold = computed(() => this.sheet().gold);

  readonly coreStats = computed<CoreStat[]>(() => {
    const sheet = this.sheet();
    return [
      coreStat('Evasion', sheet.evasion),
      coreStat('Hit Points', sheet.hitPointMax),
      coreStat('Hope', sheet.hopeMax, max => `${sheet.hopeMarked} / ${max}`),
      coreStat('Stress', sheet.stressMax, max => `${sheet.stressMarked} / ${max}`),
      coreStat('Armor Score', sheet.armorScore),
      coreStat('Major Threshold', sheet.majorDamageThreshold, total => `${total}+`),
      coreStat('Severe Threshold', sheet.severeDamageThreshold, total => `${total}+`),
    ];
  });

  readonly completedExperiences = computed(() =>
    this.experiences().filter((exp) => exp.name.trim() !== '' && exp.modifier !== null),
  );

  /** Null unless the drafted companion actually has its required fields filled in -- matches
   * exactly what `CreateCharacter.createCompanionFromDraft` will submit, via the shared
   * `isCompanionDraftReady` check, so the review page never promises a companion that submission
   * would silently skip. */
  readonly readyCompanion = computed(() => {
    const draft = this.companionDraft();
    return isCompanionDraftReady(draft) ? draft : null;
  });

  readonly companionExperiences = computed(() =>
    (this.readyCompanion()?.experiences ?? []).filter((exp) => isExperienceComplete(exp)),
  );

  formatModifier(value: number | null): string {
    if (value === null) return 'Not set';
    return value >= 0 ? `+${value}` : `${value}`;
  }

  formatEnumLabel(value: string): string {
    return value.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
  }

  formatCompanionDice(dice: string): string {
    return dice.toLowerCase();
  }
}
