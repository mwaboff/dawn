import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MulticlassConfig } from './multiclass-config';
import { CardData } from '../../../../shared/components/daggerheart-card/daggerheart-card.model';
import { SubclassService } from '../../../../shared/services/subclass.service';
import { SubclassPathService } from '../../../../shared/services/subclass-path.service';
import { CharacterSheetView } from '../../../character-sheet/models/character-sheet-view.model';
import { AdvancementChoice, LevelUpOptionsResponse } from '../../models/level-up-api.model';
import { storeSheetLayout } from '../../../../shared/testing/sheet-layout.stub';

const path = (id: number, classId: number, domains: { id: number; name: string }[]): CardData => ({
  id, name: `Path ${id}`, description: '', cardType: 'subclassPath',
  metadata: { associatedClassId: classId, associatedDomains: domains },
});
const foundation = (id: number, pathId: number, className: string): CardData => ({
  id, name: `Foundation ${id}`, description: '', cardType: 'subclass',
  metadata: { subclassPathId: pathId, level: 'FOUNDATION', associatedClassName: className },
});

const PATHS = [
  path(10, 1, [{ id: 1, name: 'Blade' }, { id: 2, name: 'Bone' }]),
  path(20, 2, [{ id: 3, name: 'Sage' }, { id: 4, name: 'Arcana' }]),
  path(30, 3, [{ id: 1, name: 'Blade' }, { id: 5, name: 'Valor' }]),
  path(40, 4, [{ id: 1, name: 'Blade' }, { id: 2, name: 'Bone' }]),
];
const CARDS: Record<number, CardData[]> = {
  2: [foundation(200, 20, 'Druid')],
  3: [foundation(300, 30, 'Guardian')],
  4: [foundation(400, 40, 'Homebrew')],
};

describe('MulticlassConfig', () => {
  let fixture: ComponentFixture<MulticlassConfig>;
  let el: HTMLElement;
  let emitted: AdvancementChoice[];
  const pathService = { getSubclassPaths: vi.fn() };

  function create(initialChoice?: AdvancementChoice): void {
    fixture = TestBed.createComponent(MulticlassConfig);
    fixture.componentRef.setInput('characterSheet', { subclassCards: [{ id: 100, associatedClassId: 1 }] } as CharacterSheetView);
    fixture.componentRef.setInput('levelUpOptions', { nextLevel: 5, accessibleDomainIds: [1, 2] } as LevelUpOptionsResponse);
    fixture.componentRef.setInput('initialChoice', initialChoice);
    emitted = [];
    fixture.componentInstance.choiceChanged.subscribe(c => emitted.push(c));
    fixture.detectChanges();
    el = fixture.nativeElement as HTMLElement;
  }

  function select(card: CardData): void {
    fixture.componentInstance.onCardSelected(card);
    fixture.detectChanges();
  }

  beforeEach(() => {
    localStorage.clear();
    pathService.getSubclassPaths.mockReturnValue(of(PATHS));
    TestBed.configureTestingModule({
      imports: [MulticlassConfig],
      providers: [
        { provide: SubclassPathService, useValue: pathService },
        { provide: SubclassService, useValue: { getSubclasses: (id: number) => of(CARDS[id] ?? []) } },
      ],
    });
  });

  it('asks for a domain when the class offers two new ones', () => {
    create();
    select(CARDS[2][0]);

    expect(el.querySelectorAll('.domain-option').length).toBe(2);
    expect(emitted.at(-1)).toEqual({ type: 'MULTICLASS', subclassCardId: 200, multiclassDomainId: undefined });
  });

  it('emits the chosen domain', () => {
    create();
    select(CARDS[2][0]);

    (el.querySelectorAll('.domain-option input')[1] as HTMLInputElement).click();

    expect(emitted.at(-1)).toEqual({ type: 'MULTICLASS', subclassCardId: 200, multiclassDomainId: 4 });
  });

  it('chooses the domain itself when only one is new to the character', () => {
    create();
    select(CARDS[3][0]);

    expect(emitted.at(-1)?.multiclassDomainId).toBe(5);
    expect(el.querySelector('.domain-choice')?.textContent).toContain('Your new domain is Valor');
  });

  it('forgets the domain when switching to a class without it', () => {
    create({ type: 'MULTICLASS', subclassCardId: 200, multiclassDomainId: 4 });
    select(CARDS[4][0]);

    expect(emitted.at(-1)?.multiclassDomainId).toBeUndefined();
    expect(el.querySelector('.domain-choice')?.textContent).toContain('Choose another class');
  });

  it('states the level limit for the new domain', () => {
    create();
    select(CARDS[2][0]);

    expect(el.querySelector('.domain-choice__note')?.textContent).toContain('level 3 right now');
  });

  it('restores an earlier choice', () => {
    create({ type: 'MULTICLASS', subclassCardId: 200, multiclassDomainId: 4 });

    expect((el.querySelectorAll('.domain-option input')[1] as HTMLInputElement).checked).toBe(true);
  });

  it('shows an error when the classes fail to load', () => {
    pathService.getSubclassPaths.mockReturnValue(throwError(() => new Error('down')));
    create();

    expect(el.querySelector('app-card-error')).toBeTruthy();
  });

  describe('in beta', () => {
    it('states the level limit before a class is chosen, and only once', () => {
      create();
      expect(el.querySelector('.domain-choice__note')?.textContent).toContain('level 3 right now');

      select(CARDS[2][0]);
      expect(el.querySelectorAll('.domain-choice__note').length).toBe(1);
      expect(el.querySelector('.domain-choice .domain-choice__note')).toBeNull();
    });

    it('announces the outcome rather than the whole chooser', () => {
      create();
      const status = el.querySelector('[aria-live="polite"]')!;
      expect(status.textContent).toBe('');

      select(CARDS[2][0]);
      expect(status.textContent).toBe('Choose a domain from Druid');
      (el.querySelectorAll('.domain-option input')[1] as HTMLInputElement).click();
      fixture.detectChanges();

      expect(status.textContent).toBe('Your new domain is Arcana');
      expect(el.querySelector('.domain-choice')?.hasAttribute('aria-live')).toBe(false);
    });
  });

  it('keeps the limit and the announcement inside the chooser in classic', () => {
    storeSheetLayout('classic');
    create();
    expect(el.querySelector('.domain-choice__note')).toBeNull();

    select(CARDS[2][0]);
    expect(el.querySelector('.domain-choice .domain-choice__note')?.textContent).toContain('level 3 right now');
    expect(el.querySelector('.domain-choice')?.getAttribute('aria-live')).toBe('polite');
    expect(el.querySelector('.domain-choice--bar')).toBeNull();
  });
});
