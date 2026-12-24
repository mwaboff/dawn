import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { FightState } from '../../../shared/components/encounter-run/fight-state';
import { ShownFight } from '../../../shared/components/encounter-run/shown-fight';
import { CampaignResponse } from '../../../shared/models/campaign-api.model';
import { EncounterRunService } from '../../../shared/services/encounter-run.service';
import { buildRun, buildRunAdversary } from '../../../shared/testing/build-fight';
import { GmScreenContext } from './gm-screen-context.service';

const api = 'http://localhost:8080/api/dh';
const fearUrl = `${api}/campaigns/7/fear`;
const rowUrl = `${api}/encounter-runs/5/adversaries/2`;

/** A spotlight for 1 Fear is saved in two places. Each part that fails says so, and "Take back" is right either way. */
describe('a click that pays Fear and marks the spotlight', () => {
  let http: HttpTestingController;
  let context: GmScreenContext;
  let shown: ShownFight;
  let fight: FightState;
  /** What the server has. */
  let saved: { fear: number; spotlights: number };

  const entry = () => shown.entries()[1];
  const onScreen = () => ({ fear: context.fear(), spotlights: entry().spotlightsTaken });
  const campaign = () => ({ id: 7, fear: saved.fear }) as CampaignResponse;
  const run = () => buildRun({
    campaignId: 7,
    adversaries: [buildRunAdversary({ spotlightsTaken: 1 }), buildRunAdversary({ id: 2, displayOrder: 1, spotlightsTaken: saved.spotlights })],
  });

  function answerFear(isSaved: boolean): void {
    const save = http.expectOne(fearUrl);
    if (isSaved) saved.fear = save.request.body.fear;
    if (isSaved) save.flush(campaign());
    else save.flush('no', { status: 500, statusText: 'Refused' });
  }

  function answerSpotlight(isSaved: boolean): void {
    const save = http.expectOne(rowUrl);
    if (isSaved) saved.spotlights = save.request.body.spotlightsTaken;
    if (isSaved) save.flush(run());
    else save.flush('no', { status: 500, statusText: 'Refused' });
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), GmScreenContext] });
    http = TestBed.inject(HttpTestingController);
    saved = { fear: 5, spotlights: 0 };
    context = TestBed.inject(GmScreenContext);
    context.setCampaign(campaign());
    fight = new FightState(5, TestBed.inject(EncounterRunService), () => true);
    fight.payments.counter = context;
    shown = new ShownFight(signal(fight), context);
    fight.load();
    http.expectOne(`${api}/encounter-runs/5`).flush(run());
    shown.spotlight(entry());
  });

  afterEach(() => http.verify());

  it.each([
    { fear: true, spotlight: true, said: ['', []] },
    { fear: true, spotlight: false, said: ['', ['Spotlight']] },
    { fear: false, spotlight: true, said: ['Fear 4', []] },
    { fear: false, spotlight: false, said: ['Fear 4', ['Spotlight']] },
  ])('says what failed, and gives both back: Fear saved $fear, spotlight saved $spotlight', ({ fear, spotlight, said }) => {
    answerFear(fear);
    answerSpotlight(spotlight);
    expect(onScreen()).toEqual({ fear: 4, spotlights: 1 });
    expect([context.failedText(), shown.notSaved(entry())]).toEqual(said);

    shown.takeBackSpotlight(entry());
    expect(onScreen()).toEqual({ fear: 5, spotlights: 0 });
    answerFear(true);
    answerSpotlight(true);

    expect(saved).toEqual({ fear: 5, spotlights: 0 });
    expect([context.failedText(), shown.notSaved(entry())]).toEqual(['', []]);
  });

  it('gives both back while the two saves are still on their way, whatever becomes of them', () => {
    shown.takeBackSpotlight(entry());
    expect(onScreen()).toEqual({ fear: 5, spotlights: 0 });

    answerFear(false);
    answerSpotlight(true);
    expect(onScreen()).toEqual({ fear: 5, spotlights: 0 });
    answerFear(true);
    answerSpotlight(true);

    expect(saved).toEqual({ fear: 5, spotlights: 0 });
    expect([context.failedText(), shown.notSaved(entry())]).toEqual(['', []]);
  });

  it('gives back only the spotlight when the GM has dropped the Fear that could not be saved', () => {
    answerFear(false);
    answerSpotlight(true);
    context.dropFearChange();
    http.expectOne(`${api}/campaigns/7`).flush(campaign());

    shown.takeBackSpotlight(entry());
    answerSpotlight(true);

    expect(onScreen()).toEqual({ fear: 5, spotlights: 0 });
    expect(saved).toEqual({ fear: 5, spotlights: 0 });
  });

  it('still gives back the Fear of a spotlight that was saved before a later one was dropped', () => {
    answerFear(true);
    answerSpotlight(true);
    shown.spotlight(entry());
    answerFear(false);
    answerSpotlight(true);
    context.dropFearChange();
    http.expectOne(`${api}/campaigns/7`).flush(campaign());
    expect(context.fear()).toBe(4);

    shown.takeBackSpotlight(entry());
    expect(onScreen()).toEqual({ fear: 4, spotlights: 1 });
    shown.takeBackSpotlight(entry());
    expect(onScreen()).toEqual({ fear: 5, spotlights: 0 });

    answerFear(true);
    answerSpotlight(true);
    answerSpotlight(true);
    expect(saved).toEqual({ fear: 5, spotlights: 0 });
  });

  describe('when the fight turns out to be another', () => {
    const refuse = (url: string) => http.expectOne({ method: 'PATCH', url }).flush('no', { status: 400, statusText: 'Refused' });
    const load = (answer = run()) => http.expectOne(`${api}/encounter-runs/5`).flush(answer);

    it.each([
      { what: 'has ended', answer: () => ({ ...run(), status: 'COMPLETED' as const }), text: 'This fight was ended somewhere else.' },
      { what: 'has lost the adversary', answer: () => ({ ...run(), adversaries: run().adversaries.slice(0, 1) }), text: 'An adversary was removed somewhere else.' },
      { what: 'was restarted', answer: () => ({ ...run(), adversaries: [buildRunAdversary({ id: 31 })] }), text: 'This fight was restarted somewhere else.' },
    ])('gives the Fear back by itself for a spotlight that was refused because the fight $what', ({ answer, text }) => {
      answerFear(true);
      refuse(rowUrl);
      load(answer());

      expect(context.fear()).toBe(5);
      expect(fight.notice()?.text).toBe(`${text} What you changed after that was not saved. 1 Fear came back, because the spotlight it paid for was not saved.`);
      answerFear(true);
      expect(saved.fear).toBe(5);
    });

    it('gives back only what was paid for the spotlights that were refused', () => {
      answerFear(true);
      answerSpotlight(true);
      shown.spotlight(entry());
      shown.spotlight(entry());
      answerFear(true);
      answerFear(true);
      refuse(rowUrl);
      refuse(rowUrl);
      load({ ...run(), status: 'COMPLETED' });

      expect(context.fear()).toBe(4);
      answerFear(true);
    });

    it('gives back no Fear that the GM has dropped, or that was not spent', () => {
      answerFear(false);
      context.dropFearChange();
      http.expectOne(`${api}/campaigns/7`).flush(campaign());
      refuse(rowUrl);
      load({ ...run(), status: 'COMPLETED' });

      expect(context.fear()).toBe(5);
      expect(fight.notice()?.text).toBe('This fight was ended somewhere else. What you changed after that was not saved.');
    });

    it('returns nothing for a spotlight after another GM has ended the turn and set it anew', () => {
      answerFear(true);
      answerSpotlight(true);
      expect(shown.returnedCost(entry())).toBeDefined();

      fight.load();
      load({ ...run(), adversaries: run().adversaries.map(row => ({ ...row, spotlightsTaken: row.id === 2 ? 1 : 0 })) });
      expect(shown.returnedCost(entry())).toBeUndefined();
      shown.takeBackSpotlight(entry());

      expect(onScreen()).toEqual({ fear: 4, spotlights: 0 });
      answerSpotlight(true);
    });

    it('still returns the Fear after marks of another GM, and after taking one back here', () => {
      shown.spotlight(entry());
      answerFear(true);
      answerSpotlight(true);
      answerFear(true);
      answerSpotlight(true);
      shown.takeBackSpotlight(entry());
      answerFear(true);
      answerSpotlight(true);

      fight.load();
      load({ ...run(), adversaries: run().adversaries.map(row => ({ ...row, stressMarked: 1 })) });

      expect(shown.returnedCost(entry())).toMatchObject({ resource: 'fear', amount: 1 });
    });
  });

  it('tries both again with one call, and pays only once', () => {
    answerFear(false);
    answerSpotlight(false);
    expect(shown.notSavedCount()).toBe(2);

    shown.retryAll();
    expect(shown.notSavedCount()).toBe(0);
    answerFear(true);
    answerSpotlight(true);

    expect(saved).toEqual({ fear: 4, spotlights: 1 });
    expect(shown.notSavedCount()).toBe(0);
  });

  it('gives the Fear back when the GM goes on without a spotlight that was not saved', () => {
    answerFear(true);
    answerSpotlight(false);

    fight.giveUpFailedChangesLater()();

    expect(onScreen()).toEqual({ fear: 5, spotlights: 0 });
    answerFear(true);
    expect(saved).toEqual({ fear: 5, spotlights: 0 });
  });

  it('has no Fear to give back when that was not saved either', () => {
    answerFear(false);
    answerSpotlight(false);

    context.giveUpFailedChange();
    fight.giveUpFailedChanges();

    expect(onScreen()).toEqual({ fear: 5, spotlights: 0 });
  });

  it('returns no Fear that could not be saved after the GM had left the page', () => {
    TestBed.resetTestingModule();
    answerFear(false);
    answerSpotlight(true);

    expect(shown.returnedCost(entry())).toBeUndefined();
  });
});
