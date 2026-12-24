import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { GmScreen } from './gm-screen';

describe('GmScreen', () => {
  let fixture: ComponentFixture<GmScreen>;
  let element: HTMLElement;

  beforeEach(() => {
    localStorage.clear();
    fixture = TestBed.createComponent(GmScreen);
    element = fixture.nativeElement;
    document.body.append(element);
    fixture.detectChanges();
  });

  it('is the rules reference', () => {
    expect(element.querySelector('h1')?.textContent).toBe('Rules reference');
    expect(element.querySelectorAll('app-rules-reference .list__topic').length).toBe(25);
  });

  it('goes to the search with "/"', () => {
    const press = new KeyboardEvent('keydown', { key: '/', cancelable: true });
    document.dispatchEvent(press);

    expect(press.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(element.querySelector('input[type="search"]'));
  });

  it('clears the search on Escape while the dice are open, and closes them on the next', () => {
    const search = element.querySelector<HTMLInputElement>('input[type="search"]')!;
    const escape = () => {
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      fixture.detectChanges();
    };
    element.querySelector<HTMLElement>('.page__dice')!.click();
    search.focus();
    search.value = 'hidden';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    escape();
    expect(element.querySelectorAll('.result').length).toBe(0);
    expect(element.querySelector('#dice-roller-menu')).toBeTruthy();
    escape();
    expect(element.querySelector('#dice-roller-menu')).toBeNull();
  });

  it('opens the dice from the header', () => {
    element.querySelector<HTMLElement>('.page__dice')!.click();
    fixture.detectChanges();

    expect(element.querySelector('#dice-roller-menu')).toBeTruthy();
    expect(element.querySelector('.ts-fab')).toBeNull();
  });
});
