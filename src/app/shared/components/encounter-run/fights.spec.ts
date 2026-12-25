import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { AuthService } from '../../../core/services/auth.service';
import { EncounterRunResponse } from '../../models/encounter-run-api.model';
import { UnsavedChanges } from '../../services/unsaved-changes.service';
import { Fights } from './fights';

const runsUrl = 'http://localhost:8080/api/dh/encounter-runs';

function buildRun(id: number, hitPointsMarked = 0): EncounterRunResponse {
  return {
    id,
    encounterId: 1,
    encounterName: 'Mill cellar',
    startedById: 1,
    status: 'ACTIVE',
    startedAt: '2026-01-01T00:00:00Z',
    adversaries: [{
      id: id * 10,
      adversaryId: 1,
      hitPointsMarked,
      hitPointMax: 6,
      stressMarked: 0,
      stressMax: 3,
      tokens: 0, spotlightsTaken: 0, conditions: [],
      isDefeated: false,
      displayOrder: 0,
    }],
    createdAt: '2026-01-01T00:00:00Z',
    lastModifiedAt: '2026-01-01T00:00:00Z',
  };
}

describe('Fights', () => {
  const user = signal<{ id: number } | null>({ id: 1 });
  let http: HttpTestingController;
  let fights: Fights;

  const open = (runId: number, run = buildRun(runId)) => {
    fights.get(runId).load();
    http.expectOne(`${runsUrl}/${runId}`).flush(run);
  };
  const mark = (runId: number) => fights.get(runId).change(runId * 10, () => ({ hitPointsMarked: 3 }));
  const expectSave = (runId: number) => http.expectOne(`${runsUrl}/${runId}/adversaries/${runId * 10}`);
  const closeTab = () => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };

  beforeEach(() => {
    user.set({ id: 1 });
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: { user } }],
    });
    http = TestBed.inject(HttpTestingController);
    fights = TestBed.inject(Fights);
    TestBed.tick();
    open(5);
  });

  afterEach(() => http.verify());

  it('loads one fight while a save in another gets no answer', () => {
    mark(5);
    const stuck = expectSave(5);

    open(6);

    expect(fights.get(6).run()?.id).toBe(6);
    stuck.flush(buildRun(5, 3));
  });

  it('keeps a change that fails after the fight was left, also when it is loaded again', () => {
    mark(5);
    expectSave(5).flush('no', { status: 500, statusText: 'Server Error' });

    open(5);

    expect(fights.get(5).run()?.adversaries[0].hitPointsMarked).toBe(3);
    expect(fights.get(5).failedLabels().get(50)).toEqual(['HP']);
    expect(fights.failedText()).toBe('Adversary (HP) in Mill cellar');
  });

  it('names what failed in every fight, each in the order on screen', () => {
    const [row] = buildRun(6).adversaries;
    open(6, { ...buildRun(6), encounterName: 'Bridge', adversaries: [
      { ...row, id: 61, label: 'Second', displayOrder: 1 },
      { ...row, id: 60, label: 'First', displayOrder: 0 },
    ] });
    mark(5);
    expectSave(5).flush('no', { status: 500, statusText: 'Server Error' });
    fights.get(6).change(61, () => ({ stressMarked: 1 }));
    http.expectOne(`${runsUrl}/6/adversaries/61`).flush('no', { status: 500, statusText: 'Server Error' });
    fights.get(6).change(60, () => ({ tokens: 2 }));
    http.expectOne(`${runsUrl}/6/adversaries/60`).flush('no', { status: 500, statusText: 'Server Error' });

    expect(fights.failedText()).toBe('Adversary (HP) in Mill cellar; First (Tokens), Second (Stress) in Bridge');
  });

  it('lets go of what failed in any fight, and of nothing else', () => {
    open(6);
    mark(5);
    expectSave(5).flush('no', { status: 500, statusText: 'Server Error' });
    mark(6);

    fights.giveUpFailedChanges();

    expect(fights.failedText()).toBe('');
    expect(fights.get(5).run()?.adversaries[0].hitPointsMarked).toBe(0);
    expect(fights.get(6).run()?.adversaries[0].hitPointsMarked).toBe(3);
    expectSave(6).flush(buildRun(6, 3));
  });

  it('lets the browser ask before the tab closes, only while a fight has something unsaved', () => {
    expect(closeTab()).toBe(false);

    mark(5);
    expect(closeTab()).toBe(true);

    expectSave(5).flush(buildRun(5, 3));
    expect(closeTab()).toBe(false);
  });

  it('keeps unsaved changes for the same user who signs in again', () => {
    mark(5);
    expectSave(5).flush('no', { status: 401, statusText: 'Unauthorized' });

    user.set(null);
    TestBed.tick();
    user.set({ id: 1 });
    TestBed.tick();

    expect(fights.failedText()).toBe('Adversary (HP) in Mill cellar');
  });

  it('shows a guest nothing, also when a save is answered after signing out', () => {
    mark(5);
    user.set(null);
    TestBed.tick();
    expectSave(5).flush(buildRun(5, 3));

    expect(fights.get(5).run()).toBeNull();
    user.set({ id: 1 });
    TestBed.tick();
    expect(fights.get(5).run()?.adversaries[0].hitPointsMarked).toBe(3);
  });

  it.each(['end', 'reopen', 'restart', 'load'] as const)('does not %s a fight for the next user', action => {
    mark(5);
    const save = expectSave(5);
    const fight = fights.get(5);
    if (action === 'load') fight.load();
    else (action === 'end' ? fight.end(() => true) : fight[action]()).subscribe({ error: () => undefined });

    user.set(null);
    TestBed.tick();
    user.set({ id: 2 });
    TestBed.tick();
    save.flush(buildRun(5, 3));

    http.expectNone(request => request.url.startsWith(`${runsUrl}/5`));
  });

  it('keeps a mark that waited while the user was gone', () => {
    mark(5);
    const save = expectSave(5);
    fights.get(5).change(50, () => ({ tokens: 2 }));
    user.set(null);
    TestBed.tick();
    save.flush(buildRun(5, 3));

    user.set({ id: 1 });
    TestBed.tick();
    expect(fights.failedText()).toBe('Adversary (Tokens) in Mill cellar');
  });

  it('keeps nothing for another user', () => {
    mark(5);
    expectSave(5).flush('no', { status: 401, statusText: 'Unauthorized' });

    user.set({ id: 2 });
    TestBed.tick();

    expect(fights.failedText()).toBe('');
    expect(fights.get(5).run()).toBeNull();
  });

  it('names what is being saved in every fight for a GM who signs out, and gives it up', () => {
    open(6);
    mark(5);
    fights.get(6).typeNote(60, 'angry');
    const changes = TestBed.inject(UnsavedChanges);
    expect(changes.isSaving()).toBe(true);
    expect(changes.text()).toBe('Adversary (HP) in Mill cellar; Adversary (Note) in Mill cellar');

    fights.saveTyped();
    const saves = [expectSave(5), expectSave(6)];
    changes.giveUp();

    expect(changes.isSaving()).toBe(false);
    expect(changes.text()).toBe('');
    saves.forEach((save, index) => save.flush(buildRun(5 + index)));
  });
});
