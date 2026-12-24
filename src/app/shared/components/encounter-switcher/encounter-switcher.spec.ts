import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../core/services/auth.service';
import { DiceRollerService } from '../../../core/services/dice-roller.service';
import { EncounterResponse } from '../../models/encounter-api.model';
import { EncounterRunResponse } from '../../models/encounter-run-api.model';
import { ANSWER_TIMEOUT_MS } from '../../utils/save-queue';
import { EncounterSwitcher } from './encounter-switcher';
import { FightList } from './fight-list';

const API = 'http://localhost:8080/api/dh';
const RUNS = `${API}/encounter-runs`;
const ENCOUNTERS = `${API}/encounters?page=0&size=100&creatorId=1`;

@Component({
  template: `
    <app-encounter-switcher [runId]="runId()" [editPath]="editPath" newPath="/encounters/new" listPath="/encounters" (opened)="runId.set($event.id)" />
  `,
  imports: [EncounterSwitcher],
  providers: [FightList],
})
class Host {
  readonly runId = signal<number | null>(1);
  readonly editPath = (id: number) => `/encounters/${id}/edit`;
}

function encounter(id: number, name: string, overrides: Partial<EncounterResponse> = {}): EncounterResponse {
  return {
    id, name, adversaries: [0, 1].map(order => ({ adversaryId: 5, label: `Wolf ${order}` })), partySize: 4, suggestedBattlePoints: 14, spentBattlePoints: 9, lowestTier: 1, highestTier: 2, lastModifiedAt: '2026-01-01', ...overrides,
  } as EncounterResponse;
}

/** Fight 1 is of encounter 10, fight 2 of encounter 20, and so on. */
function run(id: number, encounterName: string, overrides: Partial<EncounterRunResponse> = {}): EncounterRunResponse {
  const adversaries = [0, 1].map(order => ({
    id: id * 100 + order, adversaryId: 5, adversary: { id: 5, name: 'Wolf', tier: 1, adversaryType: 'SKULK' }, label: `Wolf ${order}`,
    hitPointsMarked: 0, hitPointMax: 6, stressMarked: 0, stressMax: 3, tokens: 0, spotlightsTaken: 0, conditions: [], isDefeated: false, displayOrder: order,
  }));
  return { id, encounterId: id * 10, encounterName, status: 'ACTIVE', startedAt: '2026-01-02', adversaries, ...overrides } as EncounterRunResponse;
}

const MILL = run(1, 'Mill cellar');
const FORD = run(2, 'Ford');
/** From another GM's private encounter. */
const TOWER = run(3, 'Tower');
const CROWS = run(4, 'Crows', { status: 'COMPLETED', endedAt: '2026-12-22T21:00:00' });
const OWN = [encounter(10, 'Mill cellar'), encounter(20, 'Ford'), encounter(40, 'Crows'), encounter(50, 'Weir')];

describe('EncounterSwitcher', () => {
  let fixture: ComponentFixture<Host>;
  let http: HttpTestingController;

  const page = (): HTMLElement => fixture.nativeElement;
  const nameButton = () => page().querySelector<HTMLButtonElement>('.switcher__name')!;
  const shownName = () => page().querySelector('.switcher__fight')?.textContent;
  const rows = () => [...document.querySelectorAll<HTMLElement>('app-encounter-row')];
  const row = (name: string) => rows().find(({ textContent }) => textContent!.includes(name))!;
  const labels = (name: string) => [...row(name).querySelectorAll('button, a')].map(({ textContent }) => textContent!.trim());
  const isListOpen = () => document.querySelector('.popover') !== null;
  const settle = async () => {
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const answer = async (url: string, body: unknown) => {
    http.expectOne(url).flush(body as object);
    await settle();
  };
  const refuse = async (url: string, status: number) => {
    http.expectOne(url).flush('no', { status, statusText: 'Refused' });
    await settle();
  };
  const press = async (name: string, label: string) => {
    const button = [...row(name).querySelectorAll<HTMLElement>('button, a')].find(({ textContent }) => textContent!.trim() === label)!;
    button.focus();
    button.click();
    await settle();
  };
  const pressIn = async (selector: string) => {
    document.querySelector<HTMLElement>(selector)!.click();
    await settle();
  };
  const loadLists = async (runs = [FORD, TOWER, MILL, CROWS], encounters = OWN) => {
    http.expectOne(RUNS).flush(runs);
    await answer(ENCOUNTERS, { content: encounters, totalPages: 1 });
  };
  const openList = async (runs?: EncounterRunResponse[]) => {
    nameButton().click();
    await settle();
    await loadLists(runs);
  };
  const comeBack = async () => {
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
    await settle();
  };
  const problems = () => document.querySelector('.list__problems')!.textContent!.trim();
  /** The encounter as the server has it, which is asked for after a start. */
  const answerEncounter = (id: number, overrides: Partial<EncounterResponse> = {}) =>
    answer(`${API}/encounters/${id}`, encounter(id, 'Weir', overrides));
  /** Marks 3 HP on the first adversary. The caller answers. */
  const mark = async (runId: number) => {
    page().querySelectorAll<HTMLButtonElement>('app-run-roster .resource-box')[2].click();
    await settle();
    return http.expectOne(`${RUNS}/${runId}/adversaries/${runId * 100}`);
  };
  const failMark = async (runId: number) => {
    (await mark(runId)).flush('no', { status: 500, statusText: 'Server Error' });
    await settle();
  };

  async function setUp(runId: number | null = 1): Promise<void> {
    fixture.componentInstance.runId.set(runId);
    fixture.detectChanges();
    if (runId === null) await loadLists();
    else await answer(`${RUNS}/1`, MILL);
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: AuthService, useValue: { user: signal({ id: 1 }) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Host);
    document.body.append(page());
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    delete (Element.prototype as Partial<Element>).scrollIntoView;
    fixture.destroy();
    page().remove();
    http.verify();
  });

  describe('the list', () => {
    it('opens from the name of the fight, with two requests in all', async () => {
      await setUp();
      expect(nameButton().ariaLabel).toBe('Mill cellar, 2 of 2 standing. Switch encounter');
      await openList();

      const groups = [...document.querySelectorAll('.list__group')].map(group =>
        [group.querySelector('h3')!.textContent, ...[...group.querySelectorAll('h4')].map(({ textContent }) => textContent)]);
      expect(groups).toEqual([['In progress', 'Ford', 'Tower', 'Mill cellar'], ['Ready', 'Weir'], ['Finished', 'Crows']]);
      expect(row('Mill cellar').textContent).toContain('On screen');
    });

    it('closes the dice, which would lie over it', async () => {
      await setUp();
      const dice = TestBed.inject(DiceRollerService);
      dice.isOpen.set(true);

      await openList();

      expect(dice.isOpen()).toBe(false);
    });

    it('closes when the GM goes to something else with a key, and leaves the focus there', async () => {
      await setUp();
      await openList();
      nameButton().focus();
      expect(isListOpen()).toBe(true);
      document.querySelector<HTMLElement>('.popover__close')!.focus();
      expect(isListOpen()).toBe(true);

      const search = document.createElement('input');
      page().append(search);
      search.focus();
      await settle();
      expect(isListOpen()).toBe(false);
      expect(document.activeElement).toBe(search);
    });

    it('says what helps to choose', async () => {
      await setUp();
      await openList();

      const status = (name: string) => row(name).querySelector('.row__status')!.textContent;
      expect(status('Ford')).toBe('2 of 2 standing');
      expect(status('Weir')).toBe('9 of 14 points, tier 1–2');
      expect(status('Crows')).toBe('Ended December 22, 2 of 2 standing');
    });

    it('gives no budget for an encounter saved without a number of players', async () => {
      await setUp();
      nameButton().click();
      await settle();
      await loadLists([FORD], [encounter(50, 'Weir', { partySize: undefined })]);

      expect(row('Weir').querySelector('.row__status')!.textContent).toBe('9 points, players not set, tier 1–2');
    });

    it("has Edit and Start again only for the GM's own encounters", async () => {
      await setUp();
      await openList([FORD, TOWER, { ...CROWS, id: 6, encounterId: 60, encounterName: 'Not mine' }, CROWS]);

      expect(labels('Ford')).toEqual(['Edit', 'Restart', 'Open']);
      expect(labels('Tower')).toEqual(['Restart', 'Open']);
      expect(labels('Weir')).toEqual(['Edit', 'Start']);
      expect(labels('Crows')).toEqual(['Edit', 'Start again', 'Reopen']);
      expect(labels('Not mine')).toEqual(['Reopen']);
      expect(row('Weir').querySelector('a')!.getAttribute('href')).toBe('/encounters/50/edit');
    });

    it('does not start an encounter without adversaries, and says that edits need a restart', async () => {
      await setUp();
      nameButton().click();
      await settle();
      await loadLists([FORD], [encounter(50, 'Weir', { adversaries: [] }), encounter(20, 'Ford', { lastModifiedAt: '2026-01-03' })]);

      expect(row('Weir').textContent).toContain('No adversaries yet');
      expect(row('Weir').querySelector('button')!.disabled).toBe(true);
      expect(row('Ford').textContent).toContain('Edited since it started');
    });

    it('stands on the page when no fight is open, with a search once it is long', async () => {
      await setUp(null);
      expect(isListOpen()).toBe(false);
      expect(page().textContent).toContain('Choose an encounter');
      expect(page().querySelector('input')).toBeNull();
      fixture.destroy();
      page().remove();

      fixture = TestBed.createComponent(Host);
      document.body.append(page());
      fixture.componentInstance.runId.set(null);
      fixture.detectChanges();
      await loadLists([], Array.from({ length: 9 }, (_, index) => encounter(index + 1, `Road ${index + 1}`)));
      const search = page().querySelector('input')!;
      search.value = 'road 7';
      search.dispatchEvent(new Event('input'));
      await settle();
      expect(rows()).toHaveLength(1);

      search.value = 'sea';
      search.dispatchEvent(new Event('input'));
      await settle();
      expect(page().textContent).toContain('No encounter has “sea” in its name');
    });

    it('has what the GM made in the other tab when they come back, with one request each', async () => {
      await setUp(null);
      await comeBack();
      await loadLists([], [encounter(60, 'Just made')]);
      expect(row('Just made')).toBeTruthy();
    });

    it('loads again on return while it is open over a fight', async () => {
      await setUp();
      await openList();
      await comeBack();
      await answer(`${RUNS}/1`, MILL);
      await loadLists([MILL], [encounter(10, 'New name')]);
      expect(labels('New name')).toContain('Edit');
    });

    it('shows the day a fight ended where the GM is', async () => {
      vi.stubEnv('TZ', 'America/New_York');
      await setUp();
      await openList([{ ...CROWS, endedAt: '2026-12-24T02:30:00' }]);
      expect(row('Crows').textContent).toContain('Ended December 23');
    });

    it('brings the row of the fight on screen into view, once', async () => {
      const placed: string[] = [];
      Element.prototype.scrollIntoView = function (this: Element) {
        if (this.matches('app-encounter-row')) placed.push(this.querySelector('h4')!.textContent!);
      };
      await setUp();
      nameButton().click();
      await settle();
      http.expectOne(RUNS).flush([FORD, MILL]);
      await settle();
      expect(placed).toEqual([]);

      await answer(ENCOUNTERS, { content: OWN, totalPages: 1 });
      expect(placed).toEqual(['Mill cellar']);
      await comeBack();
      await answer(`${RUNS}/1`, MILL);
      await loadLists();
      expect(placed).toEqual(['Mill cellar']);
    });

    it('keeps the focus with a row that changes its group', async () => {
      await setUp();
      await openList();
      row('Ford').querySelector<HTMLElement>('[aria-label="Open Ford"]')!.focus();
      await comeBack();
      await answer(`${RUNS}/1`, MILL);
      await loadLists([{ ...FORD, status: 'COMPLETED' }, MILL]);

      expect(document.activeElement!.getAttribute('aria-label')).toBe('Reopen Ford');
    });

    it('says that the GM no longer runs the campaign, without a way to try again', async () => {
      await setUp();
      nameButton().click();
      await settle();
      await refuse(RUNS, 403);
      await answer(ENCOUNTERS, { content: OWN, totalPages: 1 });

      expect(problems()).toBe("You no longer run this campaign, so its fights can't be loaded.");
    });

    it('shows what it can when one half cannot be loaded, and loads again', async () => {
      await setUp();
      nameButton().click();
      await settle();
      http.expectOne(RUNS).flush([FORD]);
      await refuse(ENCOUNTERS, 500);
      expect(row('Ford')).toBeTruthy();
      expect(document.querySelector('.list__problems')!.textContent).toContain('may be out of date');

      document.querySelector<HTMLElement>('.save-problem__retry')!.focus();
      await pressIn('.save-problem__retry');
      expect(document.activeElement).toBe(document.querySelector('.list'));
      await loadLists();
      expect(document.querySelector('.list__problems')!.textContent!.trim()).toBe('');
    });
  });

  describe('switching', () => {
    it('shows the other fight, with the focus on its name, and sends nothing but its load', async () => {
      await setUp();
      await openList();
      await press('Ford', 'Open');
      await answer(`${RUNS}/2`, FORD);

      expect(shownName()).toBe('Ford');
      expect(isListOpen()).toBe(false);
      expect(document.activeElement).toBe(nameButton());
    });

    it('leaves the focus where the GM is typing', async () => {
      await setUp();
      const notes = document.createElement('textarea');
      page().append(notes);
      notes.focus();
      fixture.componentInstance.runId.set(2);
      await settle();
      await answer(`${RUNS}/2`, FORD);

      expect(shownName()).toBe('Ford');
      expect(document.activeElement).toBe(notes);
    });

    it('lets a waiting mark reach the fight it was made in, and has it on return', async () => {
      await setUp();
      const save = await mark(1);
      await openList();
      await press('Ford', 'Open');
      await answer(`${RUNS}/2`, FORD);
      expect(page().querySelectorAll('app-run-roster .resource-box--marked')).toHaveLength(0);

      const saved = { ...MILL, adversaries: [{ ...MILL.adversaries[0], hitPointsMarked: 3 }, MILL.adversaries[1]] };
      save.flush(saved);
      await openList([FORD, saved]);
      await press('Mill cellar', 'Open');
      await answer(`${RUNS}/1`, saved);
      expect(page().querySelectorAll('app-run-roster .resource-box--marked')).toHaveLength(3);
    });

    it('keeps a mark that fails after the switch out of the other fight, and shows it in the list', async () => {
      await setUp();
      const save = await mark(1);
      await openList();
      await press('Ford', 'Open');
      await answer(`${RUNS}/2`, FORD);
      save.flush('no', { status: 500, statusText: 'Server Error' });
      await settle();
      expect(page().textContent).not.toContain('Not saved');

      await openList();
      expect(row('Mill cellar').textContent).toContain('Some changes are not saved. Open it to try again.');
      expect(row('Ford').textContent).not.toContain('not saved');
    });

    it('asks first when something is not saved. "Stay" keeps everything as it is', async () => {
      await setUp();
      await failMark(1);
      await openList();
      await press('Ford', 'Open');
      expect(document.querySelector('app-confirm-dialog')!.textContent).toContain('Wolf 0 (HP) in Mill cellar');

      await pressIn('.dialog-btn--cancel');
      expect(shownName()).toBe('Mill cellar');
      expect(isListOpen()).toBe(true);
      expect(page().textContent).toContain('Not saved: HP');
    });

    it('gives the marks up only once the other fight is there', async () => {
      await setUp();
      await failMark(1);
      await openList();
      await press('Weir', 'Start');
      await pressIn('.dialog-btn--confirm');
      await refuse(`${API}/encounters/50/runs`, 500);
      await loadLists();
      expect(document.querySelector('.list__problems')!.textContent).toContain("Couldn't start Weir.");
      expect(page().textContent).toContain('Not saved: HP');
      expect(document.activeElement).toBe(row('Weir').querySelector('button'));

      await press('Weir', 'Start');
      await pressIn('.dialog-btn--confirm');
      await answer(`${API}/encounters/50/runs`, run(5, 'Weir'));
      await answerEncounter(50);
      await answer(`${RUNS}/5`, run(5, 'Weir'));
      await openList([run(5, 'Weir'), MILL]);
      expect(row('Mill cellar').textContent).not.toContain('not saved');
    });

    it('loads the fight on screen again when the list knows that it has ended', async () => {
      await setUp();
      await openList([FORD, { ...MILL, status: 'COMPLETED' }]);
      await answer(`${RUNS}/1`, { ...MILL, status: 'COMPLETED' });

      expect(page().textContent).toContain('This fight was ended somewhere else.');
      expect(page().textContent).not.toContain('End fight');
    });
  });

  describe('starting and reopening', () => {
    it('starts an encounter, and one that has finished again', async () => {
      await setUp();
      await openList();
      await press('Crows', 'Start again');
      const start = http.expectOne(`${API}/encounters/40/runs`);
      expect(start.request.body).toEqual({});
      start.flush(run(7, 'Crows'));
      await answerEncounter(40);
      await settle();
      await answer(`${RUNS}/7`, run(7, 'Crows'));

      expect(shownName()).toBe('Crows');
    });

    it('takes no second click while it waits for the first, on any row', async () => {
      await setUp();
      await openList();
      await press('Weir', 'Start');

      const usable = rows().flatMap(each => [...each.querySelectorAll('button')]).filter(({ disabled }) => !disabled);
      expect(usable).toEqual([]);
      http.expectOne(`${API}/encounters/50/runs`);
    });

    it('gives the focus back to the row after an answer', async () => {
      await setUp();
      await openList();
      await press('Weir', 'Start');
      // A browser takes the focus from a button that is disabled. The test's DOM doesn't, and refuses to be told.
      nameButton().focus();
      nameButton().blur();
      await refuse(`${API}/encounters/50/runs`, 500);

      expect(document.activeElement!.getAttribute('aria-label')).toBe('Start Weir');
      await loadLists();
    });

    it('says why a fight does not start in a campaign that the GM no longer runs', async () => {
      await setUp();
      await openList();
      await press('Weir', 'Start');
      await refuse(`${API}/encounters/50/runs`, 403);
      await loadLists();

      expect(problems()).toContain("You don't run the campaign of Weir any more");
    });

    it('gives up waiting for a start that is never answered, and then shows whether it started', async () => {
      await setUp();
      await openList();
      vi.useFakeTimers();
      const start = row('Weir').querySelector<HTMLElement>('[aria-label="Start Weir"]')!;
      start.focus();
      start.click();
      await vi.advanceTimersByTimeAsync(0);
      http.expectOne(`${API}/encounters/50/runs`);
      await vi.advanceTimersByTimeAsync(ANSWER_TIMEOUT_MS + 100);
      vi.useRealTimers();
      await settle();
      expect(problems()).toContain("Couldn't start Weir.");

      await loadLists([run(5, 'Weir'), MILL]);
      expect(problems()).toBe('');
      expect(labels('Weir')).toContain('Open');
      expect(document.activeElement!.getAttribute('aria-label')).toBe('Open Weir');
      await pressIn('.popover__close');
      expect(isListOpen()).toBe(false);
    });

    it.each([
      { name: 'says so when the fight was in progress already, with marks', change: { hitPointsMarked: 2 }, says: true },
      { name: 'counts a note as a mark', change: { note: 'Bribed' }, says: true },
      { name: 'says nothing about a fight that looks new, whoever started it', change: {}, says: false },
    ])('$name', async ({ change, says }) => {
      const weir = run(5, 'Weir');
      const started = { ...weir, adversaries: [weir.adversaries[0], { ...weir.adversaries[1], ...change }] };
      await setUp();
      await openList();
      await press('Weir', 'Start');
      await answer(`${API}/encounters/50/runs`, started);
      await answerEncounter(50);
      await answer(`${RUNS}/5`, started);

      expect(page().textContent!.includes('This fight was already in progress, so its marks are still here.')).toBe(says);
    });

    it('says that a fight that was going already lacks the latest changes', async () => {
      await setUp();
      await openList();
      await press('Weir', 'Start');
      await answer(`${API}/encounters/50/runs`, run(5, 'Weir'));
      await answerEncounter(50, { lastModifiedAt: '2026-01-03' });
      await answer(`${RUNS}/5`, run(5, 'Weir'));

      expect(page().textContent).toContain("This fight was already in progress. It doesn't have your latest changes.");
    });

    it('reopens a finished fight', async () => {
      await setUp();
      await openList();
      await press('Crows', 'Reopen');
      await answer(`${RUNS}/4/reopen`, { ...CROWS, status: 'ACTIVE' });
      await answer(`${RUNS}/4`, { ...CROWS, status: 'ACTIVE' });

      expect(shownName()).toBe('Crows');
    });

    it('explains a refused reopen by the fight that is in the way', async () => {
      await setUp();
      await openList();
      await press('Crows', 'Reopen');
      await refuse(`${RUNS}/4/reopen`, 400);
      await answer(`${RUNS}/4`, CROWS);
      await answer(`${RUNS}?status=ACTIVE`, [run(8, 'Crows', { encounterId: 40 })]);
      await loadLists([run(8, 'Crows', { encounterId: 40 }), CROWS, MILL]);

      expect(document.querySelector('.list__problems')!.textContent).toContain('Crows already has another fight in progress');
      expect(labels('Crows')).toContain('Open');
    });
  });

  describe('restarting', () => {
    const ask = async (name: string) => {
      await setUp();
      await openList();
      await press(name, 'Restart');
    };

    it('asks first, and does nothing on Cancel', async () => {
      await ask('Tower');
      expect(row('Tower').textContent).toContain('Restart Tower? This clears all HP, Stress, tokens and notes');
      expect(row('Tower').textContent).toContain('Adversaries added during the fight are taken out.');
      expect(document.activeElement!.textContent).toBe('Cancel');

      await press('Tower', 'Cancel');
      expect(document.activeElement!.getAttribute('aria-label')).toBe('Restart Tower');
      http.expectNone(`${RUNS}/3/reset`);
    });

    it('restarts another fight and stays in the list', async () => {
      await ask('Tower');
      await press('Tower', 'Restart');
      await answer(`${RUNS}/3/reset`, { ...TOWER, adversaries: [{ ...TOWER.adversaries[0], id: 999 }] });

      expect(row('Tower').textContent).toContain('1 of 1 standing');
      expect(page().querySelector('app-encounter-switcher > p')!.textContent).toBe('Tower restarted.');
      expect(shownName()).toBe('Mill cellar');
    });

    it('restarts the fight on screen and closes the list', async () => {
      await ask('Mill cellar');
      await press('Mill cellar', 'Restart');
      await answer(`${RUNS}/1/reset`, MILL);

      expect(isListOpen()).toBe(false);
      expect(document.activeElement).toBe(nameButton());
    });

    it('gives the right reason when another GM ended it behind the question', async () => {
      await ask('Tower');
      await press('Tower', 'Restart');
      await refuse(`${RUNS}/3/reset`, 400);
      await answer(`${RUNS}/3`, { ...TOWER, status: 'COMPLETED' });
      await loadLists([FORD, { ...TOWER, status: 'COMPLETED' }, MILL]);

      expect(document.querySelector('.list__problems')!.textContent).toContain('Tower was ended somewhere else, so it was not restarted.');
      expect(labels('Tower')).toEqual(['Reopen']);
    });
  });

  describe("in a campaign", () => {
    async function openFor(runs: EncounterRunResponse[], encounters: EncounterResponse[]): Promise<void> {
      fixture.debugElement.children[0].injector.get(FightList).setCampaign(7);
      fixture.componentInstance.runId.set(null);
      fixture.detectChanges();
      http.expectOne(`${RUNS}?campaignId=7`).flush(runs);
      await answer(ENCOUNTERS, { content: encounters, totalPages: 1 });
    }
    const ready = () => [...document.querySelectorAll('.list__group')]
      .filter(group => group.querySelector('h3')!.textContent === 'Ready')
      .flatMap(group => [...group.querySelectorAll('h4')].map(({ textContent }) => textContent));
    const note = () => [...document.querySelectorAll('.list__note')].map(line => line.textContent!.replace(/\s+/g, ' ').trim());
    const newLink = () => document.querySelector('.list__new')!.getAttribute('href');

    it("lists only the campaign's own encounters as ready, and makes new ones for it", async () => {
      await openFor([], [encounter(1, 'Ours', { campaignId: 7 }), encounter(2, 'Theirs', { campaignId: 8 }), encounter(3, 'Loose')]);

      expect(ready()).toEqual(['Ours']);
      expect(note()).toEqual([]);
      expect(newLink()).toBe('/encounters/new?campaign=7');
    });

    it('says where the other encounters are when none is ready for the campaign', async () => {
      await openFor([], [encounter(3, 'Loose')]);

      expect(ready()).toEqual([]);
      expect(note()).toEqual([
        'No encounter is ready for this campaign. To add one you have already, open it from Encounters and choose this campaign.',
      ]);
      expect(document.querySelector('.list__link')!.getAttribute('href')).toBe('/encounters');
    });
  });
});
