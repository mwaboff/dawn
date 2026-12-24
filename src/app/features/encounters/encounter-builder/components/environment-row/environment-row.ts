import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { CardData } from '../../../../../shared/components/daggerheart-card/daggerheart-card.model';
import { RunEnvironmentDetail } from '../../../../../shared/components/encounter-run/components/run-environment-panel/components/run-environment-detail/run-environment-detail';

/** One environment: a button to use it as the scene, and its stat block when open. */
@Component({
  selector: 'app-environment-row',
  templateUrl: './environment-row.html',
  styleUrl: './environment-row.css',
  imports: [RunEnvironmentDetail],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EnvironmentRow {
  readonly card = input.required<CardData>();
  readonly open = input(false);
  readonly chosen = input(false);

  readonly toggled = output<void>();
  readonly picked = output<void>();

  readonly id = computed(() => `environment-${this.card().id}`);
  readonly facts = computed(() => {
    const { subtitle, metadata } = this.card();
    const difficulty = metadata?.['difficulty'] ?? metadata?.['difficultySpecial'];
    return [subtitle, `tier ${metadata?.['tier']}`, difficulty && `Difficulty ${difficulty}`].filter(Boolean).join(', ');
  });
  readonly impulses = computed(() => this.card().metadata?.['impulses'] as string | undefined);
  readonly potentialAdversaries = computed(() => this.card().metadata?.['potentialAdversaries'] as string | undefined);
}
