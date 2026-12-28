import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { EMPTY, firstValueFrom, switchMap } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../../core/services/auth.service';
import { GmJournalIndex, GmJournalPage, JournalAudience } from '../../../models/journal-api.model';
import { JournalService } from '../../../services/journal.service';
import { clickAgain, clickOnce } from '../../../testing/clicks';
import { FakeJournalServer } from '../../../testing/fake-journal-server';
import { gmJournalPage } from '../../../testing/journal-samples';
import { button, hasButton } from '../../../testing/journal-screen';
import { SaveQueue } from '../../../utils/save-queue';
import { seenOn } from '../audience/describe-sharing';
import { JournalDrafts } from '../journal-drafts.service';
import { PageEditor } from './page-editor';
import { newForm } from './page-form';
import { WritingTools, WrittenPage } from './written-page';

@Component({
  imports: [PageEditor],
  template: `<app-journal-page-editor [campaignId]="7" [written]="written()" [index]="index()" [stored]="stored()" [isWide]="isWide()" (saved)="written().save()" (closed)="closed()" />`,
})
class Host {
  readonly written = signal<WrittenPage>(null!);
  readonly index = signal<GmJournalIndex>(null!);
  readonly stored = signal<GmJournalPage | null>(null);
  readonly isWide = signal(false);
  readonly closed = vi.fn();
}

describe('PageEditor', () => {
  let server: FakeJournalServer;
  let tools: WritingTools;
  let fixture: ComponentFixture<Host>;
  let host: HTMLElement;

  const all = (selector: string) => Array.from(host.querySelectorAll<HTMLElement>(selector));
  const signs = () => all('.who__words').map(element => element.textContent);
  /** The one about something that is not saved yet. */
  const statement = () => host.querySelector('.who__once')!.closest('button')!.getAttribute('aria-label');

  async function press(text: string): Promise<void> {
    button(text).click();
    await fixture.whenStable();
  }

  async function type(selector: string, text: string, at = 0): Promise<void> {
    const box = host.querySelectorAll<HTMLInputElement>(selector)[at];
    box.value = text;
    box.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  async function render(written: (tools: WritingTools) => WrittenPage, stored: GmJournalPage | null = null): Promise<void> {
    fixture = TestBed.createComponent(Host);
    fixture.componentInstance.written.set(written(tools));
    fixture.componentInstance.index.set(await firstValueFrom(server.getGmIndex()));
    fixture.componentInstance.stored.set(stored);
    host = fixture.nativeElement;
    document.body.append(host);
    await fixture.whenStable();
  }

  /** A page with one part for each audience. */
  function pageWith(page: JournalAudience, ...parts: JournalAudience[]): GmJournalPage {
    const stored = gmJournalPage('silas', {
      title: 'Silas', audience: page, parts: parts.map((audience, i) => ({ id: `x${i}`, heading: `Part ${i}`, text: `Text ${i}`, audience })),
    });
    server.pages.set('silas', stored);
    return stored;
  }
  const edit = (page: GmJournalPage) => render(tools => WrittenPage.of(tools, page), page);

  beforeEach(() => {
    localStorage.clear();
    server = new FakeJournalServer();
    server.players = [{ userId: 7, name: 'sam', characterNames: ['Tam Reed'] }, { userId: 8, name: 'kim', characterNames: ['Nim Ashe'] }];
    TestBed.configureTestingModule({ imports: [Host], providers: [provideRouter([]), { provide: AuthService, useValue: { user: signal({ id: 3 }) } }] });
    tools = {
      campaignId: 7, journal: server as unknown as JournalService, drafts: TestBed.inject(JournalDrafts), saves: new SaveQueue(() => EMPTY),
      whileSharing: (_, save$) => save$, shownPage: () => null, onReadersChanged: vi.fn(),
      onSaved: vi.fn(), onOther: vi.fn(), onDeleted: vi.fn(),
    };
  });

  afterEach(() => {
    vi.useRealTimers();
    host.remove();
  });

  describe('who sees a part', () => {
    it('is said as things are, on a page that everyone has', async () => {
      await edit(pageWith({ kind: 'ALL' }, { kind: 'ALL' }, { kind: 'GM' }, { kind: 'SOME', userIds: [7] }));

      expect(signs()).toEqual(['Everyone', 'GM only', 'Tam Reed']);
    });

    it('tells what would stay hidden from what follows a hidden page', async () => {
      await edit(pageWith({ kind: 'GM' }, { kind: 'ALL' }, { kind: 'GM' }));

      expect(signs()).toEqual(['Same as the page', 'Always GM only']);
    });

    it('follows a change from another device while the GM writes', async () => {
      const page = pageWith({ kind: 'GM' }, { kind: 'ALL' });
      await edit(page);
      fixture.componentInstance.stored.set({ ...page, audience: { kind: 'SOME', userIds: [8] } });
      await fixture.whenStable();

      expect(signs()).toEqual(['Nim Ashe']);
    });

    it.each<[string, JournalAudience, string]>([
      ['whoever gets a hidden page', { kind: 'GM' }, 'Same as the page'], ['nobody on a shared page', { kind: 'ALL' }, 'GM only'],
    ])('is %s for a new part', async (_, audience, words) => {
      await edit(pageWith(audience, { kind: 'ALL' }));
      await press('Add a part');

      expect(signs().at(-1)).toBe(words);
      expect(document.activeElement).toBe(all('textarea').at(-1));
    });

    it('is not said while it is not known', async () => {
      const page = pageWith({ kind: 'ALL' }, { kind: 'ALL' });
      await render(tools => WrittenPage.of(tools, page));

      expect(signs()).toEqual([]);
    });
  });

  it('puts the cursor into the name of a new person, and asks for one on saving', async () => {
    await render(tools => WrittenPage.ofNew(tools, newForm('PERSON')));
    expect(document.activeElement).toBe(all('label input')[0]);

    await press('Save');
    expect(host.querySelector('[role=alert]')!.textContent).toBe('The page needs a name.');
    await type('label input', 'Silas');
    expect(host.querySelector('[role=alert]')).toBeNull();
    await press('Save');
    expect([...server.pages.values()]).toMatchObject([{ kind: 'PERSON', title: 'Silas' }]);
  });

  it('deletes a part, and gives it back', async () => {
    await edit(pageWith({ kind: 'GM' }, { kind: 'ALL' }, { kind: 'ALL' }));
    await press('More for Part 0');
    await press('Delete this part');
    expect(host.textContent).toContain('“Part 0” is deleted.');
    expect(document.activeElement).toBe(button('Undo'));

    await press('Undo');
    expect(all('textarea')).toHaveLength(2);
    expect(document.activeElement).toBe(button('More for Part 0'));
  });

  it('moves a part, and keeps the focus on it', async () => {
    await edit(pageWith({ kind: 'GM' }, { kind: 'ALL' }, { kind: 'ALL' }));
    await press('More for Part 0');
    expect(hasButton('Move up')).toBe(false);
    await press('Move down');

    expect(all('.heading').map(element => (element as HTMLInputElement).value)).toEqual(['Part 1', 'Part 0']);
    expect(document.activeElement).toBe(button('More for Part 0'));
  });

  it('closes at once without changes, and asks before it drops any', async () => {
    await edit(pageWith({ kind: 'GM' }, { kind: 'ALL' }));
    const { closed } = fixture.componentInstance;
    await press('Cancel');
    expect(closed).toHaveBeenCalledOnce();

    await type('textarea', 'Changed');
    await press('Cancel');
    await press('Keep writing');
    expect(closed).toHaveBeenCalledOnce();
    await press('Cancel');
    await press('Discard');
    expect(closed).toHaveBeenCalledTimes(2);
    expect(TestBed.inject(JournalDrafts).of(7)).toEqual([]);
  });

  it('asks before the GM\'s own gives way to the version from another device', async () => {
    await edit(pageWith({ kind: 'GM' }, { kind: 'ALL' }));
    await type('textarea', 'Mine');
    server.changeElsewhere('silas', { title: 'Old Silas' });
    await press('Save');
    await press('Load the other version');
    await press('Keep writing');
    expect(tools.onOther).not.toHaveBeenCalled();

    await press('Load the other version');
    await press('Discard');
    expect(tools.onOther).toHaveBeenCalledWith(fixture.componentInstance.written(), server.pageAsSent('silas'));
    expect(fixture.componentInstance.closed).not.toHaveBeenCalled();
  });

  it('says that a save failed, and tries again', async () => {
    await edit(pageWith({ kind: 'GM' }, { kind: 'ALL' }));
    await type('textarea', 'Changed');
    server.next.push(0);
    await press('Save');
    expect(host.querySelector('app-save-problem')!.textContent).toContain('Couldn’t save this page. Your text is still here.');

    await press('Try again');
    expect(server.pages.get('silas')!.parts[0].text).toBe('Changed');
  });

  it('has its row of buttons at the foot of a phone, and at the top beside the list', async () => {
    await edit(pageWith({ kind: 'GM' }, { kind: 'ALL' }));
    expect(host.querySelector('app-journal-page-editor')!.lastElementChild!.tagName).toBe('APP-JOURNAL-TEXTAREA-BAR');

    fixture.componentInstance.isWide.set(true);
    await fixture.whenStable();
    expect(host.querySelector('.scroll')!.firstElementChild!.tagName).toBe('APP-JOURNAL-TEXTAREA-BAR');
  });

  it('begins a person with the name and the sheet of an NPC', async () => {
    server.npcs = [{ sheetId: 44, name: 'Orrin' }];
    await render(tools => WrittenPage.ofNew(tools, newForm('PERSON')));
    await press('Orrin');
    expect(all('label input')[0]).toHaveProperty('value', 'Orrin');
    expect(document.activeElement).toBe(all('textarea')[0]);
    expect(host.querySelector('app-journal-npc-choice')).toBeNull();

    await press('Save');
    expect([...server.pages.values()]).toMatchObject([{ npc: { sheetId: 44 } }]);
  });

  it('shows in the preview who will see each part once it is saved', async () => {
    const page = pageWith({ kind: 'ALL' }, { kind: 'GM' }, { kind: 'ALL' }, { kind: 'ALL' });
    await render(tools => {
      const written = WrittenPage.of(tools, page);
      written.chooseReaders(page.parts[0].id, { kind: 'ALL' });
      written.chooseReaders(page.parts[1].id, { kind: 'GM' });
      written.chooseReaders(page.parts[2].id, { kind: 'SOME', userIds: [7] }, 7);
      return written;
    }, page);
    fixture.componentInstance.isWide.set(true);
    await fixture.whenStable();
    await press('Preview');

    expect(all('.part').map(part => part.className.replace('part', '').trim())).toEqual(['', 'part--hidden', 'part--for-some']);
    expect(signs()).toEqual(['GM only', 'Tam Reed']);
  });

  it('hides selected lines, says so, and takes it back', async () => {
    await edit(pageWith({ kind: 'ALL' }, { kind: 'SOME', userIds: [7] }));
    await type('textarea', 'One\nTwo\nThree');
    const box = all('textarea')[0] as HTMLTextAreaElement;
    box.focus();
    box.setSelectionRange(4, 6);
    await fixture.whenStable();
    clickOnce(button('Hide the selected lines'));
    await fixture.whenStable();
    clickAgain(button('Hide the selected lines'), 'finger');
    await fixture.whenStable();
    expect(signs()).toEqual(['Tam Reed', 'GM only', 'Tam Reed']);
    expect(statement()).toBe('Who sees this part: GM only once you save');
    expect(host.querySelector('[role=status]')!.textContent).toBe('GM only once you save');

    await press('Undo');
    expect((all('textarea')[0] as HTMLTextAreaElement).value).toBe('One\nTwo\nThree');
    expect(signs()).toEqual(['Tam Reed']);
    expect(document.activeElement).toBe(all('textarea')[0]);
  });

  it.each<[string, string, number]>([
    ['between two paragraphs', 'One\n\nTwo', 4], ['with a bullet and no words', 'One\n- \nTwo', 6], ['at the end', 'One\n', 4],
  ])('says so in an empty row, where it hides nothing: %s', async (_, text, at) => {
    const said = 'This row is empty. Put the cursor in the line you want to hide.';
    await edit(pageWith({ kind: 'ALL' }, { kind: 'ALL' }));
    await type('textarea', text);
    const box = all('textarea')[0] as HTMLTextAreaElement;
    box.focus();
    box.setSelectionRange(at, at);
    await fixture.whenStable();
    clickOnce(button('Hide the selected lines'));
    await fixture.whenStable();
    expect(all('[role=status]').map(element => element.textContent)).toEqual([said]);
    expect(signs()).toEqual(['Everyone']);
    expect(box.value).toBe(text);

    box.setSelectionRange(0, 0);
    clickOnce(button('Hide the selected lines'));
    await fixture.whenStable();
    expect(host.textContent).not.toContain(said);
    expect(statement()).toContain('GM only once you save');
  });

  it('says no more that a row is empty once something is written', async () => {
    await edit(pageWith({ kind: 'ALL' }, { kind: 'ALL' }));
    await type('textarea', '');
    all('textarea')[0].focus();
    await fixture.whenStable();
    await press('Hide the selected lines');
    expect(host.textContent).toContain('This row is empty.');

    await type('textarea', 'One');
    expect(host.textContent).not.toContain('This row is empty.');
  });

  it('has the lines out of their part for the very next key, before the screen is drawn again', async () => {
    await edit(pageWith({ kind: 'ALL' }, { kind: 'ALL' }));
    await type('textarea', 'One');
    const box = all('textarea')[0] as HTMLTextAreaElement;
    const typeAtOnce = (letters: string) => {
      box.value += letters;
      box.dispatchEvent(new Event('input'));
    };
    box.focus();
    await fixture.whenStable();
    typeAtOnce('\nTwo');
    box.setSelectionRange(4, 6);
    clickOnce(button('Hide the selected lines'));
    typeAtOnce('!');
    await fixture.whenStable();
    expect(all('textarea').map(area => (area as HTMLTextAreaElement).value)).toEqual(['One!', 'Two']);
  });

  it('says that players still see hidden lines until the server has hidden them', async () => {
    await edit(pageWith({ kind: 'ALL' }, { kind: 'ALL' }));
    all('textarea')[0].focus();
    await fixture.whenStable();
    await press('Hide the selected lines');
    server.next.push(0);
    await press('Save');
    expect(signs()).toEqual(['Not known']);
    expect(host.querySelector('[role=status]')!.textContent).toContain('GM only once you save.');
    expect(hasButton('Undo')).toBe(false);

    await press('Try again');
    expect(server.pages.get('silas')!.parts[0].audience).toEqual({ kind: 'GM' });
    expect(host.textContent).not.toContain('once you save');
  });

  it.each([
    ['a part that is for the GM only', { kind: 'ALL' }, { kind: 'GM' }],
    ['a page that is for the GM only', { kind: 'GM' }, { kind: 'ALL' }],
  ] as const)('keeps lines hidden that were cut out of %s, once that is given to everyone', async (_, page, part) => {
    await edit(pageWith(page, part));
    await type('textarea', 'One\nTwo\nThree');
    const box = all('textarea')[0] as HTMLTextAreaElement;
    box.focus();
    box.setSelectionRange(4, 6);
    await fixture.whenStable();
    await press('Hide the selected lines');
    expect(statement()).toBe(`Who sees this part: ${page.kind === 'GM' ? 'Always GM only' : 'GM only'} once you save`);
    await press('Save');

    const stored = () => server.pages.get('silas')!;
    const share = (type: 'PAGE' | 'PART', id: string) => server.getGmPage(7, 'silas').pipe(
      switchMap(now => server.setAudience(7, { type, id, audience: { kind: 'ALL' }, seen: seenOn(now) })),
    ).subscribe();
    if (page.kind === 'GM') share('PAGE', 'silas');
    else [0, 2].forEach(at => share('PART', stored().parts[at].id));
    expect(stored().audience.kind).toBe('ALL');
    expect(stored().parts.map(({ text, audience }) => [text, audience.kind])).toEqual([['One', 'ALL'], ['Two', 'GM'], ['Three', 'ALL']]);
  });

  it('says that brackets are no link, once nobody is writing there any more', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await edit(pageWith({ kind: 'GM' }, { kind: 'ALL' }));
    const box = all('textarea')[0] as HTMLTextAreaElement;
    box.focus();
    await type('textarea', 'Ask [[Nobody]]');
    expect(all('.warning')).toEqual([]);

    box.blur();
    await vi.advanceTimersByTimeAsync(200);
    await fixture.whenStable();
    expect(all('.warning')).toEqual([]);

    box.focus();
    await vi.advanceTimersByTimeAsync(300);
    await fixture.whenStable();
    expect(all('.warning')).toEqual([]);

    box.blur();
    await vi.advanceTimersByTimeAsync(300);
    await fixture.whenStable();
    expect(all('.warning').map(element => element.textContent)).toEqual(['“[[Nobody]]” isn’t a link: no page has that name.']);
  });

  it('shows how the page reads, and goes back to the text', async () => {
    await edit(pageWith({ kind: 'GM' }, { kind: 'ALL' }));
    expect(hasButton('Preview')).toBe(false);
    fixture.componentInstance.isWide.set(true);
    await fixture.whenStable();
    await type('textarea', '**Changed**');
    await press('Preview');
    expect(host.querySelector('app-journal-page-view strong')!.textContent).toBe('Changed');

    await press('Back to the text');
    expect((all('textarea')[0] as HTMLTextAreaElement).value).toBe('**Changed**');
  });

  it('goes with the browser\'s Back from the preview to the text, and then asks', async () => {
    await edit(pageWith({ kind: 'GM' }, { kind: 'ALL' }));
    fixture.componentInstance.isWide.set(true);
    await fixture.whenStable();
    await type('textarea', 'Changed');
    await press('Preview');
    const goBack = async () => {
      fixture.debugElement.query(By.directive(PageEditor)).componentInstance.goBack();
      await fixture.whenStable();
    };

    await goBack();
    expect((all('textarea')[0] as HTMLTextAreaElement).value).toBe('Changed');
    await goBack();
    expect(hasButton('Keep writing')).toBe(true);
    expect(fixture.componentInstance.closed).not.toHaveBeenCalled();
  });

  it('has the name of a character as the sheet has it', async () => {
    await render(tools => WrittenPage.ofNew(tools, newForm('CHARACTER', { title: 'Tam Reed', sheetId: 12 })));

    expect(host.querySelector('.character')!.textContent).toBe('Tam Reed');
    expect(all('label input')).toHaveLength(1);
  });
});
