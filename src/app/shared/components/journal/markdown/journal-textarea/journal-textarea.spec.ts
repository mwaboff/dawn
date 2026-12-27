import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { JournalTextEditing, findPages } from './journal-text-editing';
import { JournalTextarea } from './journal-textarea';
import { JournalTextareaBar } from './journal-textarea-bar';
import { LineRange } from './markdown-edits';

const PAGES = [
  { id: 'a', title: 'Silas' },
  { id: 'b', title: 'Zoë Marr' },
  { id: 'c', title: 'The Bell House' },
  { id: 'd', title: 'Bellamy' },
  ...Array.from({ length: 6 }, (_, i) => ({ id: `x${i}`, title: `Room ${i}` })),
];

@Component({
  imports: [JournalTextarea, JournalTextareaBar],
  providers: [JournalTextEditing],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-journal-textarea-bar hides />
    <app-journal-textarea label="First" [pages]="pages()" [(value)]="first" (hideLines)="hidden.set($event)" />
    <app-journal-textarea label="Second" [(value)]="second" />
  `,
})
class Editor {
  readonly pages = signal(PAGES);
  readonly first = signal('the inn\nburns');
  readonly second = signal('');
  readonly hidden = signal<LineRange | null>(null);
}

describe('the Journal text box and its buttons', () => {
  let fixture: ComponentFixture<Editor>;
  let element: HTMLElement;

  const box = (label: string) => element.querySelector<HTMLTextAreaElement>(`textarea[aria-label="${label}"]`)!;
  const button = (name: string) => element.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!;
  const choices = () => [...element.querySelectorAll('[role="option"]')].map(option => option.textContent?.trim());

  async function select(label: string, start: number, end = start): Promise<void> {
    box(label).focus();
    box(label).setSelectionRange(start, end);
    await fixture.whenStable();
  }

  async function press(name: string): Promise<void> {
    button(name).click();
    await fixture.whenStable();
  }

  async function type(label: string, value: string): Promise<void> {
    await select(label, 0);
    box(label).value = value;
    box(label).setSelectionRange(value.length, value.length);
    box(label).dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  async function keydown(target: HTMLElement, key: string, init: KeyboardEventInit = {}): Promise<KeyboardEvent> {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    await fixture.whenStable();
    return event;
  }

  beforeEach(async () => {
    fixture = TestBed.createComponent(Editor);
    element = fixture.nativeElement;
    document.body.appendChild(element);
    await fixture.whenStable();
  });

  afterEach(() => element.remove());

  it('shows the value in the box', () => {
    expect(box('First').value).toBe('the inn\nburns');
  });

  it('has its buttons off until a box has had the focus', () => {
    expect(button('Bold').disabled).toBe(true);
  });

  it('changes the box that had the focus last and reports the new text', async () => {
    await select('Second', 0);
    await select('First', 4, 7);
    await press('Bold');

    expect(fixture.componentInstance.first()).toBe('the **inn**\nburns');
    expect(fixture.componentInstance.second()).toBe('');
  });

  it('keeps the words selected after a button', async () => {
    await select('First', 4, 7);
    await press('Italic');

    expect([box('First').selectionStart, box('First').selectionEnd]).toEqual([5, 8]);
  });

  it('does not take the focus when a button is pressed', async () => {
    await select('First', 0);
    const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    button('List').dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
  });

  it('continues a list on Enter', async () => {
    await type('First', '- one');
    await keydown(box('First'), 'Enter');

    expect(box('First').value).toBe('- one\n- ');
  });

  it('leaves Shift+Enter alone', async () => {
    await type('First', '- one');
    const event = await keydown(box('First'), 'Enter', { shiftKey: true });

    expect(event.defaultPrevented).toBe(false);
  });

  it('makes bold with Ctrl+B', async () => {
    await select('First', 4, 7);
    await keydown(box('First'), 'b', { ctrlKey: true });

    expect(box('First').value).toBe('the **inn**\nburns');
  });

  it('hands over the whole selected lines to be hidden', async () => {
    await select('First', 10);
    await press('Hide the selected lines from players');

    expect(fixture.componentInstance.hidden()).toEqual({ start: 8, end: 13 });
  });

  it('offers pages after [[ and writes the chosen one as a link', async () => {
    await type('First', 'see [[bel');
    expect(choices()).toEqual(['Bellamy', 'The Bell House']);

    await keydown(box('First'), 'ArrowDown');
    await keydown(box('First'), 'Enter');

    expect(box('First').value).toBe('see [[The Bell House]]');
    expect(fixture.componentInstance.first()).toBe('see [The Bell House](page:c)');
    expect(choices()).toEqual([]);
  });

  it('closes the list with Escape and keeps it closed while typing goes on', async () => {
    await type('First', 'see [[');
    await keydown(box('First'), 'Escape');
    await type('First', 'see [[b');

    expect(choices()).toEqual([]);
  });

  it('searches with the link button and keeps the selected words', async () => {
    await select('First', 4, 7);
    await press('Link to a page');
    const find = element.querySelector<HTMLInputElement>('input[aria-label="Find a page"]')!;
    expect(document.activeElement).toBe(find);

    find.value = 'zoe';
    find.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    await keydown(find, 'Enter');

    expect(box('First').value).toBe('the [inn](page:b)\nburns');
    expect(document.activeElement).toBe(box('First'));
  });

  it('lets letters be typed into the search', async () => {
    await select('First', 0);
    await press('Link to a page');
    const event = await keydown(element.querySelector('input')!, 's');

    expect(event.defaultPrevented).toBe(false);
  });

  it('goes back to the box when the search is closed with Escape', async () => {
    await select('First', 4, 7);
    await press('Link to a page');
    await keydown(element.querySelector('input')!, 'Escape');

    expect(element.querySelector('input')).toBeNull();
    expect(document.activeElement).toBe(box('First'));
  });

  it('turns an open [[ into the search, without leaving the brackets behind', async () => {
    await type('First', 'see [[sil');
    await press('Link to a page');
    await keydown(element.querySelector('input')!, 'Enter');

    expect(box('First').value).toBe('see [[Silas]]');
  });

  it('leaves an Enter of an input method in the search alone', async () => {
    await select('First', 0);
    await press('Link to a page');
    await keydown(element.querySelector('input')!, 'Enter', { isComposing: true });

    expect(box('First').value).toBe('the inn\nburns');
  });

  it('closes the list when the text is changed from outside', async () => {
    await type('First', 'see [[sil');
    fixture.componentInstance.first.set('changed');
    await fixture.whenStable();
    await keydown(box('First'), 'Enter');

    expect(box('First').value).toBe('changed');
    expect(choices()).toEqual([]);
  });

  it('replaces the link the caret stands in', async () => {
    await type('First', 'by [Silas](page:a) now');
    await select('First', 6);
    await press('Link to a page');
    const find = element.querySelector('input')!;
    find.value = 'zoe';
    find.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    await keydown(find, 'Enter');

    expect(box('First').value).toBe('by [[Zoë Marr]] now');
  });

  describe('links', () => {
    const show = async (value: string) => {
      fixture.componentInstance.first.set(value);
      await fixture.whenStable();
    };
    const value = () => fixture.componentInstance.first();

    it('are short in the box, and stored in full', async () => {
      await show('by [Silas](page:a), [him](page:a)');
      expect(box('First').value).toBe('by [[Silas]], [him](page:a)');

      await type('First', `${box('First').value} now`);
      expect(value()).toBe('by [Silas](page:a), [him](page:a) now');
    });

    it('leave the text and the caret alone when the page around the box passes the value back', async () => {
      await type('First', 'by [[silas]] now');
      box('First').setSelectionRange(4, 4);
      await fixture.whenStable();

      expect(value()).toBe('by [Silas](page:a) now');
      expect(box('First').value).toBe('by [[silas]] now');
      expect(box('First').selectionStart).toBe(4);
    });

    it('go on meaning the same page when it is renamed elsewhere, also when copied to another box', async () => {
      await show('by [Silas](page:a)');
      fixture.componentInstance.pages.set([{ id: 'a', title: 'The traitor' }, { id: 'z', title: 'Silas' }]);
      await fixture.whenStable();
      await type('First', 'by [[Silas]] now');
      await type('Second', '[[Silas]]');

      expect(value()).toBe('by [Silas](page:a) now');
      expect(fixture.componentInstance.second()).toBe('[Silas](page:a)');
    });

    it('do not open the list when the caret only passes through', async () => {
      await show('by [Silas](page:a)');
      await select('First', 6);
      box('First').click();
      await fixture.whenStable();

      expect(choices()).toEqual([]);
    });

    it('open the list again when the name is changed, and are replaced as a whole', async () => {
      await show('by [Bellamy](page:d) now');
      const text = box('First');
      text.focus();
      text.value = 'by [[Silmy]] now';
      text.setSelectionRange(8, 8);
      text.dispatchEvent(new Event('input'));
      text.dispatchEvent(new KeyboardEvent('keyup', { key: 's' }));
      await fixture.whenStable();
      expect(choices()[0]).toBe('Silas');

      await keydown(text, 'Enter');
      expect(text.value).toBe('by [[Silas]] now');
    });

    it('go on meaning the same page also when they were written just now', async () => {
      await type('First', 'by [[Silas]]');
      fixture.componentInstance.pages.set([{ id: 'a', title: 'The traitor' }]);
      await fixture.whenStable();
      await type('First', 'by [[Silas]] now');

      expect(value()).toBe('by [Silas](page:a) now');
    });

    it('keep only their words when they are among the words for another link', async () => {
      await show('by [Silas](page:a) now');
      await select('First', 0, 12);
      await press('Link to a page');
      element.querySelector('input')!.value = 'zoe';
      element.querySelector('input')!.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      await keydown(element.querySelector('input')!, 'Enter');

      expect(value()).toBe('[by Silas](page:b) now');
    });

    it.each([
      ['Run![[sil', 'Run! [Silas](page:a)'],
      ['\\\\[[sil', '\\ [Silas](page:a)'],
    ])('get a space where they would be a picture or plain text: %s', async (typed, stored) => {
      await type('First', typed);
      await keydown(box('First'), 'Enter');

      expect(value()).toBe(stored);
    });

    it('do not shift the lines that are hidden', async () => {
      await show('by [Silas](page:a)\nto [him](page:a)\nend');
      await select('First', box('First').value.indexOf('to'));
      await press('Hide the selected lines from players');

      const { start, end } = fixture.componentInstance.hidden()!;
      expect(value().slice(start, end)).toBe('to [him](page:a)');
    });

    it('do not shift the lines that are hidden when a page got a name that was only text', async () => {
      await show('by [[New]]\nend');
      fixture.componentInstance.pages.set([{ id: 'n', title: 'New' }]);
      await fixture.whenStable();
      await select('First', 12);
      await press('Hide the selected lines from players');

      const { start, end } = fixture.componentInstance.hidden()!;
      expect(value().slice(start, end)).toBe('end');
    });

    /** jsdom has no clipboard. */
    async function clipboard(label: string, type: 'copy' | 'cut' | 'paste', text = ''): Promise<string | null> {
      let kept: string | null = null;
      const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
        clipboardData: { getData: () => text, setData: (_: string, copied: string) => (kept = copied) },
      });
      box(label).dispatchEvent(event);
      await fixture.whenStable();
      return event.defaultPrevented ? kept ?? '' : null;
    }

    it('are copied as they are stored, so that a line of the session gets a link', async () => {
      await show('by [Silas](page:a) now');
      await select('First', 0, 12);

      expect(await clipboard('First', 'copy')).toBe('by [Silas](page:a)');
      expect(box('First').value).toBe('by [[Silas]] now');
    });

    it('are cut and pasted within the box, whole and short again', async () => {
      await show('by [Silas](page:a) now');
      await select('First', 6, 13);
      const cut = await clipboard('First', 'cut');
      expect(box('First').value).toBe('by now');

      await select('First', 6);
      await clipboard('First', 'paste', cut!);
      expect(box('First').value).toBe('by now[[Silas]] ');
      expect(value()).toBe('by now[Silas](page:a) ');
      expect(box('First').selectionStart).toBe(16);
    });

    it('lead to the same page when they are pasted after it was renamed', async () => {
      fixture.componentInstance.pages.set([{ id: 'a', title: 'The traitor' }, { id: 'z', title: 'Silas' }]);
      await select('First', 0);
      await clipboard('First', 'paste', '[Silas](page:a), ');

      expect(value()).toBe('[Silas](page:a), the inn\nburns');
      expect(box('First').value).toBe(value());
    });

    it('leave any other text to the browser', async () => {
      await select('First', 0, 3);

      expect(await clipboard('First', 'copy')).toBeNull();
      expect(await clipboard('First', 'paste', 'a [[Silas]]')).toBeNull();
    });
  });

  it('says when there are more pages than the list shows', async () => {
    await type('First', '[[');
    expect(element.textContent).toContain('More pages: keep typing.');

    await type('First', '[[bel');
    expect(element.textContent).not.toContain('More pages');
  });

  it('says so when there is nothing to link to', async () => {
    await type('Second', '[[');

    expect(element.textContent).toContain('No pages to link to yet.');
  });

  it('says so when no page has that name', async () => {
    await type('First', '[[nobody');

    expect(element.textContent).toContain('No page with that name.');
  });
});

@Component({
  imports: [JournalTextarea, JournalTextareaBar],
  providers: [JournalTextEditing],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="above"><app-journal-textarea label="Text" [pages]="pages" /></div>
    <app-journal-textarea-bar docked />
  `,
})
class DockedEditor {
  readonly pages = PAGES;
}

describe('the list of pages and the line being written', () => {
  const stub = (element: Element, values: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(values)) {
      Object.defineProperty(element, name, { configurable: true, writable: true, value });
    }
  };
  const rect = (top: number, bottom: number) => () => ({ top, bottom }) as DOMRect;

  async function openList(fixture: ComponentFixture<unknown>): Promise<HTMLTextAreaElement> {
    const box = (fixture.nativeElement as HTMLElement).querySelector('textarea')!;
    box.focus();
    box.value = '[[';
    box.setSelectionRange(2, 2);
    box.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    return box;
  }

  async function press(fixture: ComponentFixture<unknown>, key: string): Promise<void> {
    const box = (fixture.nativeElement as HTMLElement).querySelector('textarea')!;
    box.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    await fixture.whenStable();
  }

  beforeEach(() => {
    vi.spyOn(JournalTextarea.prototype, 'caretLine').mockReturnValue({ top: 100, bottom: 127 });
  });

  afterEach(() => vi.restoreAllMocks());

  async function docked(bottomOfPartAbove: number) {
    const fixture = TestBed.createComponent(DockedEditor);
    const element: HTMLElement = fixture.nativeElement;
    document.body.appendChild(element);
    await fixture.whenStable();
    const above = element.querySelector('.above')!;
    stub(above, { scrollTop: 40, getBoundingClientRect: rect(0, bottomOfPartAbove) });
    return { fixture, element, above };
  }

  it('scrolls only as far as the line needs, and back again', async () => {
    const { fixture, element, above } = await docked(110);

    await openList(fixture);
    expect(above.scrollTop).toBe(40 + 127 + 8 - 110);

    await press(fixture, 'Escape');
    expect(above.scrollTop).toBe(40);
    element.remove();
  });

  it('does not scroll when the line is in sight', async () => {
    const { fixture, element, above } = await docked(300);

    await openList(fixture);

    expect(above.scrollTop).toBe(40);
    element.remove();
  });

  async function hanging(bottomOfEditor: number) {
    const fixture = TestBed.createComponent(Editor);
    const element: HTMLElement = fixture.nativeElement;
    document.body.appendChild(element);
    await fixture.whenStable();
    stub(element, { getBoundingClientRect: rect(0, bottomOfEditor) });
    stub(element.querySelector('app-journal-textarea-bar')!, { getBoundingClientRect: rect(10, 60) });
    await openList(fixture);
    return { element, list: element.querySelector<HTMLElement>('.pages')! };
  }

  it('hangs the list below the line being written', async () => {
    const { element, list } = await hanging(800);

    expect(list.style.top).toBe(`${127 + 6 - 10}px`);
    element.remove();
  });

  it('puts the list above the line when there is no room below', async () => {
    const offsetHeight = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(80);
    const { element, list } = await hanging(150);

    expect(list.style.top).toBe(`${100 - 6 - 80 - 10}px`);
    offsetHeight.mockRestore();
    element.remove();
  });

  it('keeps the marked page in sight inside the list', async () => {
    const { fixture, element } = await docked(300);
    const box = await openList(fixture);
    box.value = '[[';
    const list = element.querySelector('.list')!;
    stub(list, { scrollTop: 0, clientHeight: 100 });
    [...list.children].forEach((option, i) => stub(option, { offsetTop: i * 44, offsetHeight: 44 }));

    for (let i = 0; i < 3; i++) await press(fixture, 'ArrowDown');
    expect(list.scrollTop).toBe(3 * 44 + 44 - 100);

    for (let i = 0; i < 3; i++) await press(fixture, 'ArrowUp');
    expect(list.scrollTop).toBe(0);
    element.remove();
  });
});

describe('findPages', () => {
  it('ignores case and accents and puts titles that begin with the query first', () => {
    expect(findPages(PAGES, 'ZOE').map(page => page.id)).toEqual(['b']);
    expect(findPages(PAGES, 'bel').map(page => page.id)).toEqual(['d', 'c']);
  });

  it('gives at most eight', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ id: `${i}`, title: `Page ${i}` }));

    expect(findPages(many, '')).toHaveLength(8);
  });
});
