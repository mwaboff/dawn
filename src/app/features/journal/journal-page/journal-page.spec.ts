import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, RouterLink, provideRouter, withComponentInputBinding, withRouterConfig } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { unsavedChangesGuard } from '../../../core/guards/unsaved-changes.guard';
import { comingFrom } from '../../../shared/components/journal/journal-link/journal-origin';
import { JournalIndex, JournalStatus } from '../../../shared/models/journal-api.model';
import { JournalService } from '../../../shared/services/journal.service';
import { journalEntry, journalIndex, journalPage } from '../../../shared/testing/journal-samples';
import { JournalPage } from './journal-page';

@Component({ imports: [RouterLink], template: '<a routerLink="/campaign/7/journal" [state]="state">Open the Journal</a>' })
class SheetStub {
  readonly state = comingFrom('Sheet');
}

@Component({ template: 'The campaign' })
class CampaignStub {}

const refuse = (status: number) => () => throwError(() => new HttpErrorResponse({ status }));

describe('JournalPage', () => {
  let harness: RouterTestingHarness;
  let location: Location;
  let index: JournalIndex;
  let status: JournalStatus;
  const journal = {
    getStatus: vi.fn(() => of(status)),
    getIndex: vi.fn(() => of(index)),
    getTable: vi.fn(() => of({ lines: [] })),
    getGmIndex: vi.fn(() => of(index)),
    getPage: vi.fn((_: number, id: string) => of(journalPage(id, { title: id }))),
    getGmPage: vi.fn((_: number, id: string) => of(journalPage(id, { title: id }))),
    markSeen: vi.fn(() => of(undefined)),
    search: vi.fn(() => of([{ pageId: 'Silas', kind: 'PERSON', title: 'Silas', snippet: 'The traitor' }])),
    pictureUrl: () => '',
  };

  const page = () => harness.fixture.nativeElement as HTMLElement;
  const title = () => page().querySelector('h1')?.textContent;
  const back = () => page().querySelector<HTMLButtonElement>('.back')!;
  const main = () => page().querySelector('.main')!;

  /** A move in the history arrives a little later, as in a browser. */
  async function settle(): Promise<void> {
    for (let turn = 0; turn < 4; turn++) {
      await new Promise(resolve => setTimeout(resolve));
      await harness.fixture.whenStable();
    }
  }

  async function press(text: string): Promise<void> {
    const found = Array.from(page().querySelectorAll<HTMLElement>('a, button')).find(element => element.textContent!.includes(text));
    if (!found) throw new Error(`Nothing to press: ${text}`);
    found.click();
    await settle();
  }

  async function browser(steps: number): Promise<void> {
    location.historyGo(steps);
    await settle();
  }

  async function open(url: string): Promise<void> {
    await harness.navigateByUrl(url);
    await settle();
  }

  beforeEach(async () => {
    index = journalIndex([journalEntry('Silas'), journalEntry('Inn', { kind: 'PLACE' })].map(entry => ({ ...entry, title: entry.id })));
    status = { role: 'PLAYER', revision: 'r1', hasNews: false };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'character/12', component: SheetStub },
          { path: 'campaign/:id/journal', component: JournalPage, canDeactivate: [unsavedChangesGuard] },
          { path: 'campaign/:id', component: CampaignStub },
        ], withComponentInputBinding(), withRouterConfig({ canceledNavigationResolution: 'computed' })),
        { provide: JournalService, useValue: journal },
      ],
    });
    TestBed.inject(Router).setUpLocationChangeListener();
    location = TestBed.inject(Location);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => {
    harness.fixture.destroy();
    vi.clearAllMocks();
  });

  it('has an address for a section and for a page, which the browser goes back through', async () => {
    await open('/campaign/7/journal');
    await press('People');
    expect(location.path()).toBe('/campaign/7/journal?section=people');
    await press('Silas');
    expect(location.path()).toBe('/campaign/7/journal?page=Silas');

    await browser(-1);
    expect(title()).toBe('People');
    await browser(-1);
    expect(title()).toBe('Journal');
    await browser(2);
    expect(title()).toBe('Silas');
    expect(back().textContent).toContain('People');
  });

  it('finds the place on a page again with the browser\'s Back', async () => {
    await open('/campaign/7/journal');
    main().scrollTop = 120;
    await press('People');
    await browser(-1);

    expect(main().scrollTop).toBe(120);
  });

  it('closes the sheet of a pin with the browser\'s Back before it leaves the map, also where that is the first place', async () => {
    index = journalIndex([{ ...journalEntry('Harbor', { kind: 'MAP' }), title: 'Harbor' }]);
    journal.getPage.mockImplementation((_, id) => of(journalPage(id, {
      title: id, kind: 'MAP', picture: { id: 'pic', title: '', width: 400, height: 400 }, pins: [{ id: 'well', x: .5, y: .5, label: 'Old well', sign: 'STAR', forYou: false }],
    })));
    const card = () => document.querySelector('app-journal-pin-card');
    const openPin = async () => {
      page().querySelector<HTMLElement>('[data-pin="well"]')!.click();
      await settle();
      expect(card()).not.toBeNull();
    };
    await open('/campaign/7');
    await open('/campaign/7/journal?page=Harbor');
    await openPin();
    await browser(-1);
    expect(card()).toBeNull();
    expect(location.path()).toBe('/campaign/7/journal?page=Harbor');
    await browser(-1);
    expect(location.path()).toBe('/campaign/7');

    // A link is no accident.
    await open('/campaign/7/journal?page=Harbor');
    await openPin();
    await open('/campaign/7');
    expect(location.path()).toBe('/campaign/7');

    await open('/campaign/7/journal');
    await press('Maps');
    await press('Harbor');
    await openPin();
    await browser(-1);
    expect(card()).toBeNull();
    expect(location.path()).toBe('/campaign/7/journal?page=Harbor');
    await browser(-1);
    expect(title()).toBe('Maps');
  });

  it('goes back in the history with its own Back, so that the way is not in there twice', async () => {
    await open('/character/12');
    await press('Open the Journal');
    await press('People');
    await press('Silas');
    back().click();
    await settle();
    expect(location.path()).toBe('/campaign/7/journal?section=people');
    back().click();
    await settle();
    expect(back().textContent).toContain('Sheet');

    await browser(-1);
    expect(location.path()).toBe('/character/12');
  });

  it('leads back to the sheet from the middle of the way', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(900);
    await open('/character/12');
    await press('Open the Journal');
    await press('People');
    await press('Silas');
    await press('Sheet');
    vi.restoreAllMocks();

    expect(location.path()).toBe('/character/12');
    await browser(1);
    expect(location.path()).toBe('/campaign/7/journal');
  });

  it('opens at the address, and then leads back to the start and to the campaign', async () => {
    await open('/campaign/7/journal?page=Silas');
    expect(title()).toBe('Silas');

    back().click();
    await settle();
    expect(location.path()).toBe('/campaign/7/journal');
    expect(back().textContent).toContain('Campaign');
    back().click();
    await settle();
    expect(location.path()).toBe('/campaign/7');
  });

  it('keeps no title in the history', async () => {
    index = journalIndex([journalEntry('k3', { title: 'The traitor' })]);
    await open('/campaign/7/journal');
    await press('People');
    await press('The traitor');

    expect(JSON.stringify(location.getState())).toContain('k3');
    expect(JSON.stringify(location.getState())).not.toContain('traitor');
  });

  it('is back at the hits with the browser\'s Back, and keeps the words out of the address and the history', async () => {
    const pushed = vi.spyOn(window.history, 'pushState');
    const replaced = vi.spyOn(window.history, 'replaceState');
    await open('/campaign/7/journal');
    page().querySelector<HTMLButtonElement>('[aria-label="Search"]')!.click();
    await settle();
    const field = page().querySelector<HTMLInputElement>('input[type="search"]')!;
    field.value = 'traitor';
    field.dispatchEvent(new Event('input'));
    await vi.waitFor(() => expect(page().querySelector('.hit')).not.toBeNull());
    await press('Silas');
    expect(location.path()).toBe('/campaign/7/journal?page=Silas');
    expect(back().textContent).toContain('Search');

    await browser(-1);
    expect(page().querySelector('.hit')).not.toBeNull();
    await browser(1);
    back().click();
    await settle();
    expect(page().querySelector('.hit')).not.toBeNull();
    expect(JSON.stringify([...pushed.mock.calls, ...replaced.mock.calls, location.getState(), location.path()])).not.toContain('traitor');
  });

  it('reads as a GM what the GM has', async () => {
    status = { role: 'GM', revision: 'r1', hasNews: false };
    await open('/campaign/7/journal');

    expect(journal.getGmIndex).toHaveBeenCalledWith(7);
    expect(journal.getIndex).not.toHaveBeenCalled();
  });

  it('says that there is no connection, with a way off the page', async () => {
    journal.getStatus.mockImplementationOnce(refuse(0));
    await open('/campaign/7/journal');

    expect(page().textContent).toContain('No connection. Trying again.');
    back().click();
    await settle();
    expect(location.path()).toBe('/campaign/7');
  });

  it('tells a stranger no more than that nothing is open to them', async () => {
    journal.getStatus.mockImplementationOnce(refuse(404));
    journal.getIndex.mockImplementationOnce(refuse(404));
    await open('/campaign/7/journal?page=Silas');

    expect(main().textContent!.trim()).toBe('This Journal isn’t open to you any more.');
  });

  it('is back at the start, and not further, when a page goes whose picture fills the screen', async () => {
    const picture = { id: 'p4', title: '', width: 4, height: 3 };
    index = journalIndex([journalEntry('Silas', { title: 'Silas', picture })]);
    journal.getPage.mockImplementationOnce((_, id) => of(journalPage(id, { title: id, picture })));
    await open('/campaign/7/journal');
    await press('People');
    await press('Silas');
    page().querySelector<HTMLElement>('app-journal-picture .open')!.click();
    await settle();
    expect(page().querySelector('[role="dialog"]')).not.toBeNull();

    index = journalIndex([]);
    status = { ...status, revision: 'r2' };
    // Coming back to the page asks at once.
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
    await vi.waitFor(() => expect(location.path()).toBe('/campaign/7/journal'), 3000);
    await settle();

    expect(page().querySelector('[role="dialog"]')).toBeNull();
    expect(page().textContent).toContain('Your GM took this back.');
  });
});
