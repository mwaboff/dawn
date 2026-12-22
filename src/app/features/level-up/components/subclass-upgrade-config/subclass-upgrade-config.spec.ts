import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { SubclassUpgradeConfig } from './subclass-upgrade-config';
import { SubclassPathSelector } from '../../../../shared/components/subclass-path-selector/subclass-path-selector';
import { CardData } from '../../../../shared/components/daggerheart-card/daggerheart-card.model';
import { SubclassService } from '../../../../shared/services/subclass.service';
import { CharacterSheetView } from '../../../character-sheet/models/character-sheet-view.model';
import { AdvancementChoice } from '../../models/level-up-api.model';
import { By } from '@angular/platform-browser';

const card = (id: number, level: string, pathName = 'Troubadour'): CardData => ({
  id, name: `${pathName} ${level}`, description: '', cardType: 'subclass',
  metadata: { subclassPathId: pathName === 'Troubadour' ? 1 : 2, subclassPathName: pathName, level },
});

describe('SubclassUpgradeConfig', () => {
  let fixture: ComponentFixture<SubclassUpgradeConfig>;

  function create(earlierUpgrades: AdvancementChoice[] = []): void {
    fixture = TestBed.createComponent(SubclassUpgradeConfig);
    fixture.componentRef.setInput('characterSheet', {
      subclassCards: [{ id: 100, associatedClassId: 1, subclassPathName: 'Troubadour' }],
    } as CharacterSheetView);
    fixture.componentRef.setInput('earlierUpgrades', earlierUpgrades);
    fixture.detectChanges();
  }

  function selectableIds(): number[] {
    const selector = fixture.debugElement.query(By.directive(SubclassPathSelector)).componentInstance as SubclassPathSelector;
    return selector.cards().filter(c => selector.getCardState(c.id) === 'next').map(c => c.id);
  }

  beforeEach(() => {
    const cards = [
      card(100, 'FOUNDATION'), card(101, 'SPECIALIZATION'), card(102, 'MASTERY'),
      card(200, 'FOUNDATION', 'Wordsmith'),
    ];
    TestBed.configureTestingModule({
      imports: [SubclassUpgradeConfig],
      providers: [{ provide: SubclassService, useValue: { getSubclasses: () => of(cards) } }],
    });
  });

  it('offers only the next card on the owned path', () => {
    create();
    expect(selectableIds()).toEqual([101]);
  });

  it('offers what follows an earlier upgrade from the same level-up', () => {
    create([{ type: 'UPGRADE_SUBCLASS', subclassCardId: 101 }]);
    expect(selectableIds()).toEqual([102]);
  });

  it('offers nothing after mastery', () => {
    create([{ type: 'UPGRADE_SUBCLASS', subclassCardId: 101 }, { type: 'UPGRADE_SUBCLASS', subclassCardId: 102 }]);
    expect(selectableIds()).toEqual([]);
  });

  it('waits for the earlier upgrade to be chosen', () => {
    create([{ type: 'UPGRADE_SUBCLASS' }]);
    expect(fixture.debugElement.query(By.directive(SubclassPathSelector))).toBeNull();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Choose your first upgrade');
  });
});
