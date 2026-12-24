import { AdversaryData } from '../../../shared/components/adversary-card/adversary-card.model';
import { AdversaryApiResponse } from '../../../shared/models/adversary-api.model';
import { EncounterResponse } from '../../../shared/models/encounter-api.model';
import { EncounterDraft } from './encounter-draft';

const ogre: AdversaryData = { id: 1, name: 'Cave Ogre', tier: 1, adversaryType: 'SOLO' };
const guard: AdversaryData = { id: 2, name: 'Bladed Guard', tier: 1, adversaryType: 'STANDARD' };
const rat: AdversaryData = { id: 3, name: 'Giant Rat', tier: 1, adversaryType: 'MINION' };

function response(overrides: Partial<EncounterResponse> = {}): EncounterResponse {
  return {
    id: 7, name: 'Ambush', isOfficial: false, isPublic: false, creatorId: 1, adversaries: [], partySize: 4,
    adjustmentEasier: false, adjustmentTwoPlusSolos: false, adjustmentBonusDamage: false,
    adjustmentLowerTier: false, adjustmentNoElites: false, adjustmentHarder: false,
    suggestedBattlePoints: 14, spentBattlePoints: 0, createdAt: '', lastModifiedAt: '', ...overrides,
  };
}

const entry = (id: number, adversary: AdversaryData, extra: { label?: string; tierOverride?: number } = {}) => ({
  id, adversaryId: adversary.id, adversary: adversary as AdversaryApiResponse, displayOrder: id, ...extra,
});

function loaded(overrides: Partial<EncounterResponse> = {}): EncounterDraft {
  const draft = new EncounterDraft();
  draft.load(response(overrides));
  return draft;
}

describe('EncounterDraft', () => {
  describe('budget', () => {
    it('counts a pick with what it does to the budget itself', () => {
      const draft = new EncounterDraft();
      draft.add(guard, 5);
      expect(draft.budget()).toMatchObject({ spent: 10, suggested: 15 });

      const pick = { adversary: ogre, count: 1, points: 5 };

      expect(draft.pointsLeftWith()(pick)).toBe(-1);
      draft.add(ogre, 1);
      expect(draft.budget().left).toBe(-1);
    });

    it('shows the numbers of the server for what is saved, and its own after a change', () => {
      const draft = loaded({ adversaries: [entry(1, guard)], spentBattlePoints: 99, suggestedBattlePoints: 100 });
      expect(draft.budget()).toMatchObject({ spent: 99, suggested: 100, left: 1 });

      draft.step(guard.id, 1);
      expect(draft.budget()).toMatchObject({ spent: 4, suggested: 15 });

      draft.step(guard.id, -1);
      expect(draft.budget().spent).toBe(99);
    });

    it('works it out itself for an encounter saved without a party size', () => {
      expect(loaded({ partySize: undefined, suggestedBattlePoints: 2 }).budget().suggested).toBe(14);
    });

    describe('with an adversary the user may not see', () => {
      const hidden = { id: 9, adversaryId: 9, adversary: { id: 9, restricted: true } as AdversaryApiResponse, displayOrder: 9 };
      const withHiddenBruiser = () => loaded({
        adversaries: [entry(1, guard), hidden], spentBattlePoints: 6, suggestedBattlePoints: 14,
      });

      it('keeps its points in every number', () => {
        const draft = withHiddenBruiser();
        expect(draft.budget()).toMatchObject({ spent: 6, suggested: 14 });
        expect(draft.budgetIsGuess()).toBe(false);

        draft.step(guard.id, 1);

        expect(draft.budget()).toMatchObject({ spent: 8, suggested: 14 });
        expect(draft.budgetIsGuess()).toBe(true);
        expect(draft.pointsLeftWith()({ adversary: guard, count: 1, points: 2 })).toBe(4);
      });

      it('takes its points off when it is taken out', () => {
        const draft = withHiddenBruiser();

        draft.step(9, -1);

        expect(draft.budget()).toMatchObject({ spent: 2, suggested: 15 });
        expect(draft.budgetIsGuess()).toBe(false);
      });
    });
  });

  describe('counting presses', () => {
    it('counts every press, also before the screen redraws', () => {
      const draft = new EncounterDraft();
      draft.add(rat, 6);

      draft.step(rat.id, 1);
      draft.step(rat.id, 1);

      expect(draft.counts().get(rat.id)).toBe(12);
    });

    it('stops the party size at 1 and 12', () => {
      const draft = new EncounterDraft();
      for (let press = 0; press < 20; press++) draft.changePartySize(1);
      expect(draft.partySize()).toBe(12);
      for (let press = 0; press < 20; press++) draft.changePartySize(-1);
      expect(draft.partySize()).toBe(1);
    });

    it('switches back what is pressed twice', () => {
      const draft = new EncounterDraft();

      draft.toggleBonusDamage();
      draft.toggleBonusDamage();

      expect(draft.adjustments()).toMatchObject({ bonusDamage: false });
    });
  });

  describe('lower tier', () => {
    const point = (draft: EncounterDraft) => !!draft.budget().adjustments.lowerTier;
    const stored = (draft: EncounterDraft) => draft.toSend().payload.adjustmentLowerTier;

    it('follows from the party’s tier and what is in the fight', () => {
      const draft = new EncounterDraft();
      draft.add(guard, 1);
      expect(point(draft)).toBe(false);

      draft.chooseTier(2);
      expect([point(draft), stored(draft), draft.lowerTierName()]).toEqual([true, true, 'Bladed Guard']);

      draft.step(guard.id, -1);
      expect([point(draft), stored(draft)]).toEqual([false, false]);
    });

    it('counts a tier changed for one copy', () => {
      const draft = loaded({ tier: 2, adversaries: [entry(1, guard, { tierOverride: 2 })] });
      expect(point(draft)).toBe(false);

      draft.changeTier(draft.rows()[0].copies[0].localId, undefined);

      expect(point(draft)).toBe(true);
    });

    it('is in the numbers of a pick from below the tier, once', () => {
      const draft = new EncounterDraft();
      draft.chooseTier(2);

      expect(draft.budgetWith()({ adversary: ogre, count: 2, points: 10 }).adjustments.lowerTier).toBe(true);
    });

    it('keeps what was saved while there is no tier to go by', () => {
      const draft = loaded({ adjustmentLowerTier: true, adversaries: [entry(1, { ...guard, tier: undefined })] });

      expect([draft.tier(), point(draft), stored(draft), draft.hasUnsavedChanges()]).toEqual([undefined, true, true, false]);
    });

    it.each([
      ['the highest in the fight', false, 1],
      ['none, when that would take the saved point away', true, undefined],
    ])('gives an encounter saved without a tier %s, without calling it changed', (_, saved, tier) => {
      const draft = loaded({ adjustmentLowerTier: saved, adversaries: [entry(1, guard)] });

      expect([draft.tier(), stored(draft), draft.hasUnsavedChanges()]).toEqual([tier, saved, false]);
    });

    it('calls it unsaved when the saved point and the saved tier disagree', () => {
      const draft = loaded({ tier: 2, adjustmentLowerTier: false, adversaries: [entry(1, guard)] });

      expect([point(draft), draft.hasUnsavedChanges()]).toEqual([true, true]);
    });
  });

  describe('campaign', () => {
    const party = { characters: 5, size: 5, tier: 3, lowestLevel: 5, highestLevel: 6 };

    it('fills in players and tier', () => {
      const draft = new EncounterDraft();

      draft.chooseCampaign(3, party);

      expect([draft.partySize(), draft.tier(), draft.campaignId()]).toEqual([5, 3, 3]);
    });

    it('leaves what the GM set, until asked', () => {
      const draft = new EncounterDraft();
      draft.changePartySize(-1);
      draft.chooseTier(1);

      draft.chooseCampaign(3, party);
      expect([draft.partySize(), draft.tier()]).toEqual([3, 1]);

      draft.useParty(party);
      expect([draft.partySize(), draft.tier()]).toEqual([5, 3]);
    });

    it('takes nothing back when the campaign is removed', () => {
      const draft = new EncounterDraft();
      draft.chooseCampaign(3, party);

      draft.chooseCampaign(undefined, null);

      expect([draft.partySize(), draft.tier(), draft.campaignId()]).toEqual([5, 3, undefined]);
    });

    it('leaves the players and the tier of a saved encounter when another campaign is chosen', () => {
      const draft = loaded({ partySize: 2, tier: 1 });

      draft.chooseCampaign(3, party);

      expect([draft.partySize(), draft.tier()]).toEqual([2, 1]);
    });

    it('does not change the players of a saved encounter', () => {
      const draft = loaded({ partySize: 2, campaignId: 3 });

      draft.meetParty(party);

      expect([draft.partySize(), draft.tier(), draft.hasUnsavedChanges()]).toEqual([2, 3, false]);
    });

    it('is not a change on a new encounter that came with it', () => {
      const draft = new EncounterDraft();
      draft.startIn(3);
      draft.meetParty(party);

      expect([draft.partySize(), draft.tier(), draft.hasUnsavedChanges()]).toEqual([5, 3, false]);
      expect(draft.toSend().payload).toMatchObject({ campaignId: 3, partySize: 5, tier: 3 });
    });

    it('is sent only when it changed, and its removal is said outright', () => {
      const draft = loaded({ campaignId: 3 });
      expect(draft.toRequest(draft.toSend())).toMatchObject({ clearsCampaign: false });
      expect(draft.toRequest(draft.toSend()).payload).not.toHaveProperty('campaignId');

      draft.chooseCampaign(4, null);
      expect(draft.toRequest(draft.toSend()).payload.campaignId).toBe(4);

      draft.chooseCampaign(undefined, null);
      expect(draft.toRequest(draft.toSend()).clearsCampaign).toBe(true);
    });
  });

  it('is never easier and harder at once after a choice', () => {
    const draft = loaded({ adjustmentEasier: true, adjustmentHarder: true });

    draft.chooseDifficulty('harder');
    expect(draft.adjustments()).toMatchObject({ easier: false, harder: true });

    draft.chooseDifficulty('normal');
    expect(draft.adjustments()).toMatchObject({ easier: false, harder: false });
  });

  describe('taken out', () => {
    it('costs nothing, is not sent, and is unsaved until it is undone', () => {
      const draft = loaded({ adversaries: [entry(1, guard, { label: 'Grim' })], spentBattlePoints: 2, suggestedBattlePoints: 15 });

      draft.step(guard.id, -1);

      expect(draft.budget()).toMatchObject({ spent: 0, suggested: 14 });
      expect(draft.counts().size).toBe(0);
      expect(draft.toSend().payload.adversaries).toEqual([]);
      expect(draft.hasUnsavedChanges()).toBe(true);

      draft.undoRemovals(guard.id);

      expect(draft.hasUnsavedChanges()).toBe(false);
    });

    it('comes back in its own row when it is added again', () => {
      const draft = loaded({ adversaries: [entry(1, guard, { label: 'Grim' })] });
      draft.step(guard.id, -1);

      draft.add(guard, 1);

      expect(draft.rows()).toHaveLength(1);
      expect(draft.rows()[0].copies[0].label).toBe('Grim');
    });

    it('is gone after a save, except what was taken out while it was on its way', () => {
      const draft = loaded({ adversaries: [entry(1, guard), entry(2, ogre)] });
      draft.step(guard.id, -1);
      const sent = draft.toSend();
      draft.step(ogre.id, -1);

      draft.markSaved(sent, response());

      expect(draft.rows().map(row => row.adversary.name)).toEqual(['Cave Ogre']);
      expect(draft.hasUnsavedChanges()).toBe(true);
    });
  });

  it('takes copies for saved ones once they are, except what was added while the save was on its way', () => {
    const draft = new EncounterDraft();
    draft.add(guard, 2);
    const sent = draft.toSend();
    draft.add(guard, 1);
    draft.markSaved(sent, response());

    for (let press = 0; press < 3; press++) draft.step(guard.id, -1);
    draft.undoRemovals(guard.id);

    expect(draft.counts().get(guard.id)).toBe(2);
  });

  it('sends back exactly what was loaded, with names, tiers and order', () => {
    const adversaries = [
      entry(1, guard, { label: 'Grim' }), entry(2, rat), entry(3, guard, { tierOverride: 3 }),
      entry(4, ogre, { label: ' two words ', tierOverride: 1 }), entry(5, guard),
    ];
    const draft = loaded({ adversaries, adjustmentEasier: true, adjustmentHarder: true, description: 'Rain', environmentId: 5 });

    const { payload } = draft.toSend();

    expect(draft.hasUnsavedChanges()).toBe(false);
    expect(payload).toEqual({
      name: 'Ambush', description: 'Rain', environmentId: 5, partySize: 4,
      adjustmentEasier: true, adjustmentHarder: true, adjustmentBonusDamage: false, adjustmentLowerTier: false,
      adversaries: adversaries.map(({ adversaryId, label, tierOverride }) => ({ adversaryId, label, tierOverride })),
    });
  });

  describe('without a name', () => {
    it('calls a new encounter "New encounter"', () => {
      const draft = new EncounterDraft();
      draft.add(guard, 1);

      expect(draft.toSend().payload.name).toBe('New encounter');
      expect(draft.name()).toBe('New encounter');
    });

    it('gives a saved encounter the name it had', () => {
      const draft = loaded();
      draft.name.set('  ');
      expect(draft.hasUnsavedChanges()).toBe(true);

      expect(draft.toSend().payload.name).toBe('Ambush');
      expect(draft.name()).toBe('Ambush');
    });
  });

  describe('when the server holds something newer', () => {
    const newer = (overrides: Partial<EncounterResponse> = {}) => response({ lastModifiedAt: '2', ...overrides });
    const bears = [entry(1, ogre)];

    it('takes only the time when what it holds is what this screen already knows', () => {
      const draft = loaded();
      draft.add(guard, 1);

      expect(draft.catchUp(newer(), [])).toBe('same');
      expect([draft.editedAt(), draft.counts().get(guard.id), draft.hasUnsavedChanges()]).toEqual(['2', 1, true]);
    });

    it('loads it when nothing here is unsaved', () => {
      const draft = loaded();

      expect(draft.catchUp(newer({ adversaries: bears }), [])).toBe('loaded');
      expect([draft.counts().get(ogre.id), draft.hasUnsavedChanges()]).toEqual([1, false]);
    });

    it('replaces nothing when there is unsaved work here', () => {
      const draft = loaded();
      draft.add(guard, 1);

      expect(draft.catchUp(newer({ adversaries: bears }), [])).toBe('changed');
      expect([...draft.counts()]).toEqual([[guard.id, 1]]);
    });

    it('counts as saved what is the same as on screen', () => {
      const draft = loaded();
      draft.changePartySize(1);

      expect(draft.catchUp(newer({ partySize: 5 }), [])).toBe('recognised');
      expect(draft.hasUnsavedChanges()).toBe(false);
    });

    it('knows a save of its own that got no answer, and keeps what was done since', () => {
      const draft = loaded();
      draft.changePartySize(1);
      const sent = draft.toSend();
      draft.changePartySize(1);

      expect(draft.catchUp(newer({ partySize: 5 }), [sent])).toBe('recognised');
      expect([draft.partySize(), draft.hasUnsavedChanges()]).toEqual([6, true]);
    });

    it('counts the screen as unsaved when the GM keeps it, also if it is as it was last saved', () => {
      const draft = loaded();

      draft.saveOver(newer({ name: 'Ambush at the ford' }));

      expect(draft.hasUnsavedChanges()).toBe(true);
    });

    it('sends everything that differs from it when the GM keeps this version', () => {
      const draft = loaded();
      draft.add(guard, 1);

      draft.saveOver(newer({ campaignId: 3 }));

      expect(draft.toRequest(draft.toSend()).clearsCampaign).toBe(true);
      expect(draft.catchUp(newer({ campaignId: 3 }), [])).toBe('same');
      expect(draft.hasUnsavedChanges()).toBe(true);
    });
  });
});
