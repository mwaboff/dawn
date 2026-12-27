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
];

@Component({
  imports: [JournalTextarea, JournalTextareaBar],
  providers: [JournalTextEditing],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-journal-textarea-bar hides />
    <app-journal-textarea label="First" [pages]="pages" [(value)]="first" (hideLines)="hidden.set($event)" />
    <app-journal-textarea label="Second" [(value)]="second" />
  `,
})
class Editor {
  readonly pages = PAGES;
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

    expect(box('First').value).toBe('see [The Bell House](page:c)');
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

    expect(box('First').value).toBe('see [Silas](page:a)');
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
