import { Injectable, signal, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import {
  DiceRollerTheme,
  DICE_ROLLER_THEMES,
  DICE_SIDES,
  DieResult,
  DualityResult,
  RollRequest,
  RollResult,
} from '../../shared/models/dice-roller.model';
import { countedDie } from '../../shared/utils/dice-roll.utils';

@Injectable({ providedIn: 'root' })
export class DiceRollerService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly storageKey = 'oh-sheet:dice-roller-theme';

  readonly history = signal<RollResult[]>([]);
  readonly isOpen = signal(false);
  readonly theme = signal<DiceRollerTheme>(this.loadTheme());
  readonly pendingRequest = signal<RollRequest | null>(null);

  open(): void { this.isOpen.set(true); }
  close(): void { this.isOpen.set(false); }
  toggle(): void { this.isOpen.update(v => !v); }

  setTheme(theme: DiceRollerTheme): void {
    this.theme.set(theme);
    if (isPlatformBrowser(this.platformId)) {
      localStorage.setItem(this.storageKey, theme);
    }
  }

  roll(request: RollRequest): RollResult {
    const diceResults: DieResult[] = [];
    for (const sel of request.dice) {
      const isNeg = sel.count < 0;
      for (let i = 0; i < Math.abs(sel.count); i++) {
        const raw = this.rollOne(DICE_SIDES[sel.type]);
        diceResults.push({ type: sel.type, value: isNeg ? -raw : raw });
      }
    }
    let duality: DualityResult | null = null;
    if (request.includeDuality) {
      const hope = this.rollOne(12);
      const fear = this.rollOne(12);
      duality = {
        hope,
        fear,
        outcome: this.dualityOutcome(hope, fear, request.reaction),
      };
    }
    const advantage = request.advantage ?? null;
    if (advantage) {
      const raw = this.rollOne(6);
      diceResults.push({ type: 'd6', value: advantage === 'advantage' ? raw : -raw });
    }

    const modifiers = request.modifiers ?? [];
    const modifierTotal = modifiers.reduce((s, m) => s + m.value, 0);

    const diceTotal = request.takeHighest || request.takeLowest
      ? (countedDie(diceResults, request)?.value ?? 0)
      : diceResults.reduce((s, d) => s + d.value, 0);

    const total =
      diceTotal +
      (duality ? duality.hope + duality.fear : 0) +
      modifierTotal;

    const result: RollResult = {
      id: this.nextId(),
      timestamp: Date.now(),
      diceResults,
      duality,
      modifiers,
      modifierTotal,
      advantage,
      total,
      label: request.label,
      takeHighest: request.takeHighest,
      takeLowest: request.takeLowest,
      showDice: request.showDice,
      damageType: request.damageType,
      reaction: request.reaction,
    };
    this.history.update(h => [result, ...h]);
    return result;
  }

  clearHistory(): void { this.history.set([]); }

  externalTrigger(request: RollRequest): void {
    this.pendingRequest.set(request);
    this.open();
  }

  /** Rolls now and shows it in the tray, for a caller that needs the total right away. */
  rollInTray(request: RollRequest): RollResult {
    const result = this.roll(request);
    this.externalTrigger({ ...request, autoRoll: false });
    return result;
  }

  consumePendingRequest(): RollRequest | null {
    const r = this.pendingRequest();
    this.pendingRequest.set(null);
    return r;
  }

  private idCounter = 0;

  private nextId(): string {
    this.idCounter += 1;
    return `${Date.now()}-${this.idCounter}`;
  }

  private dualityOutcome(hope: number, fear: number, reaction = false): DualityResult['outcome'] {
    if (hope === fear) return 'crit';
    if (reaction) return null;
    return hope > fear ? 'hope' : 'fear';
  }

  private rollOne(sides: number): number {
    if (isPlatformBrowser(this.platformId) && typeof crypto !== 'undefined') {
      const buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      return (buf[0] % sides) + 1;
    }
    return Math.floor(Math.random() * sides) + 1;
  }

  private loadTheme(): DiceRollerTheme {
    if (!isPlatformBrowser(this.platformId)) return 'tavern-scroll';
    const raw = this.savedTheme();
    return (DICE_ROLLER_THEMES as readonly string[]).includes(raw as string)
      ? (raw as DiceRollerTheme)
      : 'tavern-scroll';
  }

  /** A browser that blocks storage throws here, which must not blank every page that has dice. */
  private savedTheme(): string | null {
    try {
      return localStorage.getItem(this.storageKey);
    } catch {
      return null;
    }
  }
}
