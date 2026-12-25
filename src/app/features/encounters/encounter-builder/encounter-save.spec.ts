import { HttpErrorResponse } from '@angular/common/http';
import { NEVER, Subject, of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { EncounterResponse } from '../../../shared/models/encounter-api.model';
import { EncounterService } from '../../../shared/services/encounter.service';
import { ANSWER_TIMEOUT_MS } from '../../../shared/utils/save-queue';
import { EncounterDraft } from './encounter-draft';
import { EncounterSave } from './encounter-save';

const stored = (campaignId?: number) =>
  ({ id: 7, name: 'Ambush', partySize: 4, campaignId, adversaries: [], adjustmentLowerTier: false }) as unknown as EncounterResponse;

/** A loaded encounter, and what its update answers with. */
function open(campaignId?: number) {
  const updateEncounter = vi.fn().mockReturnValue(of(stored()));
  const getEncounter = vi.fn().mockReturnValue(of(stored(campaignId)));
  const draft = new EncounterDraft();
  const saves = new EncounterSave(draft, { updateEncounter, getEncounter } as unknown as EncounterService);
  saves.encounterId.set(7);
  draft.load(stored(campaignId));
  return { draft, saves, updateEncounter, getEncounter };
}

describe('EncounterSave', () => {
  afterEach(() => vi.useRealTimers());

  it('says outright that the campaign was taken away', () => {
    const { draft, saves, updateEncounter } = open(3);
    draft.chooseCampaign(undefined, null);

    saves.send().subscribe();

    expect(updateEncounter.mock.calls[0][1]).toMatchObject({ clearCampaign: true });
    expect(updateEncounter.mock.calls[0][1].campaignId).toBeUndefined();
  });

  it('leaves the campaign out while it has not changed', () => {
    const { draft, saves, updateEncounter } = open(3);
    draft.changePartySize(1);

    saves.send().subscribe();

    expect('campaignId' in updateEncounter.mock.calls[0][1]).toBe(false);
    expect(updateEncounter.mock.calls[0][1].clearCampaign).toBeUndefined();
  });

  it('names the campaign when the server refuses a new one', () => {
    const { draft, saves, updateEncounter } = open();
    updateEncounter.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403 })));
    draft.chooseCampaign(3, null);

    saves.send().subscribe();

    expect(saves.failureMessage()).toBe("Couldn't save: you don't run that campaign any more. Choose another, or none.");
  });

  it('gives up on an answer that does not come', () => {
    vi.useFakeTimers();
    const { draft, saves, updateEncounter } = open();
    updateEncounter.mockReturnValue(NEVER);
    draft.changePartySize(1);
    saves.send().subscribe();

    vi.advanceTimersByTime(ANSWER_TIMEOUT_MS);

    expect([saves.saving(), saves.status()]).toEqual([false, 'failed']);
    expect(saves.failureMessage()).toBe("Couldn't save. Your changes are still here.");
  });

  it.each([
    ['a new one, broken connection', null, 0, true, "Couldn't reach the server, so it isn't known whether the encounter was saved. It may be there already. Your changes are still here."],
    ['a saved one, broken connection', 7, 0, false, "Couldn't save. Your changes are still here."],
    ['a new one, server error', null, 500, false, "Couldn't save. Your changes are still here."],
  ])('says what is known after a save that failed: %s', (_, id, status, isUnconfirmed, message) => {
    const fail = () => throwError(() => new HttpErrorResponse({ status }));
    const service = { createEncounter: fail, updateEncounter: fail, getEncounter: () => of(stored()) };
    const draft = new EncounterDraft();
    const saves = new EncounterSave(draft, service as unknown as EncounterService);
    if (id !== null) draft.load(stored());
    saves.encounterId.set(id);

    saves.send().subscribe();

    expect([saves.isUnconfirmed(), saves.failureMessage()]).toEqual([isUnconfirmed, message]);
  });

  it('does not say that a new encounter was not saved when only the answer is missing', () => {
    vi.useFakeTimers();
    const createEncounter = vi.fn().mockReturnValue(NEVER);
    const saves = new EncounterSave(new EncounterDraft(), { createEncounter } as unknown as EncounterService);
    saves.send().subscribe();

    vi.advanceTimersByTime(ANSWER_TIMEOUT_MS);

    expect(saves.failureMessage()).toContain('It may be there already.');
  });

  describe('after the GM has been away', () => {
    /** An open encounter, and a question to the server that is answered by hand. */
    function away() {
      const answer = new Subject<EncounterResponse>();
      const context = open();
      context.getEncounter.mockReturnValue(answer);
      /** Answers the question on its way, and every later one the same. */
      const reply = (overrides: Partial<EncounterResponse> = {}) => {
        context.getEncounter.mockReturnValue(of({ ...stored(), ...overrides }));
        answer.next({ ...stored(), ...overrides });
        answer.complete();
      };
      /** What the server holds, asked for as on the way back to the page. */
      const comeBack = (overrides: Partial<EncounterResponse> = {}) => {
        context.getEncounter.mockReturnValue(of({ ...stored(), ...overrides }));
        context.saves.check();
      };
      return { ...context, answer, reply, comeBack };
    }

    it('holds a save until the server has answered, and sends it if nothing changed', () => {
      const { draft, saves, updateEncounter, reply } = away();
      draft.changePartySize(1);
      saves.check();

      saves.send().subscribe();
      expect([updateEncounter.mock.calls.length, saves.saving()]).toEqual([0, true]);
      reply();

      expect([updateEncounter.mock.calls.length, saves.saving()]).toEqual([1, false]);
    });

    it('sends nothing over a change from elsewhere until the GM keeps this version', () => {
      const { draft, saves, updateEncounter, reply } = away();
      draft.changePartySize(1);
      saves.check();
      saves.send().subscribe();
      reply({ name: 'Ambush at the ford' });
      saves.send().subscribe();

      expect([updateEncounter.mock.calls.length, saves.saving(), saves.message()]).toEqual([0, false, '']);
      saves.choose('this');
      saves.send().subscribe();

      expect(updateEncounter.mock.calls[0][1]).toMatchObject({ name: 'Ambush', partySize: 5 });
    });

    it('shows the other version when the GM asks for it', () => {
      const { draft, saves, reply } = away();
      draft.changePartySize(1);
      saves.check();
      reply({ name: 'Ambush at the ford' });

      saves.choose('newer');

      expect([draft.name(), draft.partySize(), saves.status()]).toEqual(['Ambush at the ford', 4, 'saved']);
    });

    it('sends nothing for an encounter that was deleted, and keeps what is on screen', () => {
      const { draft, saves, updateEncounter, answer } = away();
      draft.changePartySize(1);
      saves.check();
      answer.error(new HttpErrorResponse({ status: 404 }));
      saves.send().subscribe();

      expect(updateEncounter).not.toHaveBeenCalled();
      expect([saves.conflict(), draft.partySize()]).toEqual([{ newer: null }, 5]);
    });

    it('saves as usual when the server can not be reached', () => {
      const { saves, updateEncounter, answer } = away();
      saves.check();
      saves.send().subscribe();

      answer.error(new HttpErrorResponse({ status: 0 }));

      expect([updateEncounter.mock.calls.length, saves.conflict()]).toEqual([1, null]);
    });

    it('asks only after a save that is on its way', () => {
      const { saves, updateEncounter, getEncounter, reply } = away();
      const save = new Subject<EncounterResponse>();
      updateEncounter.mockReturnValue(save);
      saves.send().subscribe();
      reply();

      saves.check();
      expect(getEncounter).toHaveBeenCalledTimes(1);
      save.next(stored());
      save.complete();

      expect(getEncounter).toHaveBeenCalledTimes(2);
    });

    it('does not take its own save without an answer for a change from elsewhere', () => {
      const { draft, saves, updateEncounter, reply } = away();
      // Nothing has changed elsewhere so far.
      reply();
      updateEncounter.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
      draft.changePartySize(1);
      saves.send().subscribe();
      draft.changePartySize(1);

      saves.check();
      reply({ partySize: 5 });

      expect([saves.conflict(), saves.status()]).toEqual([null, 'unsaved']);
    });

    it('asks before a save, although the page was never left', () => {
      const { draft, saves, updateEncounter, reply } = away();
      draft.changePartySize(1);

      saves.send().subscribe();
      reply({ name: 'Ambush at the ford' });

      expect([updateEncounter.mock.calls.length, saves.saving(), !!saves.conflict()]).toEqual([0, false, true]);
    });

    it('loads a newer version instead of sending, when nothing is unsaved', () => {
      const { draft, saves, updateEncounter, reply } = away();

      saves.send().subscribe();
      reply({ name: 'Ambush at the ford' });

      expect([updateEncounter.mock.calls.length, saves.saving(), draft.name()]).toEqual([0, false, 'Ambush at the ford']);
    });

    it('sends the form as it was at the press, and leaves what is typed meanwhile unsaved', () => {
      const { draft, saves, updateEncounter, reply } = away();
      draft.changePartySize(1);
      saves.send().subscribe();
      draft.changePartySize(1);

      reply();

      expect(updateEncounter.mock.calls[0][1]).toMatchObject({ partySize: 5 });
      expect([draft.partySize(), saves.status()]).toEqual([6, 'unsaved']);
    });

    it('asks again after "keep this one" if a still newer version has arrived', () => {
      const { draft, saves, updateEncounter, getEncounter, comeBack } = away();
      draft.changePartySize(1);
      comeBack({ name: 'Ambush at the ford' });
      saves.choose('this');
      getEncounter.mockReturnValue(of({ ...stored(), name: 'Ambush at dusk' }));

      saves.send().subscribe();

      expect(updateEncounter).not.toHaveBeenCalled();
      expect(saves.conflict()?.newer?.name).toBe('Ambush at dusk');
    });

    it('asks one question at a time, with the environment and the adversaries', () => {
      const { saves, getEncounter } = away();

      saves.check();
      saves.check();

      expect(getEncounter.mock.calls).toEqual([[7, 'environment,adversaryDetails']]);
    });

    it('sends a save when the question gets no answer at all', () => {
      vi.useFakeTimers();
      const { saves, updateEncounter } = away();
      saves.send().subscribe();

      vi.advanceTimersByTime(ANSWER_TIMEOUT_MS);

      expect(updateEncounter).toHaveBeenCalledTimes(1);
    });

    it('takes the line down once the other change has been taken back', () => {
      const { draft, saves, comeBack } = away();
      draft.changePartySize(1);
      comeBack({ name: 'Ambush at the ford' });

      comeBack();

      expect(saves.conflict()).toBeNull();
    });

    it.each([
      ['chosen over the unsaved work', 0],
      ['loaded quietly', -1],
    ] as const)('forgets a save without an answer once another version is %s', (_, undo) => {
      const { draft, saves, updateEncounter, comeBack, reply } = away();
      // Nothing has changed elsewhere so far.
      reply();
      updateEncounter.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
      draft.changePartySize(1);
      saves.send().subscribe();
      if (undo) draft.changePartySize(undo);
      comeBack({ partySize: 6 });
      saves.choose('newer');

      // Saved elsewhere with what did not arrive from here.
      comeBack({ partySize: 5 });

      expect([draft.partySize(), saves.status()]).toEqual([5, 'saved']);
    });

    it('forgets the earlier saves once one of them turns out to have arrived', () => {
      const { draft, saves, updateEncounter, comeBack, reply } = away();
      // Nothing has changed elsewhere so far.
      reply();
      updateEncounter.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
      draft.changePartySize(1);
      saves.send().subscribe();
      draft.changePartySize(1);
      saves.send().subscribe();
      comeBack({ partySize: 6 });
      draft.changePartySize(1);

      comeBack({ partySize: 5 });

      expect(saves.conflict()).not.toBeNull();
    });
  });

  describe('after a change of campaign that got no answer', () => {
    /** `saved` is the campaign before it, or none. The save for `chosen` gets no answer. */
    function lost(saved: number | undefined, chosen: number | undefined) {
      const context = open(saved);
      context.updateEncounter.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));
      context.draft.chooseCampaign(chosen, null);
      context.saves.send().subscribe();
      context.draft.chooseCampaign(saved, null);
      return context;
    }

    it.each([
      ['another campaign', 4],
      ['no campaign', undefined],
    ])('sends the one on screen, when the server turns out to have %s', (_, arrived) => {
      const { saves, updateEncounter, getEncounter } = lost(3, arrived);
      // The answer comes after the press.
      const answer = new Subject<EncounterResponse>();
      getEncounter.mockReturnValue(answer);

      saves.send().subscribe();
      answer.next(stored(arrived));
      answer.complete();

      expect(updateEncounter.mock.lastCall![1]).toMatchObject({ campaignId: 3 });
    });

    it.each([
      ['campaign 3', 3, { campaignId: 3 }],
      ['no campaign', undefined, { clearCampaign: true }],
    ])('says outright %s when the question gets no answer', (_, saved, expected) => {
      const { saves, updateEncounter, getEncounter } = lost(saved, 4);
      getEncounter.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));

      saves.send().subscribe();

      expect(updateEncounter.mock.lastCall![1]).toMatchObject(expected);
    });

    it('leaves it out again once a later question is answered', () => {
      const { saves, updateEncounter, getEncounter } = lost(3, 4);
      updateEncounter.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));
      getEncounter.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));
      saves.send().subscribe();

      saves.send().subscribe();

      expect('campaignId' in updateEncounter.mock.lastCall![1]).toBe(false);
    });
  });

  it('leaves the campaign out when only the question gets no answer', () => {
    const { draft, saves, updateEncounter, getEncounter } = open(3);
    getEncounter.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    draft.changePartySize(1);

    saves.send().subscribe();

    expect('campaignId' in updateEncounter.mock.calls[0][1]).toBe(false);
  });

  it('asks nothing before the first save of a new encounter', () => {
    const createEncounter = vi.fn().mockReturnValue(of(stored()));
    const getEncounter = vi.fn();
    const saves = new EncounterSave(new EncounterDraft(), { createEncounter, getEncounter } as unknown as EncounterService);

    saves.send().subscribe();

    expect([createEncounter.mock.calls.length, getEncounter.mock.calls.length]).toEqual([1, 0]);
  });
});
