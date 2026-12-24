import { computed, signal } from '@angular/core';

import { AdversaryData } from '../../../shared/components/adversary-card/adversary-card.model';
import { BestiaryPick, PointsLeftWith } from '../../../shared/components/bestiary/bestiary.model';
import { CardData } from '../../../shared/components/daggerheart-card/daggerheart-card.model';
import { CreateEncounterRequest, EncounterResponse } from '../../../shared/models/encounter-api.model';
import {
  AdversaryTypeKey, BattleBudget, ChosenAdjustments, HiddenShare, battleBudget, hiddenShare,
} from '../../../shared/utils/battle-points.utils';
import {
  buildEncounterPayload, mapResponseToEnvironmentCard, mapResponseToRoster, toChosenAdjustments, toSavedBudget,
} from './encounter-builder.mapper';
import {
  addCopies, changeCopy, inFight, removeCopies, removeCopy, stepDown, stepUp, toFightRows, typeOf, undoRemovals,
} from './fight-roster.utils';
import { FightCopy } from './fight.model';

const DEFAULT_PARTY_SIZE = 4;
/** The server's limit. */
export const MAX_PARTY_SIZE = 12;
const NEW_ENCOUNTER_NAME = 'New encounter';

export type Difficulty = 'easier' | 'normal' | 'harder';

/** What was on screen when a save was sent, to compare with once the answer is here. */
export interface SentDraft {
  payload: CreateEncounterRequest;
  text: string;
  budgetInputs: string;
  roster: readonly FightCopy[];
}

/** What the server is known to hold. */
interface SavedEncounter {
  text: string;
  name: string;
  /** What `budget` belongs to. */
  budgetInputs: string;
  budget?: BattleBudget;
  hidden?: HiddenShare;
}

/** The encounter as it is on screen, and how it differs from what is saved. */
export class EncounterDraft {
  readonly name = signal('');
  readonly description = signal('');
  readonly partySize = signal(DEFAULT_PARTY_SIZE);
  readonly adjustments = signal<ChosenAdjustments>({});
  readonly environmentId = signal<number | undefined>(undefined);
  /** To show the environment without loading it. */
  readonly environment = signal<CardData | undefined>(undefined);
  private readonly roster = signal<readonly FightCopy[]>([]);

  private readonly payload = computed(() => buildEncounterPayload({
    name: this.name(),
    description: this.description(),
    partySize: this.partySize(),
    adjustments: this.adjustments(),
    environmentId: this.environmentId(),
    roster: this.roster(),
  }));
  /** What Save would send, as text so that two versions can be compared. */
  readonly text = computed(() => JSON.stringify(this.payload()));
  /** The same without what costs nothing. */
  private readonly budgetInputs = computed(() => JSON.stringify({
    ...this.payload(), name: undefined, description: undefined, environmentId: undefined,
  }));

  /** A new encounter starts from the blank form. */
  private readonly saved = signal<SavedEncounter>({ text: this.text(), name: '', budgetInputs: '' });
  readonly hasUnsavedChanges = computed(() => this.text() !== this.saved().text);

  readonly rows = computed(() => toFightRows(this.roster(), this.partySize()));
  /** How many of each adversary are in the fight, by adversary id. */
  readonly counts = computed<ReadonlyMap<number, number>>(() =>
    new Map(this.rows().filter(row => row.copies.length).map(row => [row.adversary.id, row.copies.length])));

  private readonly holdsHidden = computed(() => inFight(this.roster()).some(copy => !typeOf(copy)));
  /** The budget once a pick is in the fight. */
  readonly budgetWith = computed(() => {
    const types = visibleTypes(this.roster());
    const [partySize, adjustments] = [this.partySize(), this.adjustments()];
    const hidden = this.holdsHidden() ? this.saved().hidden : undefined;
    return (pick?: BestiaryPick) => battleBudget(
      pick ? [...types, ...Array(pick.count).fill(pick.adversary.adversaryType)] : types, partySize, adjustments, hidden,
    );
  });
  readonly pointsLeftWith = computed<PointsLeftWith>(() => {
    const budgetWith = this.budgetWith();
    return pick => budgetWith(pick).left;
  });
  private readonly savedBudget = computed(() => {
    const { budget, budgetInputs } = this.saved();
    return budgetInputs === this.budgetInputs() ? budget : undefined;
  });
  /** The server's numbers for what is saved, and otherwise what they will be. */
  readonly budget = computed(() => this.savedBudget() ?? this.budgetWith()());
  /** Only the server knows what a hidden adversary costs, so after a change the numbers can be off. */
  readonly budgetIsGuess = computed(() => this.holdsHidden() && !this.savedBudget());

  add(adversary: AdversaryData, count: number): void {
    this.roster.update(roster => addCopies(roster, adversary, count));
  }

  /** One press of + or −. It counts from the roster as it is now, so that quick presses all count. */
  step(adversaryId: number, direction: 1 | -1): void {
    this.roster.update(roster => {
      const row = toFightRows(roster, this.partySize()).find(({ adversary }) => adversary.id === adversaryId);
      if (!row) return roster;
      return direction === 1
        ? addCopies(roster, row.adversary, stepUp(row, this.partySize()))
        : removeCopies(roster, adversaryId, stepDown(row, this.partySize()));
    });
  }

  removeOne(localId: string): void {
    this.roster.update(roster => removeCopy(roster, localId));
  }

  undoRemovals(adversaryId: number): void {
    this.roster.update(roster => undoRemovals(roster, adversaryId));
  }

  nameCopy(localId: string, label: string): void {
    this.roster.update(roster => changeCopy(roster, localId, { label: label || undefined }));
  }

  changeTier(localId: string, tierOverride: number | undefined): void {
    this.roster.update(roster => changeCopy(roster, localId, { tierOverride }));
  }

  changePartySize(by: 1 | -1): void {
    this.partySize.update(size => Math.min(Math.max(size + by, 1), MAX_PARTY_SIZE));
  }

  chooseDifficulty(difficulty: Difficulty): void {
    this.adjustments.update(adjustments => ({
      ...adjustments, easier: difficulty === 'easier', harder: difficulty === 'harder',
    }));
  }

  toggle(key: 'bonusDamage' | 'lowerTier'): void {
    this.adjustments.update(adjustments => ({ ...adjustments, [key]: !adjustments[key] }));
  }

  setEnvironment(environment: CardData | undefined): void {
    this.environmentId.set(environment?.id);
    this.environment.set(environment);
  }

  load(response: EncounterResponse): void {
    this.name.set(response.name);
    this.description.set(response.description ?? '');
    this.partySize.set(response.partySize ?? DEFAULT_PARTY_SIZE);
    this.adjustments.set(toChosenAdjustments(response));
    this.environmentId.set(response.environmentId);
    this.environment.set(mapResponseToEnvironmentCard(response));
    this.roster.set(mapResponseToRoster(response));
    this.markSaved(this.toSend(), response);
  }

  /** An encounter needs a name, so an empty box takes the one it had. */
  toSend(): SentDraft {
    if (!this.name().trim()) this.name.set(this.saved().name || NEW_ENCOUNTER_NAME);
    return { payload: this.payload(), text: this.text(), budgetInputs: this.budgetInputs(), roster: this.roster() };
  }

  /** Changes made since sending stay, and count as unsaved. */
  markSaved(sent: SentDraft, response: EncounterResponse): void {
    // Without a party size the server has worked with none, and the numbers are for another fight.
    const budget = response.partySize == null ? undefined : toSavedBudget(response);
    this.saved.set({
      text: sent.text,
      name: sent.payload.name,
      budgetInputs: sent.budgetInputs,
      budget,
      hidden: hiddenShare(visibleTypes(sent.roster), response.partySize ?? 0, toSavedBudget(response)),
    });

    const wasInFight = new Map(sent.roster.map(copy => [copy.localId, copy.removedAt === undefined]));
    this.roster.update(roster => roster
      .filter(copy => copy.removedAt === undefined || wasInFight.get(copy.localId) !== false)
      .map(copy => wasInFight.get(copy.localId) ? { ...copy, isNew: undefined } : copy));
  }
}

function visibleTypes(roster: readonly FightCopy[]): AdversaryTypeKey[] {
  return inFight(roster).map(typeOf).filter(type => type !== undefined);
}
