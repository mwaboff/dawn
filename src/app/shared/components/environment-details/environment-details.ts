import { ChangeDetectionStrategy, Component, TemplateRef, computed, input } from '@angular/core';

import { CardData, CardFeature } from '../daggerheart-card/daggerheart-card.model';
import { StatBlockFeatures } from '../stat-block-features/stat-block-features';

/** What an environment's stat block says below its name and numbers. */
@Component({
  selector: 'app-environment-details',
  templateUrl: './environment-details.html',
  styleUrl: './environment-details.css',
  imports: [StatBlockFeatures],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EnvironmentDetails {
  readonly card = input.required<CardData>();
  /** See {@link StatBlockFeatures}. */
  readonly beside = input<TemplateRef<{ $implicit: CardFeature }>>();

  readonly impulses = computed(() => this.card().metadata?.['impulses'] as string | undefined);
  readonly potentialAdversaries = computed(() => this.card().metadata?.['potentialAdversaries'] as string | undefined);
}
