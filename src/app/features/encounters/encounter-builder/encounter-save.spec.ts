import { HttpErrorResponse } from '@angular/common/http';
import { NEVER, of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { EncounterResponse } from '../../../shared/models/encounter-api.model';
import { EncounterService } from '../../../shared/services/encounter.service';
import { ANSWER_TIMEOUT_MS } from '../../../shared/utils/save-queue';
import { EncounterDraft } from './encounter-draft';
import { EncounterSave } from './encounter-save';

const stored = (campaignId?: number) =>
  ({ id: 7, name: 'Ambush', partySize: 4, campaignId, adversaries: [] }) as unknown as EncounterResponse;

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
});
