import { Component, ElementRef, computed, effect, input, output, signal, inject, DestroyRef, OnInit, ChangeDetectionStrategy, viewChild } from '@angular/core';
import { AdvancementChoice, AdvancementType, TradeReviewPair, LevelUpOptionsResponse } from '../../models/level-up-api.model';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DomainService } from '../../../../shared/services/domain.service';
import { SubclassService } from '../../../../shared/services/subclass.service';
import { LookupOption } from '../../../../shared/models/lookup-option.model';
import { CardData } from '../../../../shared/components/daggerheart-card/daggerheart-card.model';
import { ReviewPanel } from '../../../../shared/components/review-panel/review-panel';
import { CompanionRecap, NewCompanion } from '../../../character-sheet/components/companion-panel/components/companion-recap/companion-recap';
import { CardSummary } from '../../../character-sheet/models/character-sheet-view.model';
import { LevelUpTabId } from '../../models/level-up.model';
import { LevelUpPreview } from '../../utils/level-up-preview.utils';
import { ReviewChange, boostedNames, reviewChanges } from '../../utils/review-changes.utils';
import { submitLabel } from '../../utils/submit-label.utils';

/**
 * One companion's recap, one per eligible companion plus (if shown this level-up) the
 * Companion tab's own create/restore choice. Pre-formatted by `level-up.ts` rather than by
 * `formatAdvancementType`/`formatAdvancementDetail` below -- those are keyed strictly off
 * `AdvancementChoice`/`AdvancementType` and aren't reusable for companion data, which isn't an
 * advancement. Only the surrounding `.review-section`/`.review-item` markup convention is shared.
 */
export interface CompanionReviewEntry {
  companionId: number;
  name: string;
  /** Set only for the Companion tab's own selection, e.g. "Creating new" / "Restoring". */
  statusLabel?: string;
  trainingLabels: string[];
  /** Set for a companion this level-up creates. */
  created?: NewCompanion;
  experienceDescription?: string;
}

@Component({
  selector: 'app-level-up-review',
  imports: [ReviewPanel, CompanionRecap],
  templateUrl: './level-up-review.html',
  styleUrls: ['../../../../shared/styles/review-recap.css', './level-up-review.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LevelUpReview implements OnInit {
  private readonly domainService = inject(DomainService);
  private readonly subclassService = inject(SubclassService);
  private readonly destroyRef = inject(DestroyRef);

  readonly levelUpOptions = input.required<LevelUpOptionsResponse>();
  readonly advancements = input.required<AdvancementChoice[]>();
  readonly newExperienceDescription = input<string>('');
  readonly selectedDomainCards = input.required<CardData[]>();
  readonly equippedNewCardIds = input<number[]>([]);
  readonly tradeDisplayPairs = input<TradeReviewPair[]>([]);
  readonly companionReviews = input<CompanionReviewEntry[]>([]);
  /** `'beta'` draws sheet panels, led by the numbers that change, with a link back to each step. */
  readonly cardFormat = input<'classic' | 'beta'>('classic');
  /** The character before and after. Beta shows no numbers without it. */
  readonly preview = input<LevelUpPreview | null>(null);
  readonly equippedDomainCards = input<CardSummary[]>([]);
  readonly unequipDomainCardId = input<number | undefined>(undefined);
  readonly martialStanceCards = input<CardData[]>([]);
  readonly selectedStanceIds = input<number[]>([]);
  /** Off while the steps are locked, when an Edit link would go nowhere. */
  readonly editable = input(false);
  readonly edit = output<LevelUpTabId>();

  readonly submitting = input(false);
  readonly submitError = input<string | null>(null);

  /** Off in beta, where the page footer submits. */
  readonly showSubmit = input(true);
  readonly submitClicked = output<void>();

  readonly submitLabel = submitLabel;

  readonly isBeta = computed(() => this.cardFormat() === 'beta');

  readonly isTierTransition = computed(() => {
    const options = this.levelUpOptions();
    return options.tierTransition || options.currentTier !== options.nextTier;
  });

  /**
   * Null when the numbers cannot be trusted: without the chosen subclass card, the preview would
   * leave out whatever that card adds.
   */
  readonly changes = computed<ReviewChange[] | null>(() => {
    const preview = this.preview();
    const cardsKnown = this.advancements().every(({ subclassCardId }) =>
      subclassCardId == null || this.subclassService.getCachedCardResponseById(subclassCardId) !== undefined
    );
    return preview && cardsKnown ? reviewChanges(preview) : null;
  });

  readonly thresholdsUnknown = computed(() => !this.changes() || this.preview()?.after.armorRestricted === true);

  readonly cardMovedToVault = computed(() =>
    this.equippedDomainCards().find(card => card.id === this.unequipDomainCardId())
  );

  readonly newStances = computed(() =>
    this.martialStanceCards().filter(card => this.selectedStanceIds().includes(card.id))
  );

  readonly companionExperiences = computed(() =>
    this.companionReviews().filter(companion => companion.experienceDescription)
  );

  private readonly domains = signal<LookupOption[]>([]);

  private readonly errorMessage = viewChild<ElementRef<HTMLElement>>('errorMessage');

  constructor() {
    // The footer's button can be a whole screen away from this message, so bring the player to it.
    effect(() => {
      if (!this.showSubmit()) this.errorMessage()?.nativeElement.focus();
    });
  }

  ngOnInit(): void {
    if (!this.advancements().some(a => a.multiclassDomainId != null)) return;
    this.domainService.getDomainOptions()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: domains => this.domains.set(domains),
        // The summary still names the class and card, so a failed lookup only drops the domain.
        error: () => this.domains.set([]),
      });
  }

  formatAdvancementType(type: AdvancementType): string {
    const labels: Record<AdvancementType, string> = {
      BOOST_TRAITS: 'Boost Traits',
      GAIN_HP: '+1 Hit Points',
      GAIN_STRESS: '+1 Stress',
      BOOST_EXPERIENCES: 'Boost Experiences',
      GAIN_DOMAIN_CARD: 'Gain Extra Domain Card',
      BOOST_EVASION: '+1 Evasion',
      UPGRADE_SUBCLASS: 'Upgrade Subclass',
      BOOST_PROFICIENCY: '+1 Proficiency',
      MULTICLASS: 'Multiclass',
      FEATURE_DOMAIN_CARD: 'Bonus Domain Card',
      UPGRADE_COMBO_DIE: 'Upgrade Combo Die',
    };
    return labels[type] ?? type;
  }

  formatAdvancementDetail(choice: AdvancementChoice): string {
    switch (choice.type) {
      case 'BOOST_TRAITS':
        return choice.traits?.join(', ') ?? '';
      case 'BOOST_EXPERIENCES': {
        const count = (choice.experienceIds?.length ?? 0) + (choice.boostNewExperience ? 1 : 0);
        return `${count} experience${count !== 1 ? 's' : ''} boosted`;
      }
      case 'GAIN_DOMAIN_CARD':
        return '';
      case 'UPGRADE_SUBCLASS':
        return this.subclassCardLabel(choice);
      case 'MULTICLASS': {
        const domain = this.domains().find(d => d.id === choice.multiclassDomainId)?.label;
        return [this.subclassCardLabel(choice), domain && `${domain} domain`].filter(Boolean).join(', ');
      }
      default:
        return 'Automatic';
    }
  }

  /** What an advancement was used for, in full. Empty when its name already says everything. */
  advancementChoice(choice: AdvancementChoice): string {
    const experiences = this.preview()?.before.experiences;
    const isBoost = choice.type === 'BOOST_TRAITS' || (choice.type === 'BOOST_EXPERIENCES' && experiences);
    if (isBoost) return boostedNames(choice, experiences ?? [], this.newExperienceDescription()).join(', ');

    const detail = this.formatAdvancementDetail(choice);
    if (choice.type === 'MULTICLASS' && !this.domains().some(domain => domain.id === choice.multiclassDomainId)) {
      return [detail, 'and the domain you chose'].filter(Boolean).join(', ');
    }
    return detail === 'Automatic' ? '' : detail;
  }

  /** Every card on a path shares the path's name, so an upgrade is told apart by its level. */
  private subclassCardLabel(choice: AdvancementChoice): string {
    const card = this.subclassService.getCachedCardResponseById(choice.subclassCardId ?? 0);
    if (!card) return '';
    return choice.type === 'MULTICLASS'
      ? [card.associatedClassName, card.name].filter(Boolean).join(', ')
      : `${card.name} ${card.level.charAt(0)}${card.level.slice(1).toLowerCase()}`;
  }

  onSubmit(): void {
    if (!this.submitting()) {
      this.submitClicked.emit();
    }
  }
}
