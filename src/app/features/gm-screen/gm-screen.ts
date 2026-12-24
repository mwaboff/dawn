import { Component, ChangeDetectionStrategy, Injector, afterNextRender, inject, signal, viewChild } from '@angular/core';
import { DiceRollerService } from '../../core/services/dice-roller.service';
import { DiceRoller } from '../../shared/components/dice-roller/dice-roller';
import { GmPanelBlocks } from './components/gm-panel-blocks/gm-panel-blocks';
import { isLookUpKey } from './components/rules-reference/is-look-up-key';
import { RulesReference } from './components/rules-reference/rules-reference';
import { STATIC_GM_PANELS } from './content/panel-registry';

/** The public rules reference. "/" goes to its search box, as on the campaign's GM screen. */
@Component({
  selector: 'app-gm-screen',
  templateUrl: './gm-screen.html',
  styleUrl: './gm-screen.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RulesReference, DiceRoller, GmPanelBlocks],
  host: { '(document:keydown)': 'onKeydown($event)', '(window:afterprint)': 'printingAll.set(false)' },
})
export class GmScreen {
  protected readonly dice = inject(DiceRollerService);
  private readonly rules = viewChild.required(RulesReference);
  private readonly injector = inject(Injector);
  protected readonly topics = STATIC_GM_PANELS;
  /** All topics are on the page only while they are printed. Otherwise a print gives the open one. */
  protected readonly printingAll = signal(false);

  protected printAll(): void {
    this.printingAll.set(true);
    afterNextRender(() => window.print(), { injector: this.injector });
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (!isLookUpKey(event)) return;
    event.preventDefault();
    this.rules().focusSearch();
  }
}
