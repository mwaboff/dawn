import { ChangeDetectionStrategy, Component, ElementRef, Injector, computed, effect, inject, input, signal, viewChild } from '@angular/core';

import { EscapeStack } from '../../../../../../services/escape-stack.service';
import { focusAfterRender } from '../../../../../../utils/focus.utils';
import { CONDITIONS, RosterEntry } from '../../../../roster';
import { ShownFight } from '../../../../shown-fight';

/** What an adversary is under: the book's own conditions to switch on and off, and any the GM names. */
@Component({
  selector: 'app-run-conditions',
  templateUrl: './run-conditions.html',
  styleUrl: './run-conditions.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunConditions {
  private readonly injector = inject(Injector);
  private readonly add = viewChild<ElementRef<HTMLElement>>('add');
  private readonly name = viewChild<ElementRef<HTMLElement>>('name');

  readonly fight = input.required<ShownFight>();
  readonly entry = input.required<RosterEntry>();

  readonly standard = [...CONDITIONS].reverse();
  readonly named = computed(() => this.entry().conditions.filter(condition => !CONDITIONS.includes(condition)));
  readonly isNaming = signal(false);

  constructor() {
    const escapeStack = inject(EscapeStack);
    effect(onCleanup => {
      if (this.isNaming()) onCleanup(escapeStack.add(() => this.stopNaming()));
    });
  }

  has(condition: string): boolean {
    return this.entry().conditions.includes(condition);
  }

  /** Full Stress makes it Vulnerable, so there is nothing to switch off. */
  isFixed(condition: string): boolean {
    return condition === 'Vulnerable' && this.entry().hasFullStress;
  }

  toggle(condition: string): void {
    if (!this.fight().isReadonly() && !this.isFixed(condition)) this.fight().setCondition(this.entry(), condition, !this.has(condition));
  }

  /** For one of the GM's own, whose button goes with it. */
  remove(condition: string): void {
    if (this.fight().isReadonly()) return;
    this.fight().setCondition(this.entry(), condition, false);
    focusAfterRender(() => this.add(), this.injector);
  }

  startNaming(): void {
    this.isNaming.set(true);
    focusAfterRender(() => this.name(), this.injector);
  }

  onNamed(event: Event): void {
    event.preventDefault();
    const name = (this.name()?.nativeElement as HTMLInputElement).value.trim();
    // One of the book's own has its chip already.
    const standard = CONDITIONS.find(condition => condition.toLowerCase() === name.toLowerCase());
    if (name) this.fight().setCondition(this.entry(), standard ?? name, true);
    this.stopNaming();
  }

  private stopNaming(): void {
    this.isNaming.set(false);
    focusAfterRender(() => this.add(), this.injector);
  }
}
