import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../core/services/auth.service';
import { AdversaryService } from '../../services/adversary.service';
import { EncounterRunAdversaryResponse, EncounterRunResponse } from '../../models/encounter-run-api.model';
import { buildRun, buildRunAdversary, buildStatBlock } from '../../testing/build-fight';
import { AdversaryData } from '../adversary-card/adversary-card.model';
import { EncounterRunView } from './encounter-run-view';

const API = 'http://localhost:8080/api/dh';
const run = `${API}/encounter-runs/5`;
const wolf = buildStatBlock({ id: 10, name: 'Wolf' });
const row = (id: number) => buildRunAdversary({ id, adversary: wolf, displayOrder: id });
const fight = (...adversaries: EncounterRunAdversaryResponse[]): EncounterRunResponse => buildRun({ adversaries, partySize: 4 });
const bestiary: AdversaryData[] = [{ id: 10, name: 'Wolf', tier: 2, adversaryType: 'STANDARD', difficulty: 12, hitPointMax: 3, stressMax: 2 } as AdversaryData];

describe('adding and removing in the fight', () => {
  let fixture: ComponentFixture<EncounterRunView>;
  let http: HttpTestingController;

  const page = (): HTMLElement => fixture.nativeElement;
  const names = () => [...page().querySelectorAll('.row__name')].map(name => name.textContent!.trim());
  const addButton = () => page().querySelector<HTMLButtonElement>('app-run-foot .foot__action')!;
  const inWindow = <T extends HTMLElement>(selector: string) => document.querySelector<T>(`.popover ${selector}`);
  const question = () => page().querySelector('.remove__question')?.textContent!.replace(/\s+/g, ' ').trim();
  const settle = async () => {
    // Not `whenStable`, which waits for requests that the test has yet to answer.
    fixture.detectChanges();
    await new Promise(resolve => setTimeout(resolve));
    fixture.detectChanges();
  };
  const click = async (element: HTMLElement) => {
    element.focus();
    element.click();
    await settle();
  };
  const ask = () => click(page().querySelector<HTMLElement>('.remove__trigger')!);
  const removeButton = () => page().querySelector<HTMLButtonElement>('.remove .btn--danger')!;

  async function open(...adversaries: EncounterRunAdversaryResponse[]): Promise<void> {
    fixture.detectChanges();
    http.expectOne(run).flush(fight(...adversaries));
    await settle();
  }

  /** The window also asks for the encounter, for its tier. */
  async function openWindow(tier?: number): Promise<void> {
    await click(addButton());
    http.expectOne(`${API}/encounters/1`).flush({ tier });
    await settle();
  }

  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', () => 0);
    TestBed.configureTestingModule({
      imports: [EncounterRunView],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: AdversaryService, useValue: { getAllAdversaries: () => of(bestiary) } },
        { provide: AuthService, useValue: { user: signal({ id: 1 }) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(EncounterRunView);
    fixture.componentRef.setInput('runId', 5);
    document.body.append(page());
  });

  afterEach(() => {
    http.verify();
    fixture.destroy();
    page().remove();
    vi.unstubAllGlobals();
  });

  it('adds from the window, and opens the newest once that is closed', async () => {
    await open(row(1));
    await openWindow(2);
    expect(inWindow('.filters__toggle[aria-pressed="true"]')!.textContent!.trim()).toBe('2');

    await click(inWindow('.row__add')!);
    expect(inWindow('.row__on-the-way')!.textContent).toContain('1 on the way');
    const request = http.expectOne(`${run}/adversaries`);
    expect(request.request.body).toEqual({ adversaryId: 10, count: 1 });
    request.flush(fight(row(1), row(2)));
    await settle();
    expect(inWindow('.row__on-the-way')).toBeNull();

    await click(inWindow('.popover__close')!);
    expect(page().querySelector('[aria-current]')!.textContent!.trim()).toBe('Wolf 2');
    expect(document.activeElement).toBe(addButton());
  });

  it('shows in the window what was not added', async () => {
    await open(row(1));
    await openWindow();

    await click(inWindow('.row__add')!);
    http.expectOne(`${run}/adversaries`).flush('no', { status: 500, statusText: 'Refused' });
    http.expectOne(run).flush(fight(row(1)));
    await settle();

    expect(inWindow('.save-problem__message')!.textContent).toBe('Wolf was not added.');
    expect(page().querySelector('.run-view__messages .save-problem__message')).toBeNull();
  });

  it('asks once before it removes, and says which numbers move', async () => {
    await open(row(1), row(2), row(3));

    await ask();
    expect(question()).toBe("Remove Wolf 1? Wolf 2 and 3 then become 1 and 2. This can't be taken back.");
    await click(page().querySelector<HTMLElement>('.remove .btn--secondary')!);
    expect(question()).toBeUndefined();
    expect(document.activeElement).toBe(page().querySelector('.remove__trigger'));

    await ask();
    await click(removeButton());
    await click(removeButton());
    expect(removeButton().textContent!.trim()).toBe('Removing…');
    http.expectOne(`${run}/adversaries/1`).flush(fight(row(2), row(3)));
    await settle();

    expect(names()).toEqual(['Wolf 1', 'Wolf 2']);
    expect(question()).toBeUndefined();
  });

  it('says that nothing is left once the last one is gone, and keeps the focus in the fight', async () => {
    await open(row(1));

    await ask();
    await click(removeButton());
    http.expectOne(`${run}/adversaries/1`).flush(fight());
    await settle();

    expect(page().textContent).toContain('No adversaries in this fight.');
    expect(document.activeElement).toBe(addButton());
  });
});
