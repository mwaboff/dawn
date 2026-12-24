import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { CardData } from '../../../../../daggerheart-card/daggerheart-card.model';
import { EnvironmentDetails } from '../../../../../environment-details/environment-details';
import { ShownFight } from '../../../../shown-fight';
import { RunCosts } from '../run-costs/run-costs';

/** The stat block of the environment. There is nothing to mark in one. */
@Component({
  selector: 'app-run-environment-block',
  templateUrl: './run-environment-block.html',
  styleUrl: '../run-block.css',
  imports: [EnvironmentDetails, RunCosts],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunEnvironmentBlock {
  readonly fight = input.required<ShownFight>();
  readonly card = input.required<CardData>();

  readonly kind = computed(() => [this.card().subtitleSecondary, this.card().subtitle?.toLowerCase()].filter(Boolean).join(' '));
  /** A number, or in a few stat blocks a rule in words. */
  readonly difficulty = computed(() => {
    const { metadata } = this.card();
    return metadata?.['difficulty'] ?? metadata?.['difficultySpecial'];
  });
}
