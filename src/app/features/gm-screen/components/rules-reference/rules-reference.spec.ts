import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { STATIC_GM_PANELS } from '../../content/panel-registry';
import { GmContentBlock, PANEL_CATEGORY_ORDER } from '../../models/gm-panel.model';
import { RulesReference } from './rules-reference';

const NARROW = 440;
const WIDE = 980;

/** Every piece of text that a block has to put on the page. */
function textsOf(block: GmContentBlock): readonly string[] {
  switch (block.kind) {
    case 'text': return block.paragraphs;
    case 'list': return block.items;
    case 'keyValue': return block.entries.flatMap(({ key, value }) => [key, value]);
    case 'table': return [...block.headers, ...block.rows.flat()];
    case 'steps': return block.items.flatMap(({ label, detail }) => [label, detail ?? '']);
    case 'callout': return [block.text];
  }
}

describe('RulesReference', () => {
  let fixture: ComponentFixture<RulesReference>;
  let element: HTMLElement;

  const all = (selector: string) => Array.from(element.querySelectorAll<HTMLElement>(selector));
  const texts = (selector: string) => all(selector).map(({ textContent }) => textContent!.trim());
  const search = () => element.querySelector<HTMLInputElement>('input[type="search"]')!;
  const title = () => element.querySelector('app-rules-topic h2')?.textContent;
  const isListCovered = () => element.querySelector('.rules__list')!.classList.contains('is-covered');
  const found = () => texts('.is-found');
  const topicButton = (name: string) => all('.list__topic, .result__topic').find(({ textContent }) => textContent!.trim() === name)!;

  function render(width: number): void {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
    fixture = TestBed.createComponent(RulesReference);
    element = fixture.nativeElement;
    document.body.append(element);
    fixture.detectChanges();
  }
  function click(target: HTMLElement): void {
    target.focus();
    target.click();
    fixture.detectChanges();
  }
  function type(query: string): void {
    search().focus();
    search().value = query;
    search().dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }
  function enter(): void {
    search().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
  }

  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.restoreAllMocks();
    element.remove();
  });

  it('is in use with a topic open, a search typed or the focus in it', () => {
    render(NARROW);
    const rules = fixture.componentInstance;
    expect(rules.isInUse()).toBe(false);

    click(topicButton('Range'));
    (document.activeElement as HTMLElement).blur();
    expect(title()).toBe('Range');
    expect(rules.isInUse()).toBe(true);
  });

  it('lists the pinned topics first, then all topics by category', () => {
    render(NARROW);

    expect(texts('.list__title')).toEqual(['Pinned', ...PANEL_CATEGORY_ORDER]);
    expect(texts('.list__pin')).toEqual(['Character Traits', 'Short Rest & Long Rest', 'Conditions', 'Difficulty Ladder']);
    expect(texts('.list__topic').sort()).toEqual(STATIC_GM_PANELS.map(({ title }) => title).sort());
  });

  it.each([['beside the list', WIDE], ['on its own', NARROW]])('opens every topic whole, %s', (_, width) => {
    render(width);

    for (const { title: name, body } of STATIC_GM_PANELS) {
      click(topicButton(name));
      const page = element.querySelector('app-gm-panel-blocks')!.textContent!.replaceAll('\u200b', '');

      expect(title()).toBe(name);
      expect(all('app-gm-panel-blocks [data-block]').length, name).toBe(body.blocks.length);
      for (const text of body.blocks.flatMap(textsOf)) expect(page, name).toContain(text);
    }
  });

  describe('with room for one column', () => {
    beforeEach(() => render(NARROW));

    it('starts with the list, and covers it with the topic', () => {
      expect(title()).toBeUndefined();
      click(topicButton('Range'));

      expect(title()).toBe('Range');
      expect(isListCovered()).toBe(true);
      expect(document.activeElement?.textContent).toBe('Range');
    });

    it('goes back to the place in the list', () => {
      const opener = topicButton('Range');
      click(opener);
      click(element.querySelector<HTMLElement>('.topic__back')!);

      expect(isListCovered()).toBe(false);
      expect(document.activeElement).toBe(opener);
    });

    it('goes back to the results while searching', () => {
      type('hidden');
      enter();
      expect(element.querySelector('.topic__back')?.getAttribute('aria-label')).toBe('Back to results');
      click(element.querySelector<HTMLElement>('.topic__back')!);

      expect(texts('.result__topic')[0]).toBe('Conditions');
      expect(document.activeElement).toBe(search());
    });

    it('shows the results again when the GM types on', () => {
      type('hidden');
      enter();
      type('hidden f');

      expect(isListCovered()).toBe(false);
    });
  });

  describe('with room for two columns', () => {
    beforeEach(() => render(WIDE));

    it('shows the first pinned topic beside the list', () => {
      expect(title()).toBe('Character Traits');
      expect(isListCovered()).toBe(false);
      expect(element.querySelector('.topic__back')).toBeNull();
      expect(texts('[aria-current]')).toEqual(['Character Traits', 'Character Traits']);
    });

    it('stays on that topic when it is no longer pinned', () => {
      click(element.querySelector<HTMLElement>('app-rules-topic .pin')!);

      expect(texts('.list__pin')[0]).toBe('Short Rest & Long Rest');
      expect(title()).toBe('Character Traits');
    });

    it('keeps the focus in the list, and says what was opened', () => {
      const opener = topicButton('Range');
      click(opener);

      expect(document.activeElement).toBe(opener);
      expect(texts('[role="status"]')).toEqual(['Range is open']);
    });
  });

  it('opens the best topic with Enter, at the row that matched', () => {
    render(NARROW);
    type('hidden');
    enter();

    expect(title()).toBe('Conditions');
    expect(found()).toHaveLength(1);
    expect(found()[0]).toMatch(/^Hidden/);
    expect(document.activeElement).toBe(element.querySelector('.is-found'));
  });

  it('opens a row of a table highlighted and in view', () => {
    render(NARROW);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return { top: this.classList.contains('is-found') ? 900 : 100 } as DOMRect;
    });
    type('veth');
    click(element.querySelector<HTMLElement>('.result__hit')!);

    expect(title()).toBe('Random Tables (d12)');
    expect(all('tr.is-found td').map(({ textContent }) => textContent)).toEqual(['Ti-', 'alia', 'Jyr-', 'veth']);
    expect(element.querySelector('.topic__body')!.scrollTop).toBe(800 - 16);
  });

  it('opens a topic from the top when its title is chosen', () => {
    render(NARROW);
    type('stress');
    enter();

    expect(title()).toBe('Stress');
    expect(found()).toEqual([]);
  });

  it('shows a few rows for each result, and how many more there are', () => {
    render(NARROW);
    type('rests');
    const result = element.querySelector('.result')!;

    expect(result.querySelectorAll('.result__hit').length).toBe(4);
    expect(result.querySelector('.result__more')?.textContent).toBe('4 more rows in this topic');
  });

  it('says when nothing was found, and clears the search', () => {
    render(NARROW);
    expect(element.querySelector('.rules__clear')).toBeNull();
    type('zebra');
    expect(texts('.result__none')[0]).toContain('Nothing for “zebra”');
    expect(texts('[role="status"]')).toEqual(['0 topics found']);
    click(element.querySelector<HTMLElement>('.rules__clear')!);

    expect(search().value).toBe('');
    expect(document.activeElement).toBe(search());
    expect(all('.list__topic').length).toBe(26);
  });

  it('says that the results are near matches, if no topic has every word', () => {
    render(NARROW);
    type('agility zebra');
    expect(texts('.result__near')).toEqual(['No topic has every word. Near matches:']);
    expect(texts('[role="status"]')).toEqual(['4 near matches']);

    type('agility');
    expect(all('.result__near')).toEqual([]);
  });

  describe('on Escape in the search box', () => {
    function escape(): KeyboardEvent {
      const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      search().dispatchEvent(event);
      fixture.detectChanges();
      return event;
    }

    beforeEach(() => {
      render(NARROW);
      type('hidden');
    });

    it('clears the search first, and only then leaves the key to others', () => {
      expect(escape().defaultPrevented).toBe(true);
      expect(search().value).toBe('');
      expect(all('.list__topic').length).toBe(26);
      expect(escape().defaultPrevented).toBe(false);
    });

    it('does nothing with a key that something else has used', () => {
      const escaped = vi.fn();
      fixture.componentInstance.escaped.subscribe(escaped);
      const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      event.preventDefault();
      search().dispatchEvent(event);

      expect(escaped).not.toHaveBeenCalled();
      expect(search().value).toBe('hidden');
    });

    it('keeps the search if the host uses the key', () => {
      fixture.componentInstance.escaped.subscribe(event => event.preventDefault());
      escape();

      expect(search().value).toBe('hidden');
      expect(texts('.result__topic')[0]).toBe('Conditions');
    });
  });

  it('pins and unpins a topic', () => {
    render(NARROW);
    const pin = () => element.querySelector<HTMLElement>('[aria-label="Pin Range"]')!;
    expect(pin().getAttribute('aria-pressed')).toBe('false');
    click(pin());

    expect(pin().getAttribute('aria-pressed')).toBe('true');
    expect(texts('.list__pin').at(-1)).toBe('Range');
    for (const pinned of all('[aria-pressed="true"]')) click(pinned);
    expect(texts('.list__none')).toEqual(['Pin a topic below to keep it here.']);
  });

  it('jumps to a part of a long topic', () => {
    render(WIDE);
    click(topicButton('Short Rest & Long Rest'));
    expect(texts('.topic__part')).toEqual(['Short rest', 'Long rest', 'Projects', 'Skipping days']);
    click(all('.topic__part')[2]);

    expect(document.activeElement?.textContent).toMatch(/^Projects/);
  });
});
