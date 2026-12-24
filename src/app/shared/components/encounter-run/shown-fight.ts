import { Signal, computed, linkedSignal, signal } from '@angular/core';

import { mapEnvironmentToCardData } from '../../mappers/environment.mapper';
import { EncounterRunAdversaryResponse } from '../../models/encounter-run-api.model';
import { BestiaryPick } from '../bestiary/bestiary.model';
import { nameInFight, renamedText } from './adversary-names';
import { FeatureCost, alwaysCostsFear, costText } from '../../utils/feature-cost.utils';
import { FEAR_MAX, FearChange, FightFear } from './fight-fear';
import { AttackRoll, FightState } from './fight-state';
import { RosterEntry, rosterOf } from './roster';
import { Payment, Payments, isFearSpent } from './spotlight-payments';

/** A GM turn as it was when the GM ended it. */
interface EndedTurn {
  readonly acted: readonly EncounterRunAdversaryResponse[];
  readonly payments: Payments;
  readonly attackRolls: ReadonlyMap<number, AttackRoll>;
}

/** What a stat block is open for: a row of adversaries by its id, or the environment. */
export type OpenId = number | 'environment';

/**
 * The fight on screen, for the roster and the stat block beside it. Both show this one state, and a click
 * in either goes through here to {@link FightState}, which saves it.
 *
 * Marking never opens, closes or moves a row, also when it defeats someone.
 */
export class ShownFight {
  readonly run = computed(() => this.fight().run());
  /** The server takes no changes to a fight that has ended. */
  readonly isReadonly = computed(() => this.run()?.status === 'COMPLETED' || this.fight().underway() !== null);
  readonly entries = computed(() => rosterOf(this.run()?.adversaries ?? []));
  readonly environment = computed(() => {
    const environment = this.run()?.environment;
    return environment && mapEnvironmentToCardData(environment);
  });

  /** In the order of the roster. */
  readonly ids = computed<readonly OpenId[]>(() => [
    ...(this.environment() ? ['environment' as const] : []),
    ...this.entries().map(({ id }) => id),
  ]);
  private readonly chosenId = signal<OpenId | null>(null);
  /** Where to go on when the GM removes what is open. */
  private readonly nextId = signal<OpenId | null>(null);
  /** Whose stat block is open. The first adversary until the GM opens another, and after a restart. */
  readonly openId = computed<OpenId | undefined>(() => {
    const wanted = [this.chosenId(), this.nextId()].find(id => id !== null && this.ids().includes(id));
    return wanted ?? this.entries()[0]?.id ?? this.ids()[0];
  });
  private readonly previousId = signal<OpenId | null>(null);
  /** The stat block that stays while the GM opens others, where there is room for two. */
  readonly keptId = signal<OpenId | null>(null);
  private readonly isKeptSecond = signal(false);
  /** From left to right. The kept one stays on its side, and the one that follows the clicks has the other. */
  readonly shownIds = computed<readonly OpenId[]>(() => {
    const open = this.openId();
    const kept = this.keptId();
    const other = open === kept ? this.previousId() : open;
    const inOrder = this.isKeptSecond() ? [other, kept] : [kept, other];
    return inOrder.filter(id => id !== null && id !== undefined).filter(id => this.ids().includes(id));
  });

  /** The Minions that went down here, first to last. Taking a mark back starts at the end. */
  private defeatedHere: number[] = [];

  /** The campaign's Fear, or undefined for a fight without a counter for it. */
  readonly fear = computed(() => (this.run()?.campaignId === undefined ? undefined : this.campaignFear?.fear()));
  private readonly isFearNotSaved = computed(() => this.fear() !== undefined && !!this.campaignFear?.fearFailed());
  /** What the rows say is not saved, and the Fear. */
  readonly notSavedCount = computed(() =>
    this.entries().reduce((sum, entry) => sum + this.notSaved(entry).length, this.isFearNotSaved() ? 1 : 0));
  /** Rows that were in the spotlight in this GM turn. */
  readonly actedCount = computed(() => this.entries().filter(entry => entry.spotlightsTaken > 0).length);
  /** Until somebody is in the spotlight again, whoever set it. */
  private readonly endedTurn = linkedSignal<number, EndedTurn | null>({
    source: this.actedCount,
    computation: (acted, previous) => (acted > 0 ? null : previous?.value ?? null),
  });
  readonly canTakeBackEnd = computed(() => !!this.endedTurn()?.acted.some(({ id }) => this.run()?.adversaries.some(row => row.id === id)));

  /** Polite live region text: lets a GM with a screen reader hear the result of a click. */
  readonly announcement = signal('');

  constructor(private readonly fight: Signal<FightState>, private readonly campaignFear: FightFear | null = null) {}

  /** One press in the bestiary: an adversary, or a group of Minions. */
  add({ adversary, count }: BestiaryPick, actsNow: boolean): void {
    this.fight().add(adversary, count, actsNow);
  }

  /**
   * Takes one out of the fight for good: of Minions, a standing one without marks if there is one, and never
   * the first while others are there, which keeps the row's spotlight and conditions.
   */
  removeOne(entry: RosterEntry): void {
    const creatures = this.creaturesOf(entry);
    const others = creatures.length > 1 ? creatures.slice(1) : creatures;
    const standing = others.filter(({ isDefeated }) => !isDefeated);
    const unmarked = standing.filter(({ hitPointsMarked, stressMarked, tokens }) => !hitPointsMarked && !stressMarked && !tokens);
    const leaving = unmarked.at(-1) ?? standing.at(-1) ?? others.at(-1);
    if (!leaving) return;

    if (creatures.length === 1) {
      const ids = this.ids();
      const place = ids.indexOf(entry.id);
      this.chosenId.set(this.openId() ?? null);
      this.nextId.set(ids[place + 1] ?? ids[place - 1] ?? null);
    }
    this.fight().remove(leaving.id);
  }

  isRemoving(entry: RosterEntry): boolean {
    return entry.creatures.some(({ id }) => this.fight().rosterChanges.isRemoving(id));
  }

  /** Which numbers of other rows move when this one leaves with its row. Empty for one of several Minions. */
  renamedByRemoving(entry: RosterEntry): string {
    return entry.creatures.length > 1 ? '' : renamedText(this.run()?.adversaries ?? [], entry.id);
  }

  open(id: OpenId): void {
    const before = this.openId();
    if (id === before) return;
    this.previousId.set(before ?? null);
    this.chosenId.set(id);
  }

  toggleKept(id: OpenId): void {
    this.isKeptSecond.set(this.shownIds().indexOf(id) === 1);
    this.keptId.update(kept => (kept === id ? null : id));
  }

  entryOf(id: OpenId): RosterEntry | undefined {
    return this.entries().find(entry => entry.id === id);
  }

  titleOf(id: OpenId): string {
    return this.entryOf(id)?.name ?? this.environment()?.name ?? '';
  }

  /** For Minions, how many are defeated. */
  markHp(entry: RosterEntry, value: number): void {
    if (entry.isMinions) this.markMinions(entry, value);
    else this.markCreatureHp(entry.id, value);
  }

  markCreatureHp(id: number, value: number): void {
    const row = this.fight().change(id, ({ hitPointsMarked, hitPointMax, isDefeated }) => {
      const wasFull = hitPointsMarked >= hitPointMax;
      const isFull = value >= hitPointMax;
      // Below full, Defeated is the GM's own choice and stays.
      return { hitPointsMarked: value, isDefeated: isFull || (isDefeated && !wasFull) };
    });
    if (!row) return;

    this.rememberDefeat(row);
    const defeated = row.isDefeated ? ' Defeated.' : '';
    this.announcement.set(`${this.nameOf(id)} marked ${value} of ${row.hitPointMax} HP.${defeated}`);
  }

  markCreatureStress(id: number, value: number): void {
    const row = this.fight().change(id, () => ({ stressMarked: value }));
    if (row) this.announcement.set(`${this.nameOf(id)} marked ${value} of ${row.stressMax} Stress.`);
  }

  /** The first spotlight of a GM turn is free, but for adversaries that always cost a Fear. */
  spotlightCost(entry: RosterEntry): number {
    const always = alwaysCostsFear(entry.statBlock?.features?.map(({ description }) => description) ?? []);
    return always || this.actedCount() > 0 ? 1 : 0;
  }

  /** Without enough Fear it is marked all the same, and nothing is paid. */
  spotlight(entry: RosterEntry): void {
    const cost: FeatureCost = { resource: 'fear', amount: this.spotlightCost(entry) };
    this.takeSpotlight(entry, cost.amount > 0 && this.canPay(cost) ? cost : undefined);
  }

  /** What comes back with the last spotlight of this row: nothing if it was free, or wasn't set here. */
  returnedCost(entry: RosterEntry): FeatureCost | undefined {
    const last = this.fight().payments.last(entry.id);
    if (last?.cost.resource !== 'fear') return last?.cost;
    return isFearSpent(last) && this.fear() !== undefined ? last.cost : undefined;
  }

  takeBackSpotlight(entry: RosterEntry): void {
    const holder = this.creaturesOf(entry).find(({ spotlightsTaken }) => spotlightsTaken > 0);
    if (!holder) return;
    const returned = this.returnedCost(entry);
    const payerId = this.fight().payments.last(entry.id)?.payerId;
    this.fight().change(holder.id, ({ spotlightsTaken }) => ({ spotlightsTaken: spotlightsTaken - 1 }));
    if (returned?.resource === 'fear') this.spendFear(-returned.amount);
    else if (returned && payerId !== undefined) this.markPayer(payerId, returned, -1);
    this.fight().payments.remove(entry.id);
    this.announcement.set(`Spotlight of ${entry.name} taken back${returned ? `, and ${costText(returned)}` : ''}.`);
  }

  endTurn(): void {
    this.endedTurn.set({
      acted: this.run()?.adversaries.filter(row => row.spotlightsTaken > 0) ?? [],
      payments: this.fight().payments.all(),
      attackRolls: this.fight().attackRolls(),
    });
    this.fight().endTurn();
    this.announcement.set('GM turn ended.');
  }

  /** Each row is saved on its own, and says so if that fails. */
  takeBackEnd(): void {
    const ended = this.endedTurn();
    if (!ended) return;
    ended.acted.forEach(({ id, spotlightsTaken }) => this.fight().change(id, () => ({ spotlightsTaken })));
    this.fight().payments.set(ended.payments);
    // One from after the end is newer.
    this.fight().attackRolls.update(since => new Map([...ended.attackRolls, ...since]));
    this.announcement.set('The GM turn goes on.');
  }

  canPay({ resource, amount }: FeatureCost, entry?: RosterEntry): boolean {
    if (resource === 'fear') return this.canSpend(amount);
    return entry !== undefined && this.payerOf(entry, resource, amount) !== undefined;
  }

  /** For a feature of this adversary, or of the environment. One click also gives the spotlight, if that is what it pays for. */
  pay(cost: FeatureCost, entry?: RosterEntry): void {
    if (!this.canPay(cost, entry)) return;
    if (entry && cost.spotlightsOwner) {
      this.takeSpotlight(entry, cost);
      return;
    }
    if (cost.resource === 'fear') this.announcement.set(`${cost.amount} Fear spent.`);
    this.payNow(cost, entry);
  }

  lastAttackRoll(entry: RosterEntry): AttackRoll | undefined {
    return this.fight().attackRolls().get(entry.id);
  }

  keepAttackRoll(entry: RosterEntry, roll: AttackRoll): void {
    this.fight().attackRolls.update(all => new Map(all).set(entry.id, roll));
  }

  setCondition(entry: RosterEntry, condition: string, isOn: boolean): void {
    if (isOn) this.fight().setCondition(entry.id, condition, true);
    else this.creaturesOf(entry).filter(({ conditions }) => conditions.some(({ name }) => name === condition))
      .forEach(({ id }) => this.fight().setCondition(id, condition, false));
    this.announcement.set(`${entry.name} is ${isOn ? '' : 'no longer '}${condition}.`);
  }

  /** The total of the row. A token is taken from a creature that has one. */
  tokensOf(entry: RosterEntry): number {
    return entry.creatures.reduce((sum, { tokens }) => sum + tokens, 0);
  }

  addToken(entry: RosterEntry): void {
    this.changeTokens(entry, entry.id, 1);
  }

  removeToken(entry: RosterEntry): void {
    const holder = this.creaturesOf(entry).find(({ tokens }) => tokens > 0);
    if (holder) this.changeTokens(entry, holder.id, -1);
  }

  /** Out of the fight without a last mark, such as after fleeing. */
  takeOut(entry: RosterEntry): void {
    if (this.fight().change(entry.id, () => ({ isDefeated: true }))) this.announcement.set(`${entry.name} is out of the fight.`);
  }

  bringBack(entry: RosterEntry): void {
    const row = this.fight().change(entry.id, ({ hitPointsMarked, hitPointMax }) =>
      ({ isDefeated: false, hitPointsMarked: Math.max(0, Math.min(hitPointsMarked, hitPointMax - 1)) }));
    if (row) this.announcement.set(`${entry.name} is back in the fight.`);
  }

  typeNote(entry: RosterEntry, note: string): void {
    this.fight().typeNote(entry.id, note);
  }

  saveNote(entry: RosterEntry): void {
    this.fight().saveNote(entry.id);
  }

  /** What could not be saved, such as "Stress" and "Note". */
  notSaved(entry: RosterEntry): readonly string[] {
    const failed = this.fight().failedLabels();
    const labels = new Set(entry.creatures.flatMap(({ id }) => failed.get(id) ?? []));
    // One click sets both.
    if (labels.has('HP')) labels.delete('Defeated');
    return [...labels];
  }

  retry(entry: RosterEntry): void {
    entry.creatures.forEach(({ id }) => this.fight().retry(id));
  }

  /** Sends everything in {@link notSavedCount} again. */
  retryAll(): void {
    this.announcement.set(`Saving ${this.notSavedCount()} changes again.`);
    this.entries().forEach(entry => this.retry(entry));
    if (this.isFearNotSaved()) this.campaignFear?.setFear(this.campaignFear.fear());
  }

  /** Starts from the creatures as they are now, which fast clicks may have changed since the row was drawn. */
  private markMinions(entry: RosterEntry, count: number): void {
    const creatures = this.creaturesOf(entry);
    const standing = creatures.filter(({ isDefeated }) => !isDefeated);
    // Those from before this view was opened come first, as the list has them.
    const defeated = creatures.filter(({ isDefeated }) => isDefeated)
      .sort((a, b) => this.defeatedHere.indexOf(a.id) - this.defeatedHere.indexOf(b.id));

    const changed = [
      ...standing.slice(0, Math.max(0, count - defeated.length)).map(({ id }) =>
        this.fight().change(id, ({ hitPointMax }) => ({ hitPointsMarked: hitPointMax, isDefeated: true }))),
      ...defeated.slice(count).map(({ id }) => this.fight().change(id, () => ({ hitPointsMarked: 0, isDefeated: false }))),
    ];
    changed.forEach(row => row && this.rememberDefeat(row));
    this.announcement.set(`${entry.name}: ${creatures.length - count} of ${creatures.length} left.`);
  }

  private rememberDefeat({ id, isDefeated }: EncounterRunAdversaryResponse): void {
    const others = this.defeatedHere.filter(other => other !== id);
    this.defeatedHere = isDefeated ? [...others, id] : others;
  }

  private canSpend(amount: number): boolean {
    return (this.fear() ?? 0) >= amount;
  }

  private takeSpotlight(entry: RosterEntry, cost?: FeatureCost): void {
    if (!this.fight().change(entry.id, ({ spotlightsTaken }) => ({ spotlightsTaken: spotlightsTaken + 1 }))) return;
    this.fight().payments.add(entry.id, cost && this.payNow(cost, entry));
    this.announcement.set(`${entry.name} has the spotlight${cost ? ` for ${costText(cost)}` : ''}.`);
  }

  private payNow(cost: FeatureCost, entry?: RosterEntry): Payment {
    if (cost.resource === 'fear') return { cost, fearChange: this.spendFear(cost.amount) };
    const payer = entry && this.payerOf(entry, cost.resource, cost.amount);
    if (payer) this.markPayer(payer.id, cost, 1);
    return { cost, payerId: payer?.id };
  }

  private markPayer(id: number, { resource, amount }: FeatureCost, sign: 1 | -1): void {
    const row = this.run()?.adversaries.find(each => each.id === id);
    if (!row) return;
    const marked = (resource === 'stress' ? row.stressMarked : row.hitPointsMarked) + sign * amount;
    if (resource === 'stress') this.markCreatureStress(id, Math.max(0, marked));
    else this.markCreatureHp(id, Math.max(0, marked));
  }

  private spendFear(amount: number): FearChange | undefined {
    const fear = this.fear();
    return fear === undefined ? undefined : this.campaignFear?.setFear(Math.min(FEAR_MAX, fear - amount));
  }

  /** Of several Minions, the first one standing that has room for it. */
  private payerOf(entry: RosterEntry, resource: 'stress' | 'hitPoints', amount: number): EncounterRunAdversaryResponse | undefined {
    return this.creaturesOf(entry).find(row => !row.isDefeated && (resource === 'stress'
      ? row.stressMax - row.stressMarked >= amount
      : row.hitPointMax - row.hitPointsMarked >= amount));
  }

  private changeTokens(entry: RosterEntry, creatureId: number, by: number): void {
    this.fight().change(creatureId, ({ tokens }) => ({ tokens: Math.max(0, tokens + by) }));
    const tokens = this.creaturesOf(entry).reduce((sum, row) => sum + row.tokens, 0);
    this.announcement.set(`${entry.name} has ${tokens} token${tokens === 1 ? '' : 's'}.`);
  }

  private nameOf(id: number): string {
    return nameInFight(this.run()?.adversaries ?? [], id);
  }

  private creaturesOf(entry: RosterEntry) {
    const now = new Map(this.run()?.adversaries.map(row => [row.id, row]));
    return entry.creatures.flatMap(({ id }) => now.get(id) ?? []);
  }
}
