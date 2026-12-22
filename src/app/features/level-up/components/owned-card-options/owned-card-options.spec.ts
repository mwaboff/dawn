import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { DomainCardSummary } from '../../../character-sheet/models/character-sheet-view.model';
import { OwnedCardOptions } from './owned-card-options';

const CARDS: DomainCardSummary[] = [
  { id: 1, name: 'Rune Ward', features: [], domainName: 'Arcana', level: 1 },
  { id: 2, name: 'Content Not Available', features: [], restricted: true },
];

describe('OwnedCardOptions', () => {
  let fixture: ComponentFixture<OwnedCardOptions>;
  let el: HTMLElement;

  beforeEach(() => {
    fixture = TestBed.createComponent(OwnedCardOptions);
    fixture.componentRef.setInput('cards', CARDS);
    fixture.componentRef.setInput('prompt', 'Choose one');
    fixture.componentRef.setInput('groupName', 'test');
    fixture.detectChanges();
    el = fixture.nativeElement as HTMLElement;
  });

  it('is a named radio group that emits the chosen card', () => {
    let chosen: DomainCardSummary | undefined;
    fixture.componentInstance.cardChosen.subscribe(card => chosen = card);

    expect(el.querySelector('legend')?.textContent).toBe('Choose one');
    el.querySelector<HTMLInputElement>('input')!.click();
    expect(chosen).toBe(CARDS[0]);
  });

  it('leaves a locked card open unless the choice needs its level', () => {
    const locked = el.querySelectorAll<HTMLInputElement>('input')[1];
    expect(locked.disabled).toBe(false);

    fixture.componentRef.setInput('needsLevel', true);
    fixture.detectChanges();
    expect(locked.disabled).toBe(true);
  });

  it('shows loadout or vault only when told what is in the loadout', () => {
    expect(el.querySelector('.owned-card__place')).toBeNull();

    fixture.componentRef.setInput('loadoutCardIds', [1]);
    fixture.detectChanges();
    expect(Array.from(el.querySelectorAll('.owned-card__place')).map(p => p.textContent)).toEqual(['Loadout', 'Vault']);
  });
});
