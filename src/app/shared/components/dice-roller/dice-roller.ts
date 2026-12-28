import {
  Component,
  ChangeDetectionStrategy,
  ElementRef,
  PLATFORM_ID,
  afterRenderEffect,
  inject,
  signal,
  computed,
  effect,
  untracked,
  input,
  viewChild,
  OnDestroy,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { DiceRollerService } from '../../../core/services/dice-roller.service';
import { PreferencesService } from '../../../core/services/preferences.service';
import { EscapeStack } from '../../services/escape-stack.service';
import {
  DICE_TYPES,
  DiceType,
  RollRequest,
  RollResult,
} from '../../models/dice-roller.model';
import { rollRange } from '../../utils/dice-roll.utils';
import { DieShape } from './components/die-shape/die-shape';
import { RollDetails } from './components/roll-details/roll-details';
import { RollHistory } from './components/roll-history/roll-history';

@Component({
  selector: 'app-dice-roller',
  imports: [DieShape, RollDetails, RollHistory],
  templateUrl: './dice-roller.html',
  styleUrl: './dice-roller.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DiceRoller implements OnDestroy {
  readonly service = inject(DiceRollerService);
  private readonly preferences = inject(PreferencesService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  /** The host's own button that opens the tray, instead of the floating one. Closing the tray returns there. */
  readonly opener = input<HTMLElement>();

  private readonly fabRef = viewChild<ElementRef<HTMLButtonElement>>('fab');
  private readonly resultRef = viewChild<ElementRef<HTMLElement>>('result');

  readonly diceTypes: readonly DiceType[] = DICE_TYPES;

  private readonly _isRolling = signal(false);
  private readonly _displayTotal = signal<number>(0);
  readonly isRolling = computed(() => this._isRolling());
  readonly displayTotal = computed(() => this._displayTotal());
  private rollingInterval: ReturnType<typeof setInterval> | null = null;
  private rollingTimeout: ReturnType<typeof setTimeout> | null = null;

  private readonly counts = signal<Record<DiceType, number>>({
    d4: 0,
    d6: 0,
    d8: 0,
    d10: 0,
    d12: 0,
    d20: 0,
    d100: 0,
  });

  private readonly includeDuality = signal(false);

  // Everything a pre-filled request carries besides its dice (modifiers, advantage, label, how to
  // read the result) waits here until onRoll() folds it back into the RollRequest it sends to the
  // service. Any manual edit to dice/duality (adjustCount, toggleDuality, resetCounts) clears it,
  // since at that point the roll is the user's own rather than the pre-filled one.
  private readonly prefill = signal<Partial<RollRequest>>({});

  readonly recent = computed<RollResult | null>(() => this.service.history()[0] ?? null);
  readonly isDualityChecked = computed(() => this.includeDuality());
  readonly canRoll = computed(() =>
    this.includeDuality() || this.diceTypes.some(t => this.counts()[t] !== 0)
  );

  constructor() {
    const escapeStack = inject(EscapeStack);
    effect(onCleanup => {
      if (this.service.isOpen()) onCleanup(escapeStack.addWindow(() => this.onEscape()));
    });

    // In a short window a new result would otherwise land below the edge of the tray. Once more when the
    // dice have landed, because the outcome of a reaction only takes its line then.
    afterRenderEffect(() => {
      this.isRolling();
      if (this.recent()) this.resultRef()?.nativeElement.scrollIntoView?.({ block: 'nearest' });
    });

    // pendingRequest is read/write coupled: applyPendingRequest doesn't touch it, but
    // consumePendingRequest() (called first) sets it to null, which re-runs this effect
    // and hits the early return. Terminates in exactly two passes, never a loop.
    effect(() => {
      const pending = this.service.pendingRequest();
      if (!pending) return;
      // untracked: applyPendingRequest/onRoll read several component signals (counts,
      // canRoll, ...) that must not become dependencies of this effect — it should only
      // ever re-run because pendingRequest changed.
      untracked(() => {
        this.service.consumePendingRequest();
        this.applyPendingRequest(pending);
        if (pending.autoRoll) this.onRoll();
      });
    });
  }

  private applyPendingRequest(pending: RollRequest): void {
    const newCounts: Record<DiceType, number> = {
      d4: 0, d6: 0, d8: 0, d10: 0, d12: 0, d20: 0, d100: 0,
    };
    for (const sel of pending.dice) {
      newCounts[sel.type] += sel.count;
    }
    this.counts.set(newCounts);
    this.includeDuality.set(pending.includeDuality);
    this.prefill.set(pending);
  }

  getCount(type: DiceType): number {
    return this.counts()[type];
  }

  adjustCount(type: DiceType, delta: number): void {
    this.counts.update(c => ({ ...c, [type]: c[type] + delta }));
    this.prefill.set({});
  }

  toggleDuality(checked: boolean): void {
    this.includeDuality.set(checked);
    this.prefill.set({});
  }

  resetCounts(): void {
    this.counts.set({ d4: 0, d6: 0, d8: 0, d10: 0, d12: 0, d20: 0, d100: 0 });
    this.includeDuality.set(false);
    this.prefill.set({});
  }

  onRoll(): void {
    if (!this.canRoll()) return;

    const dice = this.diceTypes
      .map(type => ({ type, count: this.counts()[type] }))
      .filter(sel => sel.count !== 0);

    const request: RollRequest = {
      modifiers: [],
      ...this.prefill(),
      dice,
      includeDuality: this.includeDuality(),
    };
    this.service.roll(request);

    if (this.rollingInterval) clearInterval(this.rollingInterval);
    if (this.rollingTimeout) clearTimeout(this.rollingTimeout);

    if (this.preferences.effectiveMotion() === 'reduced') {
      // No spinning readout: land directly on the settled total service.roll() already
      // computed. The result panel and history already render the real value whenever
      // isRolling() is false, so simply never entering the rolling state is sufficient.
      this.rollingInterval = null;
      this.rollingTimeout = null;
      this._isRolling.set(false);
      return;
    }

    const [minRoll, maxRoll] = rollRange(request);
    const randomInRange = () => Math.floor(Math.random() * (maxRoll - minRoll + 1)) + minRoll;

    this._isRolling.set(true);
    this._displayTotal.set(randomInRange());

    this.rollingInterval = setInterval(() => {
      this._displayTotal.set(randomInRange());
    }, 50);

    this.rollingTimeout = setTimeout(() => {
      clearInterval(this.rollingInterval!);
      this.rollingInterval = null;
      this.rollingTimeout = null;
      this._isRolling.set(false);
    }, 250);
  }

  ngOnDestroy(): void {
    if (this.rollingInterval) clearInterval(this.rollingInterval);
    if (this.rollingTimeout) clearTimeout(this.rollingTimeout);
    // Guard against a triggered-but-never-mounted-again roll leaking into the next
    // instance: if this component is destroyed before the constructor effect consumed
    // its pre-fill, drop it rather than auto-rolling unexpectedly on next mount.
    this.service.consumePendingRequest();
  }

  onCloseClick(): void {
    this.service.close();
    this.returnToOpener();
  }

  private onEscape(): void {
    this.service.close();
    this.returnToOpener();
  }

  private returnToOpener(): void {
    if (!this.isBrowser) return;
    (this.opener() ?? this.fabRef()?.nativeElement)?.focus();
  }

  outcomeLabel(result: RollResult): string {
    if (!result.duality?.outcome) return '';
    if (result.duality.outcome === 'crit') return 'Critical Success!';
    if (result.duality.outcome === 'hope') return 'with Hope';
    return 'with Fear';
  }
}
