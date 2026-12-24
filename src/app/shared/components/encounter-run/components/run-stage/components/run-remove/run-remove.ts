import { ChangeDetectionStrategy, Component, ElementRef, Injector, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';

import { EscapeStack } from '../../../../../../services/escape-stack.service';
import { ignoreHeldEnter, isSecondClick } from '../../../../../../utils/double-click.utils';
import { focusAfterRender } from '../../../../../../utils/focus.utils';
import { RosterEntry } from '../../../../roster';
import { ShownFight } from '../../../../shown-fight';

/** "Remove from fight", which asks once where it is, because nothing brings the adversary back. */
@Component({
  selector: 'app-run-remove',
  templateUrl: './run-remove.html',
  styleUrl: './run-remove.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunRemove {
  private readonly injector = inject(Injector);
  private readonly trigger = viewChild<ElementRef<HTMLElement>>('trigger');
  private readonly keep = viewChild<ElementRef<HTMLElement>>('keep');

  readonly fight = input.required<ShownFight>();
  readonly entry = input.required<RosterEntry>();

  readonly isAsking = signal(false);
  readonly isRemoving = computed(() => this.fight().isRemoving(this.entry()));
  /** Of a row of Minions, one leaves at a time. */
  readonly isOneOfMany = computed(() => this.entry().creatures.length > 1);
  readonly renamed = computed(() => this.fight().renamedByRemoving(this.entry()));

  protected readonly ignoreHeldEnter = ignoreHeldEnter;

  constructor() {
    const escapeStack = inject(EscapeStack);
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    effect(onCleanup => {
      if (this.isAsking()) onCleanup(escapeStack.add(() => this.onKeep(), () => host.getClientRects().length > 0));
    });
    // Once the server has answered, the question is over. A row of Minions stays, with one fewer.
    let wasRemoving = false;
    effect(() => {
      const isRemoving = this.isRemoving();
      if (wasRemoving && !isRemoving) untracked(() => this.onDone(host.contains(document.activeElement)));
      wasRemoving = isRemoving;
    });
  }

  onAsk(): void {
    this.isAsking.set(true);
    // The harmless one, for a GM who presses Enter twice.
    focusAfterRender(() => this.keep(), this.injector);
  }

  onKeep(): void {
    this.isAsking.set(false);
    focusAfterRender(() => this.trigger(), this.injector);
  }

  private onDone(hadFocus: boolean): void {
    this.isAsking.set(false);
    if (hadFocus) focusAfterRender(() => this.trigger(), this.injector);
  }

  onRemove(event: MouseEvent): void {
    if (isSecondClick(event) || this.isRemoving()) return;
    // The question stays until the server has answered.
    this.fight().removeOne(this.entry());
  }
}
