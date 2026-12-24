import { computed, signal } from '@angular/core';

import { AdversaryData } from '../../../shared/components/adversary-card/adversary-card.model';
import { CardData } from '../../../shared/components/daggerheart-card/daggerheart-card.model';
import { EncounterResponse } from '../../../shared/models/encounter-api.model';
import { ChosenAdjustments } from '../../../shared/utils/battle-points.utils';
import { assumedTier, draftPoints, lowerTierPoint } from './draft-budget';
import {
  buildEncounterPayload, heldText, mapResponseToEnvironmentCard, mapResponseToRoster, toChosenAdjustments,
} from './encounter-builder.mapper';
import {
  addCopies, changeCopy, firstBelow, removeCopies, removeCopy, stepDown, stepUp, toFightRows, undoRemovals,
} from './fight-roster.utils';
import { FightCopy } from './fight.model';
import { DEFAULT_PARTY_SIZE, MAX_PARTY_SIZE, Party } from '../../../shared/utils/party.utils';
import { SavedEncounter, SentDraft, onlyChangedCampaign, savedFrom } from './sent-draft';

const NEW_ENCOUNTER_NAME = 'New encounter';

export type Difficulty = 'easier' | 'normal' | 'harder';

/** The encounter as it is on screen, and how it differs from what is saved. */
export class EncounterDraft {
  readonly name = signal('');
  readonly description = signal('');
  readonly partySize = signal(DEFAULT_PARTY_SIZE);
  readonly adjustments = signal<ChosenAdjustments>({});
  readonly environmentId = signal<number | undefined>(undefined);
  /** To show the environment without loading it. */
  readonly environment = signal<CardData | undefined>(undefined);
  readonly campaignId = signal<number | undefined>(undefined);
  /** The party's tier. Undefined until it is chosen or known from a campaign. */
  readonly tier = signal<number | undefined>(undefined);
  private readonly roster = signal<readonly FightCopy[]>([]);
  /** What the GM set, or what was saved. A campaign fills in only what is not among these. */
  private readonly chosen = { partySize: false, tier: false };
  private isLoaded = false;

  private readonly payload = computed(() => buildEncounterPayload({
    name: this.name(),
    description: this.description(),
    partySize: this.partySize(),
    adjustments: { ...this.adjustments(), lowerTier: this.isLowerTier() },
    environmentId: this.environmentId(),
    campaignId: this.campaignId(),
    tier: this.tier(),
    roster: this.roster(),
  }));
  /** What Save would send, as text so that two versions can be compared. */
  readonly text = computed(() => JSON.stringify(this.payload()));
  /** The same without what costs nothing. */
  private readonly budgetInputs = computed(() => JSON.stringify({
    ...this.payload(), name: undefined, description: undefined, environmentId: undefined,
    campaignId: undefined, tier: undefined,
  }));

  /** A new encounter starts from the blank form. */
  private readonly saved = signal<SavedEncounter>({ text: this.text(), held: '', name: '', budgetInputs: '' });
  readonly hasUnsavedChanges = computed(() => this.text() !== this.saved().text);
  readonly lacksPartySize = computed(() => !!this.saved().lacksPartySize);
  readonly editedAt = computed(() => this.saved().editedAt);
  /** Who earns the point for a lower tier, if the tier is known. */
  readonly lowerTierName = computed(() => {
    const tier = this.tier();
    return tier === undefined ? undefined : firstBelow(this.roster(), tier)?.adversary.name;
  });

  readonly rows = computed(() => toFightRows(this.roster(), this.partySize()));
  /** How many of each adversary are in the fight, by adversary id. */
  readonly counts = computed<ReadonlyMap<number, number>>(() =>
    new Map(this.rows().filter(row => row.copies.length).map(row => [row.adversary.id, row.copies.length])));

  private readonly points = draftPoints({
    roster: this.roster, partySize: this.partySize, adjustments: this.adjustments,
    isLowerTier: added => this.isLowerTier(added),
    budgetInputs: this.budgetInputs, saved: this.saved,
  });
  readonly budgetWith = this.points.budgetWith;
  readonly pointsLeftWith = this.points.pointsLeftWith;
  readonly budget = this.points.budget;
  readonly budgetIsGuess = this.points.budgetIsGuess;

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
    this.chosen.partySize = true;
  }

  chooseTier(tier: number): void {
    this.tier.set(tier);
    this.chosen.tier = true;
  }

  chooseCampaign(campaignId: number | undefined, party: Party | null): void {
    this.campaignId.set(campaignId);
    if (party) this.fill(party);
  }

  /** Takes the campaign's numbers over what was chosen before. The GM asked for that. */
  useParty(party: Party): void {
    this.chosen.partySize = false;
    this.chosen.tier = false;
    this.fill(party);
  }

  /** The campaign a new encounter was made for. Neither it nor its party is a change by the GM. */
  startIn(campaignId: number | undefined): void {
    this.quietly(() => this.campaignId.set(campaignId));
  }

  /**
   * Once the party of the campaign it came with is known, or known to be unknown. A new encounter takes
   * its numbers. A saved one keeps its own, and only gets a tier if it has none.
   */
  meetParty(party: Party | null): void {
    if (this.isLoaded) this.assumeTier(party?.tier);
    else if (party) this.quietly(() => this.fill(party));
  }

  chooseDifficulty(difficulty: Difficulty): void {
    this.adjustments.update(adjustments => ({
      ...adjustments, easier: difficulty === 'easier', harder: difficulty === 'harder',
    }));
  }

  toggleBonusDamage(): void {
    this.adjustments.update(adjustments => ({ ...adjustments, bonusDamage: !adjustments.bonusDamage }));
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
    this.campaignId.set(response.campaignId ?? undefined);
    this.tier.set(response.tier ?? undefined);
    this.isLoaded = true;
    this.markSaved(this.toSend(), response);
    // A saved tier and adjustment can disagree. Save would put it right, so this counts as a change.
    if (this.isLowerTier() !== response.adjustmentLowerTier) {
      this.saved.update(saved => ({ ...saved, text: '', budget: undefined }));
    }
    // With a campaign, its party says more. See `meetParty`.
    if (this.campaignId() === undefined) this.assumeTier(undefined);
  }

  /** An encounter needs a name, so an empty box takes the one it had. */
  toSend(): SentDraft {
    if (!this.name().trim()) this.name.set(this.saved().name || NEW_ENCOUNTER_NAME);
    return {
      payload: this.payload(),
      text: this.text(),
      budgetInputs: this.budgetInputs(),
      roster: this.roster(),
    };
  }

  /** What to send for `sent`. Call it after the question to the server: the campaign goes along only if the server holds, or may hold, another one. */
  toRequest(sent: SentDraft, isCampaignUnknown = false) {
    return onlyChangedCampaign(sent.payload, this.saved(), isCampaignUnknown);
  }

  /** Changes made since sending stay, and count as unsaved. */
  markSaved(sent: SentDraft, response: EncounterResponse): void {
    this.saved.set(savedFrom(sent, response));
    // What is saved is as good as chosen: another campaign does not take it over.
    this.chosen.partySize ||= response.partySize != null;
    this.chosen.tier ||= response.tier != null;

    const wasInFight = new Map(sent.roster.map(copy => [copy.localId, copy.removedAt === undefined]));
    this.roster.update(roster => roster
      .filter(copy => copy.removedAt === undefined || wasInFight.get(copy.localId) !== false)
      .map(copy => wasInFight.get(copy.localId) ? { ...copy, isNew: undefined } : copy));
  }

  /**
   * Takes in what the server holds now, where that loses nothing that is on screen. `sent` is what was
   * saved without an answer: it may have arrived. 'recognised' is this screen's own work, 'changed' is
   * other work while there is unsaved work here.
   */
  catchUp(response: EncounterResponse, sent: readonly SentDraft[]): 'same' | 'recognised' | 'loaded' | 'changed' {
    const held = heldText(response);
    const own = held === this.text() ? this.toSend() : sent.find(save => save.text === held);
    if (held === this.saved().held) {
      this.saved.update(saved => ({ ...saved, editedAt: response.lastModifiedAt }));
    } else if (own) {
      this.markSaved(own, response);
      return 'recognised';
    } else if (this.hasUnsavedChanges()) {
      return 'changed';
    } else {
      this.load(response);
      return 'loaded';
    }
    return 'same';
  }

  /** The GM keeps what is on screen over what the server holds, so all of it is unsaved. */
  saveOver(response: EncounterResponse): void {
    this.saved.update(saved => ({
      ...saved,
      text: '',
      held: heldText(response),
      campaignId: response.campaignId ?? undefined,
      editedAt: response.lastModifiedAt,
      budget: undefined,
    }));
  }

  private isLowerTier(added?: AdversaryData): boolean {
    return lowerTierPoint(this.roster(), this.tier(), !!this.adjustments().lowerTier, added);
  }

  private fill(party: Party): void {
    if (!this.chosen.partySize) this.partySize.set(party.size);
    if (!this.chosen.tier) this.tier.set(party.tier);
  }

  private assumeTier(partyTier: number | undefined): void {
    const tier = assumedTier(this.roster(), partyTier, !!this.adjustments().lowerTier);
    if (this.tier() === undefined && tier !== undefined) this.quietly(() => this.tier.set(tier));
  }

  /** Makes a change that is not the GM's, so that by itself it doesn't count as unsaved. */
  private quietly(change: () => void): void {
    const untouched = !this.hasUnsavedChanges();
    change();
    if (untouched) this.saved.update(saved => ({ ...saved, text: this.text() }));
  }
}
