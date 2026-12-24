import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { CampaignResponse } from '../../../../../shared/models/campaign-api.model';
import { DomainCardResponse } from '../../../../../shared/models/domain-card-api.model';
import { FeatureActionResponse } from '../../../../../shared/models/feature-action-api.model';
import { action, modify, saved } from '../../../../character-sheet-beta/utils/actions/testing/action-fixtures';
import { CharacterSheetResponse } from '../../../../create-character/models/character-sheet-api.model';
import { CampaignLive } from '../../campaign-live.service';
import { GmScreenContext } from '../../gm-screen-context.service';
import { PartySheets } from '../../party-sheets.service';
import { PressedCharacter, SheetViewerPanel } from './sheet-viewer-panel';

const BASE_URL = 'http://localhost:8080/api/dh/character-sheets';
const BRENNA_URL = `${BASE_URL}/42`;
const MARROW_URL = `${BASE_URL}/43`;

function campaign(): CampaignResponse {
  return {
    id: 7,
    name: 'The Hollow Road',
    creatorId: 1,
    gameMasterIds: [1],
    playerIds: [],
    pendingCharacterSheetIds: [],
    playerCharacterIds: [42],
    playerCharacters: [
      { id: 42, name: 'Brenna', level: 3, ownerId: 2, createdAt: '', lastModifiedAt: '' },
    ],
    nonPlayerCharacterIds: [43],
    nonPlayerCharacters: [
      { id: 43, name: 'Old Marrow', level: 1, ownerId: 1, createdAt: '', lastModifiedAt: '' },
    ],
    fear: 0,
    isEnded: false,
    createdAt: '',
    lastModifiedAt: '',
  };
}

function sheet(id = 42, name = 'Brenna'): CharacterSheetResponse {
  return {
    id,
    name,
    level: 3,
    evasion: 11,
    armorMax: 6,
    armorMarked: 1,
    majorDamageThreshold: 8,
    severeDamageThreshold: 16,
    agilityModifier: 2,
    agilityMarked: false,
    strengthModifier: 0,
    strengthMarked: false,
    finesseModifier: 1,
    finesseMarked: false,
    instinctModifier: -1,
    instinctMarked: false,
    presenceModifier: 1,
    presenceMarked: false,
    knowledgeModifier: 0,
    knowledgeMarked: false,
    hitPointMax: 7,
    hitPointMarked: 2,
    stressMax: 6,
    stressMarked: 1,
    hopeMax: 6,
    hopeMarked: 4,
    gold: 3,
    ownerId: 2,
    communityCardIds: [],
    ancestryCardIds: [],
    subclassCardIds: [],
    domainCardIds: [],
    proficiency: 2,
    equippedDomainCardIds: [],
    vaultDomainCardIds: [],
    experienceIds: [],
    createdAt: '',
    lastModifiedAt: '',
  };
}

describe('SheetViewerPanel', () => {
  let fixture: ComponentFixture<SheetViewerPanel>;
  let component: SheetViewerPanel;
  let httpMock: HttpTestingController;
  let party: PartySheets;
  const connection = signal<'live' | 'failing'>('live');

  const rows = () => Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('app-party-row'));
  const textOf = (row: HTMLElement) => row.textContent!.replace(/\s+/g, ' ').trim();
  const lefts = (row: HTMLElement) => Array.from(row.querySelectorAll('.row__left'), left => left.textContent);
  const note = (row: HTMLElement) => row.querySelector('.row__note')!.textContent;

  /** Loads every sheet again, with these changes to Brenna's. */
  function reload(brenna: Partial<CharacterSheetResponse> = {}): void {
    party.loadAll().subscribe();
    httpMock.expectOne(r => r.url === BRENNA_URL).flush({ ...sheet(), ...brenna });
    httpMock.expectOne(r => r.url === MARROW_URL).flush(sheet(43, 'Old Marrow'));
    fixture.detectChanges();
  }

  /** Answers the first load, so each test starts from loaded vitals. */
  const flushAll = () => {
    httpMock.expectOne(r => r.url === BRENNA_URL).flush(sheet());
    httpMock.expectOne(r => r.url === MARROW_URL).flush(sheet(43, 'Old Marrow'));
    fixture.detectChanges();
  };

  beforeEach(() => {
    connection.set('live');
    TestBed.configureTestingModule({
      imports: [SheetViewerPanel],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), GmScreenContext, PartySheets,
        { provide: CampaignLive, useValue: { connection, lastChecked: () => Date.now() - 3_500 } },
      ],
    });
    TestBed.inject(GmScreenContext).setCampaign(campaign());
    party = TestBed.inject(PartySheets);
    party.loadChanged();
    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(SheetViewerPanel);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('groups player characters and NPCs', () => {
    flushAll();
    expect(component.groups().map(g => g.label)).toEqual(['Player characters', 'NPCs']);
    expect(component.groups()[0].members.map(m => m.name)).toEqual(['Brenna']);
  });

  it('shows what is left, and what it takes to hit them, on each row', () => {
    flushAll();
    const [brenna] = rows();

    expect(lefts(brenna)).toEqual(['5 left', '5 left']);
    expect(textOf(brenna)).toContain('2 of 7 marked');
    expect(textOf(brenna)).toContain('Evasion 11');
    expect(textOf(brenna)).toContain('Thresholds 3 / 6');
    expect(textOf(brenna)).toContain('Armor 0 left');
    expect(brenna.classList).not.toContain('is-danger');
  });

  it('counts effects that are on and bonuses that depend on the loadout', () => {
    const add = (target: string, value: number) => modify({ target, operation: 'ADD', value });
    const card = (id: number, only: FeatureActionResponse) => ({
      id, name: `Card ${id}`, associatedDomain: { name: 'Ember' }, features: [{ id, description: 'Invented.', actions: [only] }],
    }) as unknown as DomainCardResponse;
    const effect = action([add('EVASION', 2), add('STRESS_MAX', 1)], { actionType: 'TOGGLE' });
    const oath = action([add('SEVERE_DAMAGE_THRESHOLD', 4)], {
      id: 42, actionType: 'PASSIVE', synergyGate: { domainId: 1, domain: 'Ember', minCount: 2 },
    });
    httpMock.expectOne(r => r.url === BRENNA_URL).flush({
      ...sheet(),
      domainCards: [card(7, effect), card(8, oath)],
      equippedDomainCardIds: [7, 8],
      featureActionStates: [saved({ active: true })],
    });
    httpMock.expectOne(r => r.url === MARROW_URL).flush(sheet(43, 'Old Marrow'));
    fixture.detectChanges();

    const [brenna] = rows();
    expect(lefts(brenna)).toEqual(['5 left', '6 left']);
    expect(textOf(brenna)).toContain('Evasion 13');
    expect(textOf(brenna)).toContain('Thresholds 3 / 10');
  });

  it('marks the last HP and full Stress in words and on the row', () => {
    httpMock.expectOne(r => r.url === BRENNA_URL).flush({ ...sheet(), hitPointMarked: 6 });
    httpMock.expectOne(r => r.url === MARROW_URL).flush({ ...sheet(43, 'Old Marrow'), stressMarked: 6 });
    fixture.detectChanges();
    const [brenna, marrow] = rows();

    expect(lefts(brenna)).toEqual(['Last HP', '5 left']);
    expect(lefts(marrow)).toEqual(['5 left', 'Vulnerable']);
    expect(rows().every(row => row.classList.contains('is-danger'))).toBe(true);
  });

  it('offers nothing to press but the name, and sends it on', () => {
    flushAll();
    const [brenna] = rows();
    const pressed: PressedCharacter[] = [];
    component.pressed.subscribe(character => pressed.push(character));
    const name = brenna.querySelector<HTMLButtonElement>('.row__name')!;

    name.click();

    expect(Array.from(brenna.querySelectorAll('button:not(:disabled)'))).toEqual([name]);
    expect(pressed).toEqual([{ id: 42, origin: name }]);
    fixture.componentRef.setInput('openId', 42);
    fixture.detectChanges();
    expect(name.getAttribute('aria-expanded')).toBe('true');
  });

  it('says what changed, and leaves the rows and the focus where they are', () => {
    flushAll();
    document.body.append(fixture.nativeElement);
    const [brenna, marrow] = rows();
    const name = brenna.querySelector<HTMLButtonElement>('.row__name')!;
    name.focus();
    const hpLeft = brenna.querySelector<HTMLElement>('.row__left')!;
    const flash = (hpLeft.animate = vi.fn());
    expect(note(brenna)).toBe('');

    reload({ hitPointMarked: 5 });

    expect(note(brenna)).toBe('HP 2 left, was 5');
    expect(note(marrow)).toBe('');
    expect(flash).toHaveBeenCalledOnce();
    expect(rows()[0]).toBe(brenna);
    expect(document.activeElement).toBe(name);
    fixture.nativeElement.remove();
  });

  it('keeps the old numbers when a refresh fails, and says how old they are until one works', () => {
    flushAll();
    party.loadAll().subscribe();
    httpMock.expectOne(r => r.url === BRENNA_URL).flush('boom', { status: 500, statusText: 'Server Error' });
    httpMock.expectOne(r => r.url === MARROW_URL).flush(sheet(43, 'Old Marrow'));
    fixture.detectChanges();
    const [brenna, marrow] = rows();

    expect(lefts(brenna)).toEqual(['5 left', '5 left']);
    expect(note(brenna)).toMatch(/^Couldn't refresh, \d+ s old$/);
    expect(brenna.classList).toContain('is-old');
    expect(note(marrow)).toBe('');

    reload();
    expect(note(brenna)).toBe('');
    expect(brenna.classList).not.toContain('is-old');
  });

  it('says that every row is old while the campaign cannot be checked', () => {
    flushAll();

    connection.set('failing');
    fixture.detectChanges();

    expect(rows().map(note)).toEqual(['Not updating, 3 s old', 'Not updating, 3 s old']);
  });

  it('says which sheet has never loaded and leaves the rest usable', () => {
    httpMock.expectOne(r => r.url === BRENNA_URL).flush('boom', { status: 500, statusText: 'Server Error' });
    httpMock.expectOne(r => r.url === MARROW_URL).flush(sheet(43, 'Old Marrow'));
    fixture.detectChanges();
    const [brenna, marrow] = rows();

    expect(textOf(brenna)).toContain("Couldn't load this sheet. Trying again.");
    expect(note(brenna)).toBe('');
    expect(lefts(marrow)).toEqual(['5 left', '5 left']);
  });

  it('shows thresholds as unknown, not a made-up 0, for a restricted equipped armor', () => {
    httpMock.expectOne(r => r.url === BRENNA_URL).flush({
      ...sheet(),
      inventoryArmors: [{
        id: 200, armorId: 20, equipped: true,
        armor: { id: 20, name: 'ignored', restricted: true, expansionName: 'Hope & Fear' },
      }],
    });
    httpMock.expectOne(r => r.url === MARROW_URL).flush(sheet(43, 'Old Marrow'));
    fixture.detectChanges();

    expect(textOf(rows()[0])).toContain('Thresholds unknown');
  });

  it('tells the GM when the campaign has no characters', () => {
    flushAll();
    TestBed.inject(GmScreenContext).setCampaign({
      ...campaign(),
      playerCharacters: [],
      nonPlayerCharacters: [],
    });
    fixture.detectChanges();

    expect(component.hasMembers()).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('No characters have joined');
  });
});
