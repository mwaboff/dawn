import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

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

  it('is headed like its link in the menu, and has every rules topic', () => {
    expect(element.querySelector('h1')?.textContent).toBe('GM Screen');
    expect(element.querySelectorAll('app-rules-reference .list__topic').length).toBe(26);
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

  it('prints the open rules, or every topic when asked to', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    const reference = element.querySelector('app-rules-reference')!;
    expect(reference.classList).toContain('print-this');

    Array.from(element.querySelectorAll('button')).find(button => button.textContent === 'Print all topics')!.click();
    await fixture.whenStable();

    expect(print).toHaveBeenCalledOnce();
    expect(reference.classList).not.toContain('print-this');
    expect(element.querySelectorAll('.print-this h2').length).toBe(26);

    window.dispatchEvent(new Event('afterprint'));
    fixture.detectChanges();
    expect(element.querySelectorAll('.print-this h2').length).toBe(element.querySelectorAll('app-rules-reference h2').length);
    expect(element.querySelector('.page__all')).toBeNull();
    print.mockRestore();
  });

  it('opens the dice from the header', () => {
    element.querySelector<HTMLElement>('.page__dice')!.click();
    fixture.detectChanges();

    expect(element.querySelector('#dice-roller-menu')).toBeTruthy();
    expect(element.querySelector('.ts-fab')).toBeNull();
  });
});
