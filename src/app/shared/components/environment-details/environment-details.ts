import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { CardData } from '../daggerheart-card/daggerheart-card.model';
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

  readonly impulses = computed(() => this.card().metadata?.['impulses'] as string | undefined);
  readonly potentialAdversaries = computed(() => this.card().metadata?.['potentialAdversaries'] as string | undefined);
}
