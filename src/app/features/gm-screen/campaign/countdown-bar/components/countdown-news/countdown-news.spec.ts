import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CampaignCountdowns, CountdownNotice } from '../../../campaign-countdowns.service';
import { CountdownNews } from './countdown-news';

const notice = (id: number, text: string): CountdownNotice => ({ id, text, undoable: true });

describe('CountdownNews', () => {
  let fixture: ComponentFixture<CountdownNews>;
  let element: HTMLElement;
  const notices = signal<readonly CountdownNotice[]>([]);
  const lastSeen = vi.fn();

  function show(...all: CountdownNotice[]): void {
    notices.set(all);
    fixture.detectChanges();
  }
  const read = () => element.querySelector('[role="status"]')?.textContent?.trim();
  const others = () => element.querySelector('.news__others')?.textContent;
  function ok(): void {
    element.querySelector<HTMLButtonElement>('.news__ok')!.click();
    fixture.detectChanges();
  }

  beforeEach(() => {
    lastSeen.mockReset();
    notices.set([]);
    const tracker = { notices, dismissNotice: (id: number) => notices.update(all => all.filter(each => each.id !== id)) };
    TestBed.configureTestingModule({ imports: [CountdownNews], providers: [{ provide: CampaignCountdowns, useValue: tracker }] });
    fixture = TestBed.createComponent(CountdownNews);
    fixture.componentInstance.lastSeen.subscribe(lastSeen);
    element = fixture.nativeElement;
    fixture.detectChanges();
  });

  it('has its place before there is anything to say, so that a screen reader reads it out', () => {
    expect(read()).toBe('');
    expect(element.querySelector('button')).toBeNull();
  });

  it('shows the message until the GM has seen it', () => {
    show(notice(3, 'Ritual reached 0.'));
    expect(read()).toBe('Ritual reached 0.');
    expect(others()).toBeUndefined();

    ok();
    expect(read()).toBe('');
    expect(lastSeen).toHaveBeenCalledExactlyOnceWith(3);
  });

  it('shows the whole of a long text when it is pressed, and the next one short again', () => {
    show(notice(4, 'Fog reached 0. '.repeat(40)), notice(3, 'Ritual reached 0.'));
    const text = () => element.querySelector<HTMLButtonElement>('.news__text')!;
    expect(text().getAttribute('aria-expanded')).toBe('false');

    text().click();
    fixture.detectChanges();
    expect(text().getAttribute('aria-expanded')).toBe('true');
    ok();
    expect(text().getAttribute('aria-expanded')).toBe('false');
  });

  it('loses none when several reach zero', () => {
    show(notice(4, 'Fog reached 0.'), notice(3, 'Ritual reached 0.'));
    expect(others()).toBe('1 more');

    ok();
    expect(read()).toBe('Ritual reached 0.');
    expect(lastSeen).not.toHaveBeenCalled();
  });
});
