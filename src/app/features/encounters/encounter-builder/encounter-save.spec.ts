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
  const draft = new EncounterDraft();
  const saves = new EncounterSave(draft, { updateEncounter } as unknown as EncounterService);
  saves.encounterId.set(7);
  draft.load(stored(campaignId));
  return { draft, saves, updateEncounter };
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
      const getEncounter = vi.fn().mockReturnValue(answer);
      Object.assign((context.saves as unknown as { encounterService: object }).encounterService, { getEncounter });
      const reply = (overrides: Partial<EncounterResponse> = {}) => {
        answer.next({ ...stored(), ...overrides });
        answer.complete();
      };
      return { ...context, answer, getEncounter, reply };
    }

    it('holds a save until the server has answered, and sends it if nothing changed', () => {
      const { draft, saves, updateEncounter, reply } = away();
      draft.changePartySize(1);
      saves.check().subscribe();

      saves.send().subscribe();
      expect([updateEncounter.mock.calls.length, saves.saving()]).toEqual([0, true]);
      reply();

      expect([updateEncounter.mock.calls.length, saves.saving()]).toEqual([1, false]);
    });

    it('sends nothing over a change from elsewhere until the GM keeps this version', () => {
      const { draft, saves, updateEncounter, reply } = away();
      draft.changePartySize(1);
      saves.check().subscribe();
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
      saves.check().subscribe();
      reply({ name: 'Ambush at the ford' });

      saves.choose('newer');

      expect([draft.name(), draft.partySize(), saves.status()]).toEqual(['Ambush at the ford', 4, 'saved']);
    });

    it('sends nothing for an encounter that was deleted, and keeps what is on screen', () => {
      const { draft, saves, updateEncounter, answer } = away();
      draft.changePartySize(1);
      saves.check().subscribe();
      answer.error(new HttpErrorResponse({ status: 404 }));
      saves.send().subscribe();

      expect(updateEncounter).not.toHaveBeenCalled();
      expect([saves.elsewhere(), draft.partySize()]).toEqual([{ newer: null }, 5]);
    });

    it('saves as usual when the server can not be reached', () => {
      const { saves, updateEncounter, answer } = away();
      saves.check().subscribe();
      saves.send().subscribe();

      answer.error(new HttpErrorResponse({ status: 0 }));

      expect([updateEncounter.mock.calls.length, saves.elsewhere()]).toEqual([1, null]);
    });

    it('asks only after a save that is on its way', () => {
      const { saves, updateEncounter, getEncounter } = away();
      const save = new Subject<EncounterResponse>();
      updateEncounter.mockReturnValue(save);
      saves.send().subscribe();

      saves.check().subscribe();
      expect(getEncounter).not.toHaveBeenCalled();
      save.next(stored());
      save.complete();

      expect(getEncounter).toHaveBeenCalledTimes(1);
    });

    it('does not take its own save without an answer for a change from elsewhere', () => {
      const { draft, saves, updateEncounter, reply } = away();
      updateEncounter.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
      draft.changePartySize(1);
      saves.send().subscribe();
      draft.changePartySize(1);

      saves.check().subscribe();
      reply({ partySize: 5 });

      expect([saves.elsewhere(), saves.status()]).toEqual([null, 'unsaved']);
    });
  });
});
