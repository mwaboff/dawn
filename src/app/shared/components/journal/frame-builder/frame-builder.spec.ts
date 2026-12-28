import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../../core/services/auth.service';
import { GmJournalPage } from '../../../models/journal-api.model';
import { JournalService } from '../../../services/journal.service';
import { clickAgain, clickOnce, clickTime } from '../../../testing/clicks';
import { fakeJournalLive } from '../../../testing/fake-journal-live';
import { FakeJournalServer } from '../../../testing/fake-journal-server';
import { gmJournalPage } from '../../../testing/journal-samples';
import { LAPTOP, PHONE, button } from '../../../testing/journal-screen';
import { JournalTextarea } from '../markdown/journal-textarea/journal-textarea';
import { JournalLive } from '../journal-live.service';
import { JOURNAL_START, JournalWay } from '../journal-place';
import { JournalCovers, JournalView } from '../journal-view/journal-view';
import { FRAME_STEPS } from './frame-steps';
import { GameTable } from '../table/game-table.service';

@Component({
  imports: [JournalView],
  template: '<app-journal-view [campaignId]="7" [source]="{ role: \'gm\' }" [(way)]="way" (covers)="covers = $event" />',
})
class Host {
  readonly way = signal<JournalWay>(JOURNAL_START);
  covers?: JournalCovers;
}

describe('A campaign frame, step by step', () => {
  const user = signal({ id: 3 });
  let server: FakeJournalServer;
  let fixture: ComponentFixture<Host>;
  let host: HTMLElement;

  const one = <T extends HTMLElement>(selector: string) => host.querySelector<T>(selector);
  const heading = () => one('app-journal-frame-builder h1')?.textContent;
  const madePages = () => [...server.pages.values()].filter(({ kind }) => kind === 'FRAME');

  async function press(name: string): Promise<void> {
    clickOnce(button(name));
    await fixture.whenStable();
  }

  async function type(text: string, at = 0): Promise<void> {
    const box = host.querySelectorAll<HTMLInputElement>('app-journal-frame-question :is(input:not([type=checkbox]), textarea)')[at];
    box.value = text;
    box.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  async function next(times = 1): Promise<void> {
    for (let i = 0; i < times; i++) await press('Next');
  }

  async function render(width = PHONE): Promise<void> {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
    fixture = TestBed.createComponent(Host);
    host = fixture.nativeElement;
    document.body.append(host);
    await fixture.whenStable();
  }

  async function begin(width = PHONE): Promise<void> {
    await render(width);
    await press('New page');
    await press('Campaign frame');
  }

  async function comeBack(): Promise<void> {
    fixture.destroy();
    host.remove();
    await render();
  }

  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(performance, 'now').mockImplementation(clickTime);
    user.set({ id: 3 });
    server = new FakeJournalServer();
    server.pages.set('silas', gmJournalPage('silas', { title: 'Silas' }));
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { user } },
        { provide: JournalService, useValue: server },
        GameTable,
        { provide: JournalLive, useValue: fakeJournalLive() },
      ],
    });
  });

  afterEach(() => {
    host.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([PHONE, LAPTOP])('makes one ordinary page of the answers and opens it, at %i px', async width => {
    await begin(width);
    await type('The Salt Road');
    await type('A road nobody comes back from', 1);
    await next(4);
    await type('A knock at the door');
    await type('She is already dead', 1);
    await next(2);
    await press('Create the frame');

    expect(server.createPage).toHaveBeenCalledTimes(1);
    expect(madePages()).toMatchObject([{
      title: 'The Salt Road',
      audience: { kind: 'GM' },
      parts: [
        { heading: 'What it is about', text: 'A road nobody comes back from', audience: { kind: 'ALL' } },
        { heading: 'First scene', text: 'A knock at the door', audience: { kind: 'GM' } },
        { heading: 'What they aren’t told', text: 'She is already dead', audience: { kind: 'GM' } },
      ],
    }]);
    expect(one('.main h1')!.textContent).toBe('The Salt Road');
    expect(localStorage.length).toBe(0);
  });

  it('asks one question at a time, each of which can be skipped, and has the whole screen of a phone', async () => {
    await begin();
    expect(fixture.componentInstance.covers).toBe('all');
    for (const { question } of FRAME_STEPS) {
      expect(heading()).toBe(question);
      await next();
    }
    expect(one('.count')!.textContent).toBe('7 of 7');
    await press('Create an empty page');

    expect(madePages()).toMatchObject([{ title: 'Campaign frame', parts: [] }]);
  });

  it('goes with the browser\'s Back to the question before, and closes at the first', async () => {
    await begin();
    await next(2);
    const goBack = async () => {
      fixture.debugElement.query(By.directive(JournalView)).componentInstance.closeFront();
      await fixture.whenStable();
    };

    await goBack();
    expect(one('.count')!.textContent).toBe('2 of 7');
    await goBack();
    expect(one('.count')!.textContent).toBe('1 of 7');
    await goBack();
    expect(one('app-journal-frame-builder')).toBeNull();
  });

  it('takes the focus to the question on a phone, and into the box where there is a keyboard', async () => {
    await begin();
    await next();
    expect(document.activeElement).toBe(one('h1'));
    await press('Close');
    fixture.destroy();
    host.remove();
    await begin(LAPTOP);
    expect(document.activeElement).toBe(one('input[type=text]'));
    await next();
    expect(document.activeElement).toBe(one('input[type=checkbox]'));
    await next();
    expect(document.activeElement?.tagName).toBe('TEXTAREA');
  });

  it('takes a double tap for one, also before the page is made', async () => {
    await begin();
    await press('Next');
    clickAgain(button('Next'), 'finger');
    await fixture.whenStable();
    expect(heading()).toBe(FRAME_STEPS[1].question);
    await next(5);
    clickAgain(button('Create an empty page'), 'finger');
    await fixture.whenStable();
    expect(server.createPage).not.toHaveBeenCalled();

    server.next.push('silent');
    await press('Create an empty page');
    await press('Saving');
    expect(server.createPage).toHaveBeenCalledTimes(1);
  });

  it('goes on at the same question with every answer after the tab was closed', async () => {
    await begin();
    await type('The Salt Road');
    await next();
    one<HTMLInputElement>('input[type=checkbox]')!.click();
    await next(3);
    await type('A knock at the door');
    await comeBack();
    expect(one('.journal-notice')!.textContent).toContain('Your campaign frame “The Salt Road” isn’t finished.');
    await press('Continue');

    expect(heading()).toBe('How does it begin?');
    expect(one<HTMLTextAreaElement>('textarea')!.value).toBe('A knock at the door');
    await press('Back');
    await press('Back');
    await press('Back');
    expect(one<HTMLInputElement>('input[type=checkbox]')!.checked).toBe(true);
  });

  it('shows the answers to nobody else on the device', async () => {
    await begin();
    await type('The Salt Road');
    user.set({ id: 4 });
    await comeBack();

    expect(host.textContent).not.toContain('Salt Road');
  });

  it('leaves nothing behind when it is closed without an answer', async () => {
    await begin();
    await next(2);
    await press('Close');

    expect(one('app-journal-frame-builder')).toBeNull();
    expect(one('.journal-notice')).toBeNull();
    expect(localStorage.length).toBe(0);
  });

  it('makes no second frame if the answer to the first request was lost', async () => {
    await begin();
    await type('The Salt Road');
    await type('Salt', 1);
    await next(6);
    server.next.push('lost');
    await press('Create the frame');
    expect(one('app-save-problem')!.textContent).toContain('Couldn’t create the frame. Your answers are still here.');
    await comeBack();
    await press('Continue');
    await press('Create the frame');

    expect(madePages()).toHaveLength(1);
    expect(one('.main h1')!.textContent).toBe('The Salt Road');
  });

  it('goes on in the page editor, which says who can see it, if everyone was given an earlier one meanwhile', async () => {
    await begin();
    await type('The Salt Road');
    await type('Salt', 1);
    await next(6);
    server.next.push('lost');
    await press('Create the frame');
    const page = madePages()[0] as GmJournalPage;
    server.pages.set(page.id, { ...page, audience: { kind: 'ALL' } });
    await press('Back');
    await press('Back');
    await type('A knock');
    await next(2);
    await press('Create the frame');

    expect(server.pages.get(page.id)!.parts).toHaveLength(1);
    expect(one('app-journal-frame-builder')).toBeNull();
    expect(one('app-save-problem')!.textContent).toContain('Not saved: who can see this page has changed.');
    expect(one('app-journal-part-editor button.who')!.textContent).toContain('Everyone');
    await press('Save');
    expect(server.pages.get(page.id)!.parts.map(({ text, audience }) => [text, audience.kind])).toEqual([['Salt', 'ALL'], ['A knock', 'GM']]);
  });

  it('shows at the end who each part is meant for, and lets the GM change it', async () => {
    await begin();
    await type('Salt', 1);
    await next(4);
    await type('A knock');
    await next(2);
    expect(one('app-journal-frame-review')!.textContent).toContain('One page, GM only until you share it.');
    await press('For players, What it is about');
    await press('Always GM only, First scene');
    await press('Create the frame');

    expect((madePages()[0] as GmJournalPage).parts.map(({ audience }) => audience.kind)).toEqual(['GM', 'ALL']);
  });

  it('makes the page as the GM wants it last, also if an earlier one arrived without an answer', async () => {
    await begin();
    await type('Salt', 1);
    await next(4);
    await type('A knock');
    await next(2);
    server.next.push('lost');
    await press('Create the frame');
    await press('For players, What it is about');
    await press('Always GM only, First scene');
    await press('Create the frame');

    expect(madePages()).toHaveLength(1);
    expect(madePages()[0].parts.map(({ audience }) => audience.kind)).toEqual(['GM', 'ALL']);
    expect(one('.main h1')!.textContent).toBe('Campaign frame');
  });

  it('stays without a name if it could not be made, and says so only at the end', async () => {
    await begin();
    await type('Salt', 1);
    await next(6);
    server.next.push(500);
    await press('Create the frame');
    expect(one('app-save-problem')).not.toBeNull();
    await press('Back');
    expect(one('app-save-problem')).toBeNull();
    await press('Close');

    expect(one('.journal-notice')!.textContent).toContain('Your campaign frame isn’t finished.');
  });

  it('brings the line being written into sight when a keyboard comes, not when it moves a little', async () => {
    const view = Object.assign(new EventTarget(), { scale: 1, height: innerHeight, offsetTop: 0 });
    vi.stubGlobal('visualViewport', view);
    const caretLine = vi.spyOn(JournalTextarea.prototype, 'caretLine');
    const raise = async (height: number) => {
      view.height = innerHeight - height;
      view.dispatchEvent(new Event('resize'));
      await fixture.whenStable();
    };
    await begin();
    one('textarea')!.focus();
    await raise(300);
    expect(caretLine).toHaveBeenCalledTimes(1);
    await raise(302);

    expect(caretLine).toHaveBeenCalledTimes(1);
  });

  it('has more than one idea', async () => {
    await begin();
    const idea = () => one('.idea p')!.textContent;
    const first = idea();
    await press('Another idea');
    expect(idea()).not.toBe(first);
    await press('Another idea');
    await press('Another idea');

    expect(idea()).toBe(first);
  });

  it('can be begun from an empty Journal, and again from its section', async () => {
    server.pages.clear();
    await render();
    await press('Build the campaign frame');
    await next(6);
    await press('Create an empty page');
    await press('Back to');
    expect(one('h1')!.textContent).toBe('Campaign frame');
    await press('New');

    expect(heading()).toBe(FRAME_STEPS[0].question);
  });

  it('is edited like any other page afterwards', async () => {
    await begin();
    await next(6);
    await press('Create an empty page');
    await press('Edit');

    expect(one('app-journal-page-editor')).not.toBeNull();
    expect(one('app-journal-frame-builder')).toBeNull();
  });
});
