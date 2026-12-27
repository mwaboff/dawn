import { pageLinksIn } from './markdown-edits';
import { LinkablePage, PageNames, linkAround, shortenLinks, toBoxText, toClipboard, toStored, toggleWrapAroundLinks } from './short-links';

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
    ['a title with marks', '[\\*Night\\* \\_and\\_ \\`day\\`](page:st)', '[[*Night* _and_ `day`]]'],
    ['a title with a line', '[Salt|Ash](page:pi)', '[[Salt|Ash]]'],
    ['two in a row', '[Salt](page:sa)[Zoë](page:zo)', '[[Salt]][[Zoë]]'],
    ['brackets around it', '[[Salt](page:sa)]', '[[[Salt]]]'],
    ['an open bracket before it', 'a [ [Salt](page:sa)', 'a [ [[Salt]]'],
    ['an unfinished link before it', '[[Zoë [Salt](page:sa)', '[[Zoë [[Salt]]'],
  ])('%s', (_, stored, shown) => {
    expect(toBoxText(stored, names)).toBe(shown);
    expect(toStored(shown, names)).toBe(stored);
  });

  it.each([
    ['other words', '[the harbor master](page:od)'],
    ['a title it had before', '[Lady Marrow](page:od)'],
    ['the title in other letters', '[odile marrow](page:od)'],
    ['the title with a mark', '[Odile *Marrow*](page:od)'],
    ['two pages with the same title', '[Silas](page:s1)'],
    ['a page that is gone or not known', '[Odile Marrow](page:gone)'],
    ['a title with brackets', '[The \\[old\\] inn](page:sq)'],
    ['a title with a link in it', '[Odd\\]\\] \\[\\[Salt](page:cl)'],
    ['a title with a backslash', '[Back\\\\slash](page:bs)'],
    ['a page without a title', '[nobody](page:no)'],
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
    ['a name and other words in brackets', '[[Odile Marrow|her]]'],
  ])('stays as it is stored: %s', (_, stored) => {
    expect(toBoxText(stored, names)).toBe(stored);
    expect(toStored(stored, names)).toBe(stored);
  });

  it.each([
    ['[[Odile Marrow]]', '\\[[Odile Marrow]]'],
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
    ['[[Odile Marrow|her]]', '[[Odile Marrow|her]]'],
    ['[[Silas]]', '[[Silas]]'],
    ['[[Nobody]]', '[[Nobody]]'],
    ['[[Odile Marrow', '[[Odile Marrow'],
  ])('reads what is typed by hand: %s', (typed, stored) => {
    expect(toStored(typed, names)).toBe(stored);
  });

  /** The words that somebody can read in a text, whatever the form of its links. */
  function wordsOf(text: string): string {
    let words = text;
    for (const { from, to, plainWords } of pageLinksIn(text).reverse()) words = words.slice(0, from) + plainWords + words.slice(to);
    return words.replace(/[\\[\]]/g, '');
  }

  it('gives back every text as it was, and never shows words that were not in it', () => {
    const pieces = [
      '[', ']', '[[', ']]', '|', '\\', '!', '(', ')', '\n', ' ', '*', '`', 'Salt', 'Odile Marrow', 'Silas', 'her', '(page:od)', '(page:sa)', '](page:od)',
      '[[Salt]]', '[[Salt|her]]', '[[Silas]]', '[Salt](page:sa)', '[Odile Marrow](page:od)', '[her](page:od)', '[Silas](page:s1)', '[Salt](page:gone)',
      '![Salt](picture:sa)', '[a|b](page:od)', '[Salt](page:sa "Salt")', '\u2028', 'Zoë',
    ];
    // Always the same texts, so that a failure can be looked at.
    let seed = 7;
    const next = (below: number) => (seed = (seed * 48271) % 2147483647) % below;
    const wrong: string[] = [];
    const withOtherWords: string[] = [];
    let short = 0;
    for (let i = 0; i < 2000; i++) {
      const stored = Array.from({ length: 1 + next(12) }, () => pieces[next(pieces.length)]).join('');
      const shown = toBoxText(stored, names);
      if (toStored(shown, names) !== stored) wrong.push(stored);
      if (wordsOf(shown) !== wordsOf(stored)) withOtherWords.push(stored);
      if (pageLinksIn(shown).length < pageLinksIn(stored).length) short++;
    }

    expect(wrong).toEqual([]);
    expect(withOtherWords).toEqual([]);
    expect(short).toBeGreaterThan(200);
  });

  it('takes no time worth naming for a long text with many links, or one made to be slow', () => {
    const pages = Array.from({ length: 300 }, (_, i) => ({ id: `p${i}`, title: `Person ${i}` }));
    const many = namesOf(pages);
    const long = pages.slice(0, 200).map(({ id, title }) => `[${title}](page:${id}) ${'word '.repeat(16)}`).join('');
    const start = performance.now();
    for (const text of [long, '['.repeat(20_000), '\\'.repeat(20_000), '[[a'.repeat(6000), `[[${'a'.repeat(20_000)}`]) {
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

      expect(shortenLinks('[Odile Marrow](page:x)', names)).toBe('[Odile Marrow](page:x)');
    });

    it('still takes away the backslash that it put before brackets', () => {
      const used = new Map<string, LinkablePage>();
      const before = namesOf(PAGES, used);
      const text = toBoxText('[[Salt]]', before);
      before.remember(text);

      expect(toStored(text, namesOf([], used))).toBe('[[Salt]]');
    });
  });

  it('does not show the new title of a page that was renamed while the text was closed', () => {
    const renamed = namesOf([{ id: 'od', title: 'The traitor' }]);

    expect(toBoxText('By [Odile Marrow](page:od).', renamed)).toBe('By [Odile Marrow](page:od).');
  });

  describe('for the clipboard', () => {
    /** `¦` marks both ends of the selection. */
    const copied = (marked: string) => {
      const [before, middle, after] = marked.split('¦');
      const result = toClipboard(before + middle + after, before.length, before.length + middle.length, names);
      return result && [result.stored, (before + middle + after).slice(result.from, result.to)];
    };

    it.each([
      ['a ¦[[Salt]] b¦', '[Salt](page:sa) b', '[[Salt]] b'],
      ['a [[Sa¦lt]] b¦', '[Salt](page:sa) b', '[[Salt]] b'],
      ['¦a [[Sa¦lt]] b', 'a [Salt](page:sa)', 'a [[Salt]]'],
      ['a [[¦Salt]¦]', '[Salt](page:sa)', '[[Salt]]'],
      ['[[Sa¦lt]] [[Odi¦le Marrow]]', '[Salt](page:sa) [Odile Marrow](page:od)', '[[Salt]] [[Odile Marrow]]'],
      ['¦\\[[Salt]] [[Salt]]¦', '\\[[Salt]] [Salt](page:sa)', '\\[[Salt]] [[Salt]]'],
    ])('a link is stored, and taken whole: %s', (marked, stored, taken) => {
      expect(copied(marked)).toEqual([stored, taken]);
    });

    it.each(['¦a¦ [[Salt]]', 'a [¦¦[Salt]]', 'a [[¦Salt¦]]', '\\¦[[Salt]]¦', 'a ¦[[Nobody]]¦', '¦[her](page:od)¦'])('leaves the browser to copy %s', marked => {
      expect(copied(marked)).toBeNull();
    });
  });

  it('finds the link that the caret or the selection stands in, in both forms', () => {
    const text = 'by [[Salt]] and [Silas](page:s1), [him](page:s1)';

    expect(linkAround(text, 6, 6, names)).toEqual({ from: 3, to: 11, words: '' });
    expect(linkAround(text, 18, 20, names)).toEqual({ from: 16, to: 32, words: '' });
    expect(linkAround(text, 36, 36, names)).toEqual({ from: 34, to: 48, words: 'him' });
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
      ['¦by [[*Night* _and_ `day`]] now¦', '*', '*by [[*Night* _and_ `day`]] now*'],
      ['by ¦[[Salt]]', '**', 'by ****[[Salt]]'],
      ['by [[No¦body]]', '**', 'by [[No****body]]'],
    ] as const)('leave the name in a link alone: %s with %s', (before, mark, after) => {
      expect(wrap(before, mark)).toBe(after);
    });
  });
});
