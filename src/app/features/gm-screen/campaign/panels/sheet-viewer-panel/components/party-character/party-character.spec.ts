import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DiceRollerService } from '../../../../../../../core/services/dice-roller.service';
import { CampaignResponse } from '../../../../../../../shared/models/campaign-api.model';
import { saved, studyChoice } from '../../../../../../character-sheet-beta/utils/actions/testing/action-fixtures';
import { CampaignLive } from '../../../../campaign-live.service';
import { GmScreenContext } from '../../../../gm-screen-context.service';
import { PartySheets } from '../../../../party-sheets.service';
import { EscapeStack } from '../../../../../../../shared/services/escape-stack.service';
import { PartyCharacter } from './party-character';
import { ScreenKind, ScreenLayout } from '../../../../../../../shared/services/screen-layout.service';

const SHEET_URL = 'http://localhost:8080/api/dh/character-sheets/42';

function campaign(isMember = true): CampaignResponse {
  const brenna = { id: 42, name: 'Brenna', level: 3, ownerId: 2, createdAt: '', lastModifiedAt: '' };
  return { id: 7, playerCharacters: isMember ? [brenna] : [], nonPlayerCharacters: [] } as unknown as CampaignResponse;
}

const sheet = (extra: object = {}) => ({
  id: 42, name: 'Brenna', level: 3, evasion: 11, hitPointMax: 7, hitPointMarked: 2, stressMax: 6, stressMarked: 1,
  hopeMax: 6, hopeMarked: 4, armorMax: 3, armorMarked: 0, lastModifiedAt: '', ...extra,
});

describe('PartyCharacter', () => {
  let fixture: ComponentFixture<PartyCharacter>;
  let element: HTMLElement;
  let origin: HTMLButtonElement;
  let httpMock: HttpTestingController;
  let party: PartySheets;
  let context: GmScreenContext;
  let closed: number;
  let kind: ScreenKind;

  function open(first: object = sheet()): void {
    party.loadChanged();
    fixture = TestBed.createComponent(PartyCharacter);
    fixture.componentRef.setInput('characterId', 42);
    fixture.componentRef.setInput('origin', origin);
    fixture.componentInstance.closed.subscribe(() => closed++);
    element = fixture.nativeElement;
    document.body.append(element);
    fixture.detectChanges();
    httpMock.expectOne(r => r.url === SHEET_URL).flush(first);
    fixture.detectChanges();
  }

  const text = () => element.textContent!.replace(/\s+/g, ' ');
  const escape = () => new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });

  beforeEach(() => {
    closed = 0;
    kind = 'desktop';
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]), GmScreenContext, PartySheets,
        { provide: CampaignLive, useValue: { connection: signal('live'), lastChecked: () => Date.now() } },
        { provide: ScreenLayout, useValue: { kind: () => kind, isPhone: () => kind === 'phone' } },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    party = TestBed.inject(PartySheets);
    context = TestBed.inject(GmScreenContext);
    context.campaign.set(campaign());
    origin = document.createElement('button');
    document.body.append(origin);
  });

  afterEach(() => {
    element.remove();
    origin.remove();
    httpMock.verify();
    vi.restoreAllMocks();
  });

  it('shows the character, with the focus inside', async () => {
    open();
    await fixture.whenStable();

    expect(element.querySelector('h2')?.textContent).toBe('Brenna');
    expect(text()).toContain('HP 5 left, 2 of 7 marked');
    expect(text()).toContain('Hope4 of 6');
    expect(element.querySelector('app-party-member-detail')).toBeTruthy();
    expect(document.activeElement?.textContent).toBe('Close');
    expect(element.querySelectorAll('button:not(:disabled)')).toHaveLength(1);
  });

  it('links to the full sheet, in a new tab so the GM screen stays', () => {
    open();
    const link = element.querySelector('a')!;

    expect(link.getAttribute('href')).toBe('/character/42');
    expect(link.target).toBe('_blank');
  });

  it.each<[string, ScreenKind, boolean]>([
    ['on a phone, where it covers the screen', 'phone', true],
    ['on a tablet held upright, where it covers the screen', 'upright', true],
    ['on a tablet on its side, beside the party', 'sideways', false],
    ['on a desktop, beside the party', 'desktop', false],
  ])('%s, holds the focus and closes the dice only if it covers them', (_, screen, coversAll) => {
    kind = screen;
    const dice = TestBed.inject(DiceRollerService);
    dice.isOpen.set(true);
    open();

    expect(element.querySelector('[role="dialog"]')!.getAttribute('aria-modal')).toBe(String(coversAll));
    expect(element.querySelectorAll('.cdk-focus-trap-anchor[tabindex="0"]')).toHaveLength(coversAll ? 2 : 0);
    expect(dice.isOpen()).toBe(!coversAll);
  });

  it('keeps up with new numbers', () => {
    open();

    party.loadAll().subscribe();
    httpMock.expectOne(r => r.url === SHEET_URL).flush(sheet({ hitPointMarked: 7 }));
    fixture.detectChanges();

    expect(text()).toContain('HP No HP left, 7 of 7 marked');
  });

  it('lists Experiences in the sheet’s order, raised by the one chosen on a card', () => {
    open(sheet({
      experiences: [{ id: 12, description: 'Night Watch', modifier: 3 }, { id: 11, description: 'Sailor', modifier: 2 }],
      domainCards: [{ id: 7, name: 'Card 7', associatedDomain: { name: 'Ember' }, features: [{ id: 7, description: 'Invented.', actions: [studyChoice] }] }],
      vaultDomainCardIds: [7],
      featureActionStates: [saved({ chosenOptions: ['deep'], experienceIds: [12] })],
    }));

    expect(element.querySelector('.gm-panel__list')!.textContent).toMatch(/Sailor \(\+2\).*Night Watch \(\+6\)/);
  });

  it.each([
    ['Escape', () => document.body.dispatchEvent(escape())],
    ['"Close"', () => element.querySelector<HTMLButtonElement>('.character__close')!.click()],
  ])('closes with %s and gives the focus back to the name', (_, close) => {
    open();

    close();

    expect(closed).toBe(1);
    expect(document.activeElement).toBe(origin);
  });

  it('leaves an Escape that something in front of it has taken', () => {
    open();
    const event = escape();
    event.preventDefault();

    document.body.dispatchEvent(event);

    expect(closed).toBe(0);
  });

  it('closes before what was opened before it', () => {
    const earlier = vi.fn();
    TestBed.inject(EscapeStack).add(earlier);
    open();

    document.body.dispatchEvent(escape());

    expect([closed, earlier.mock.calls.length]).toEqual([1, 0]);
  });

  it('says so when the character leaves the campaign', () => {
    open();

    context.campaign.set(campaign(false));
    fixture.detectChanges();

    expect(text()).toContain('Brenna is no longer in this campaign.');
  });
});
