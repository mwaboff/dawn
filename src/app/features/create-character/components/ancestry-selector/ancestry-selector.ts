import { Component, ChangeDetectionStrategy, OnInit, input, output, signal, computed } from '@angular/core';
import { CardSelectionGrid } from '../../../../shared/components/card-selection-grid/card-selection-grid';
import { EntitySelectionGrid } from '../../../../shared/components/entity-selection-grid/entity-selection-grid';
import { CardSurfaceDirective } from '../../../../shared/directives/card-surface.directive';
import { FormatTextPipe } from '../../../../shared/pipes/format-text.pipe';
import { CardData, CardFeature } from '../../../../shared/components/daggerheart-card/daggerheart-card.model';
import { AncestryFeatureResponse } from '../../../../shared/models/ancestry-api.model';
import { featureSlot, hasFeatureSlots, orderedFeatures } from '../../utils/ancestry-feature-slot.utils';

export interface MixedAncestrySelection {
  ancestry1: CardData;
  ancestry2: CardData;
  feature1: CardFeature;
  feature2: CardFeature;
  feature1Raw?: AncestryFeatureResponse;
  feature2Raw?: AncestryFeatureResponse;
  expansionId: number;
}

@Component({
  selector: 'app-ancestry-selector',
  imports: [CardSelectionGrid, EntitySelectionGrid, CardSurfaceDirective, FormatTextPipe],
  templateUrl: './ancestry-selector.html',
  styleUrl: './ancestry-selector.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AncestrySelector implements OnInit {
  readonly cards = input.required<CardData[]>();
  readonly loading = input<boolean>(false);
  readonly error = input<boolean>(false);
  readonly selectedCard = input<CardData>();
  /** The mix already forged, so returning to this step shows it instead of an empty choice. */
  readonly forgedMix = input<MixedAncestrySelection | null>(null);
  /** `'classic'` (default) keeps today's `CardSelectionGrid` rendering unchanged in both the
   * single-ancestry and mixed-heritage steps below; `'beta'` swaps each to `EntitySelectionGrid`. */
  readonly cardFormat = input<'classic' | 'beta'>('classic');

  readonly ancestrySelected = output<CardData>();
  readonly mixedAncestrySelected = output<MixedAncestrySelection>();
  readonly ancestryDeselected = output<void>();

  readonly mode = signal<'single' | 'mixed'>('single');
  readonly mixedStep = signal<'pick-ancestries' | 'pick-features'>('pick-ancestries');
  readonly selectedAncestries = signal<CardData[]>([]);
  private readonly selectedFeaturesMap = signal<Map<number, CardFeature>>(new Map());

  readonly canProceedToFeatures = computed(() => this.selectedAncestries().length === 2);
  readonly mixedSelectionComplete = computed(() => this.selectedFeaturesMap().size === 2);
  readonly mixedName = computed(() => {
    const a = this.selectedAncestries();
    return a.length === 2 ? `${a[0].name} / ${a[1].name}` : '';
  });

  /** The first/second restriction only means something when both ancestries have those positions. */
  readonly hasSlotRestriction = computed(() => this.selectedAncestries().every(hasFeatureSlots));

  readonly featuresOf = orderedFeatures;

  ngOnInit(): void {
    const mix = this.forgedMix();
    if (!mix) return;

    this.mode.set('mixed');
    this.mixedStep.set('pick-features');
    this.selectedAncestries.set([mix.ancestry1, mix.ancestry2]);
    this.selectedFeaturesMap.set(new Map([[mix.ancestry1.id, mix.feature1], [mix.ancestry2.id, mix.feature2]]));
  }

  setMode(newMode: 'single' | 'mixed'): void {
    if (newMode === this.mode()) return;

    this.mode.set(newMode);
    if (newMode === 'single') {
      this.discardForgedMix();
      this.resetMixedState();
    } else {
      this.ancestryDeselected.emit();
    }
  }

  onSingleAncestrySelected(card: CardData): void {
    if (this.selectedCard()?.id === card.id) {
      this.ancestryDeselected.emit();
    } else {
      this.ancestrySelected.emit(card);
    }
  }

  onAncestriesSelected(cards: CardData[]): void {
    this.selectedAncestries.set(cards);
    if (cards.length < 2) {
      this.selectedFeaturesMap.set(new Map());
      this.mixedStep.set('pick-ancestries');
    }
  }

  proceedToFeatures(): void {
    this.mixedStep.set('pick-features');
  }

  backToAncestries(): void {
    this.discardForgedMix();
    this.selectedFeaturesMap.set(new Map());
    this.mixedStep.set('pick-ancestries');
  }

  isFeatureSelected(ancestryId: number, feature: CardFeature): boolean {
    const selected = this.selectedFeaturesMap().get(ancestryId);
    return selected?.name === feature.name;
  }

  /** True when the other ancestry already supplies the feature in this position. */
  isFeatureBlocked(ancestry: CardData, feature: CardFeature): boolean {
    const slot = featureSlot(ancestry, feature);
    if (slot === null) return false;

    return this.selectedAncestries().some(other => {
      const picked = this.selectedFeaturesMap().get(other.id);
      return other.id !== ancestry.id && picked !== undefined && featureSlot(other, picked) === slot;
    });
  }

  toggleFeature(ancestryId: number, feature: CardFeature): void {
    const current = new Map(this.selectedFeaturesMap());
    if (current.get(ancestryId)?.name === feature.name) {
      current.delete(ancestryId);
    } else {
      current.set(ancestryId, feature);
    }
    this.selectedFeaturesMap.set(current);
    this.discardForgedMix();
  }

  confirmMixedSelection(): void {
    const ancestries = this.selectedAncestries();
    const features = this.selectedFeaturesMap();
    if (ancestries.length !== 2 || features.size !== 2) return;

    const feature1 = features.get(ancestries[0].id)!;
    const feature2 = features.get(ancestries[1].id)!;
    const feature1Raw = this.findRawFeature(ancestries[0], feature1);
    const feature2Raw = this.findRawFeature(ancestries[1], feature2);
    const expansionId = (ancestries[0].metadata?.['expansionId'] as number) ?? 1;

    this.mixedAncestrySelected.emit({
      ancestry1: ancestries[0],
      ancestry2: ancestries[1],
      feature1,
      feature2,
      feature1Raw,
      feature2Raw,
      expansionId,
    });
  }

  private findRawFeature(ancestry: CardData, picked: CardFeature): AncestryFeatureResponse | undefined {
    const raw = ancestry.metadata?.['features'] as AncestryFeatureResponse[] | undefined;
    if (!raw) return undefined;
    if (picked.id !== undefined) {
      const byId = raw.find(f => f.id === picked.id);
      if (byId) return byId;
    }
    return raw.find(f => f.name === picked.name);
  }

  /** A forged mix stops matching the screen once it is edited, so it has to be forged again. */
  private discardForgedMix(): void {
    if (this.forgedMix()) this.ancestryDeselected.emit();
  }

  private resetMixedState(): void {
    this.selectedAncestries.set([]);
    this.selectedFeaturesMap.set(new Map());
    this.mixedStep.set('pick-ancestries');
  }
}
