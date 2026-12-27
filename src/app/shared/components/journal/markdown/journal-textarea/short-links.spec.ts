import { pageLinksIn } from './markdown-edits';
import { LinkablePage, PageNames, linkAround, shortened, toBoxText, toStored, toggleWrapAroundLinks } from './short-links';

const PAGES: LinkablePage[] = [
  { id: 'od', title: 'Odile Marrow' },
  { id: 'br', title: 'The Toll Bridge' },
  { id: 's1', title: 'Silas' },
  { id: 's2', title: 'silas' },
  { id: 'st', title: '*Night* _and_ `day`' },
  { id: 'pi', title: 'Salt|Ash' },
  { id: 'sa', title: 'Salt' },
  { id: 'sq', title: 'The [old] inn' },
  { id: 'cl', title: 'Odd]] [[Salt' },
  { id: 'bs', title: 'Back\\slash' },
  { id: 'zo', title: 'Zoë' },
  { id: 'no', title: '' },
];

const namesOf = (pages: readonly LinkablePage[] = PAGES, used = new Map<string, LinkablePage>()) => new PageNames(pages, used);

describe('the short form of links in the text box', () => {
  const names = namesOf();

  it.each([
    ['the title', 'You saw [Odile Marrow](page:od).', 'You saw [[Odile Marrow]].'],
    ['other words', '[the harbor master](page:od)', '[[Odile Marrow|the harbor master]]'],
    ['a title it had before', '[Lady Marrow](page:od)', '[[Odile Marrow|Lady Marrow]]'],
    ['the title in other letters', '[odile marrow](page:od)', '[[Odile Marrow|odile marrow]]'],
    ['words with marks', '[the *harbor* master](page:od)', '[[Odile Marrow|the *harbor* master]]'],
    ['a title with marks', '[\\*Night\\* \\_and\\_ \\`day\\`](page:st)', '[[*Night* _and_ `day`]]'],
    ['two in a row', '[Salt](page:sa)[Zoë](page:zo)', '[[Salt]][[Zoë]]'],
    ['brackets around it', '[[Salt](page:sa)]', '[[[Salt]]]'],
    ['an open bracket before it', 'a [ [Salt](page:sa)', 'a [ [[Salt]]'],
    ['an unfinished link before it', '[[Zoë|[Salt](page:sa)', '[[Zoë|[[Salt]]'],
  ])('%s', (_, stored, shown) => {
    expect(toBoxText(stored, names)).toBe(shown);
    expect(toStored(shown, names)).toBe(stored);
  });

  it.each([
    ['two pages with the same title', '[Silas](page:s1)'],
    ['a page that is gone or not known', '[Odile Marrow](page:gone)'],
    ['a title with a line that another page reads as its words', '[Salt|Ash](page:pi)'],
    ['a title with brackets', '[The \\[old\\] inn](page:sq)'],
    ['a title with a link in it', '[Odd\\]\\] \\[\\[Salt](page:cl)'],
    ['a title with a backslash', '[Back\\\\slash](page:bs)'],
    ['a page without a title', '[nobody](page:no)'],
    ['words with a line', '[this|that](page:od)'],
    ['words with a bracket', '[the \\[old\\] lady](page:od)'],
    ['words with a backslash', '[2 \\* 3](page:od)'],
    ['no words', '[](page:od)'],
    ['only a space', '[ ](page:od)'],
    ['more than an address', '[Odile Marrow](page:od "her page")'],
    ['a backslash before it, which makes it plain text', '\\[Odile Marrow](page:od)'],
    ['no page at all', '[Odile Marrow](page:)'],
    ['a picture', '![Odile Marrow](picture:od)'],
    ['a picture with the address of a page', '![Odile Marrow](page:od)'],
    ['a link into the web', '[Odile Marrow](https://example.test/page:od)'],
    ['a name in brackets that no page has', 'Ask [[Nobody]] or [[Silas]].'],
    ['a line break in the brackets', '[[Odile\nMarrow]]'],
    ['no words after the line', '[[Odile Marrow|]] [[Odile Marrow| ]]'],
  ])('stays as it is stored: %s', (_, stored) => {
    expect(toBoxText(stored, names)).toBe(stored);
    expect(toStored(stored, names)).toBe(stored);
  });

  it.each([
    ['[[Odile Marrow]]', '\\[[Odile Marrow]]'],
    ['[[Salt|the sea]]', '\\[[Salt|the sea]]'],
    ['\\[[Salt]]', '\\\\[[Salt]]'],
    ['[x](page:gone "[[Salt]]")', '[x](page:gone "\\[[Salt]]")'],
    ['![[Salt]]', '![[Salt]]'],
  ])('keeps brackets that were only text from becoming a link: %s', (stored, shown) => {
    expect(toBoxText(stored, names)).toBe(shown);
    expect(toStored(shown, names)).toBe(stored);
  });

  it.each([
    ['[[odile marrow]]', '[Odile Marrow](page:od)'],
    ['[[ Odile Marrow ]]', '[Odile Marrow](page:od)'],
    ['[[ODILE MARROW|her]]', '[her](page:od)'],
    ['[[Silas]]', '[[Silas]]'],
    ['[[Nobody]]', '[[Nobody]]'],
    ['[[Odile Marrow', '[[Odile Marrow'],
    ['[[Odile Marrow|her [old] name]]', '[[Odile Marrow|her [old] name]]'],
  ])('reads what is typed by hand: %s', (typed, stored) => {
    expect(toStored(typed, names)).toBe(stored);
  });

  it('gives back every text as it was', () => {
    const pieces = [
      '[', ']', '[[', ']]', '|', '\\', '!', '(', ')', '\n', ' ', '*', '`', 'Salt', 'Odile Marrow', 'Silas', 'her', '(page:od)', '(page:sa)', '](page:od)',
      '[[Salt]]', '[[Salt|her]]', '[[Silas]]', '[Salt](page:sa)', '[Odile Marrow](page:od)', '[her](page:od)', '[Silas](page:s1)', '[Salt](page:gone)',
      '![Salt](picture:sa)', '[a|b](page:od)', '[Salt](page:sa "Salt")', '\u2028', 'Zoë',
    ];
    // Always the same texts, so that a failure can be looked at.
    let seed = 7;
    const next = (below: number) => (seed = (seed * 48271) % 2147483647) % below;
    const wrong: string[] = [];
    let short = 0;
    for (let i = 0; i < 2000; i++) {
      const stored = Array.from({ length: 1 + next(12) }, () => pieces[next(pieces.length)]).join('');
      const shown = toBoxText(stored, names);
      if (toStored(shown, names) !== stored) wrong.push(stored);
      if (pageLinksIn(shown).length < pageLinksIn(stored).length) short++;
    }

    expect(wrong).toEqual([]);
    expect(short).toBeGreaterThan(300);
  });

  it('takes no time worth naming for a long text with many links, or one made to be slow', () => {
    const pages = Array.from({ length: 300 }, (_, i) => ({ id: `p${i}`, title: `Person ${i}` }));
    const many = namesOf(pages);
    const long = pages.slice(0, 200).map(({ id, title }) => `[${title}](page:${id}) ${'word '.repeat(16)}`).join('');
    const start = performance.now();
    for (const text of [long, '['.repeat(20_000), '\\'.repeat(20_000), '[[a|'.repeat(5000), `[[${'a'.repeat(20_000)}`]) {
      const shown = toBoxText(text, many);
      expect(toStored(shown, many)).toBe(text);
    }

    expect(performance.now() - start).toBeLessThan(1000);
  });

  describe('when the pages change while the box is open', () => {
    const stored = 'By [Odile Marrow](page:od).';
    const shown = 'By [[Odile Marrow]].';
    const opened = (pages: readonly LinkablePage[]) => {
      const used = new Map<string, LinkablePage>();
      const before = namesOf(PAGES, used);
      before.remember(toBoxText(stored, before));
      return namesOf(pages, used);
    };

    it.each([
      ['the page has a new title', [{ id: 'od', title: 'Lady Marrow' }]],
      ['the page is gone', []],
      ['another page takes the title', [{ id: 'od', title: 'Lady Marrow' }, { id: 'x', title: 'Odile Marrow' }]],
      ['a second page has the title', [...PAGES, { id: 'x', title: 'Odile Marrow' }]],
    ])('a link stays what it was: %s', (_, pages) => {
      expect(toStored(shown, opened(pages))).toBe(stored);
    });

    it('writes a page out in full if its name already means another one', () => {
      const names = opened([...PAGES, { id: 'x', title: 'Odile Marrow' }]);

      expect(shortened('[Odile Marrow](page:x)', names)).toBe('[Odile Marrow](page:x)');
    });

    it('still takes away the backslash that it put before brackets', () => {
      const used = new Map<string, LinkablePage>();
      const before = namesOf(PAGES, used);
      const text = toBoxText('[[Salt]]', before);
      before.remember(text);

      expect(toStored(text, namesOf([], used))).toBe('[[Salt]]');
    });
  });

  it('shows the new title of a page that was renamed while the text was closed', () => {
    const renamed = namesOf([{ id: 'od', title: 'Lady Marrow' }]);

    expect(toBoxText('By [Odile Marrow](page:od).', renamed)).toBe('By [[Lady Marrow|Odile Marrow]].');
  });

  it('finds the link that the caret or the selection stands in, in both forms', () => {
    const text = 'by [[Salt|the sea]] and [Silas](page:s1)';

    expect(linkAround(text, 6, 6, names)).toEqual({ from: 3, to: 19, pageId: 'sa', words: 'the sea', nameEnd: 9 });
    expect(linkAround(text, 26, 28, names)).toEqual({ from: 24, to: 40, pageId: 's1', words: '', nameEnd: null });
    expect(linkAround(text, 3, 3, names)).toBeNull();
    expect(linkAround(text, 0, 8, names)).toBeNull();
    expect(linkAround('by [[Nobody]]', 6, 6, names)).toBeNull();
  });

  describe('bold and italic', () => {
    /** `¦` marks the caret or both ends of the selection. */
    const wrap = (marked: string, mark: '**' | '*') => {
      const [before, middle, after] = marked.split('¦');
      const value = before + middle + (after ?? '');
      const { from, to, text } = toggleWrapAroundLinks(value, before.length, before.length + (after === undefined ? 0 : middle.length), mark, names);
      return value.slice(0, from) + text + value.slice(to);
    };

    it.each([
      ['by [[Odile ¦Marrow¦]] now', '**', 'by **[[Odile Marrow]]** now'],
      ['by [[Odi¦le Marrow]] now', '**', 'by **[[Odile Marrow]]** now'],
      ['by **[[Odi¦le Marrow]]** now', '**', 'by [[Odile Marrow]] now'],
      ['¦by [[Odile¦ Marrow]] now', '*', '*by [[Odile Marrow]]* now'],
      ['by [[Odile Marrow|the ¦harbor¦ master]]', '**', 'by [[Odile Marrow|the **harbor** master]]'],
      ['¦by [[*Night* _and_ `day`]] now¦', '*', '*by [[*Night* _and_ `day`]] now*'],
      ['by ¦[[Salt]]', '**', 'by ****[[Salt]]'],
      ['by [[No¦body]]', '**', 'by [[No****body]]'],
    ] as const)('leave the name in a link alone: %s with %s', (before, mark, after) => {
      expect(wrap(before, mark)).toBe(after);
    });
  });
});
