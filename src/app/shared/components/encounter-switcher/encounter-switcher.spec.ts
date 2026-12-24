import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { AuthService } from '../../../core/services/auth.service';
import { EncounterResponse } from '../../models/encounter-api.model';
import { EncounterRunResponse } from '../../models/encounter-run-api.model';
import { EncounterSwitcher } from './encounter-switcher';
import { FightList } from './fight-list';

const API = 'http://localhost:8080/api/dh';
const RUNS = `${API}/encounter-runs`;
const ENCOUNTERS = `${API}/encounters?page=0&size=100&creatorId=1`;

@Component({
  template: `
    <app-encounter-switcher [runId]="runId()" [editPath]="editPath" newPath="/encounters/new" (opened)="runId.set($event.id)" />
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
    id, name, adversaries: [{}], suggestedBattlePoints: 14, spentBattlePoints: 9, lowestTier: 1, highestTier: 2, lastModifiedAt: '2026-01-01', ...overrides,
  } as EncounterResponse;
}

/** Fight 1 is of encounter 10, fight 2 of encounter 20, and so on. */
function run(id: number, encounterName: string, overrides: Partial<EncounterRunResponse> = {}): EncounterRunResponse {
  const adversaries = [0, 1].map(order => ({
    id: id * 100 + order, adversaryId: 5, adversary: { id: 5, name: 'Wolf', tier: 1, adversaryType: 'SKULK' }, label: `Wolf ${order}`,
    hitPointsMarked: 0, hitPointMax: 6, stressMarked: 0, stressMax: 3, tokens: 0, isDefeated: false, displayOrder: order,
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
  /** Marks 3 HP on the first adversary. The caller answers. */
  const mark = async (runId: number) => {
    page().querySelectorAll<HTMLButtonElement>('.resource-box')[2].click();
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
    http.verify();
    fixture.destroy();
    page().remove();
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

    it('says what helps to choose', async () => {
      await setUp();
      await openList();

      const status = (name: string) => row(name).querySelector('.row__status')!.textContent;
      expect(status('Ford')).toBe('2 of 2 standing');
      expect(status('Weir')).toBe('9 of 14 points, tier 1–2');
      expect(status('Crows')).toBe('Ended December 22, 2 of 2 standing');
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

    it('shows what it can when one half cannot be loaded, and loads again', async () => {
      await setUp();
      nameButton().click();
      await settle();
      http.expectOne(RUNS).flush([FORD]);
      await refuse(ENCOUNTERS, 500);
      expect(row('Ford')).toBeTruthy();
      expect(document.querySelector('.list__problems')!.textContent).toContain('may be out of date');

      await pressIn('.save-problem__retry');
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

    it('lets a waiting mark reach the fight it was made in, and has it on return', async () => {
      await setUp();
      const save = await mark(1);
      await openList();
      await press('Ford', 'Open');
      await answer(`${RUNS}/2`, FORD);
      expect(page().querySelectorAll('.resource-box--marked')).toHaveLength(0);

      const saved = { ...MILL, adversaries: [{ ...MILL.adversaries[0], hitPointsMarked: 3 }, MILL.adversaries[1]] };
      save.flush(saved);
      await openList([FORD, saved]);
      await press('Mill cellar', 'Open');
      await answer(`${RUNS}/1`, saved);
      expect(page().querySelectorAll('.resource-box--marked')).toHaveLength(3);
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
      await settle();
      await answer(`${RUNS}/7`, run(7, 'Crows'));

      expect(shownName()).toBe('Crows');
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
      expect(row('Tower').textContent).toContain('Restart Tower? This clears its HP, Stress, tokens and notes');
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
});
