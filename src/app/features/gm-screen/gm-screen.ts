import { Component, ChangeDetectionStrategy, inject, viewChild } from '@angular/core';
import { DiceRollerService } from '../../core/services/dice-roller.service';
import { DiceRoller } from '../../shared/components/dice-roller/dice-roller';
import { isLookUpKey } from './components/rules-reference/is-look-up-key';
import { RulesReference } from './components/rules-reference/rules-reference';

/** The public rules reference. "/" goes to its search box, as on the campaign's GM screen. */
@Component({
  selector: 'app-gm-screen',
  templateUrl: './gm-screen.html',
  styleUrl: './gm-screen.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RulesReference, DiceRoller],
  host: { '(document:keydown)': 'onKeydown($event)' },
})
export class GmScreen {
  protected readonly dice = inject(DiceRollerService);
  private readonly rules = viewChild.required(RulesReference);

  protected onKeydown(event: KeyboardEvent): void {
    if (!isLookUpKey(event)) return;
    event.preventDefault();
    this.rules().focusSearch();
  }
}
