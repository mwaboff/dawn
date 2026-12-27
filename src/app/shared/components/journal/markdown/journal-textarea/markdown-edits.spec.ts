import {
  TextEdit, continueLine, insertPicture, openLink, pageLink, pageLinksIn, toggleLines, toggleWrap,
} from './markdown-edits';

/** `|` marks the caret or both ends of the selection. */
function read(marked: string): { value: string; start: number; end: number } {
  const [before, middle, after] = marked.split('|');
  const value = before + middle + (after ?? '');
  return { value, start: before.length, end: after === undefined ? before.length : before.length + middle.length };
}

function written(value: string, edit: TextEdit): string {
  const text = value.slice(0, edit.from) + edit.text + value.slice(edit.to);
  const { selectionStart: start, selectionEnd: end } = edit;
  const caret = `${text.slice(0, start)}|${text.slice(start)}`;
  return start === end ? caret : `${caret.slice(0, end + 1)}|${caret.slice(end + 1)}`;
}

describe('markdown edits', () => {
  describe('bold and italic', () => {
    const wrap = (marked: string, mark: '**' | '*') => {
      const { value, start, end } = read(marked);
      return written(value, toggleWrap(value, start, end, mark));
    };

    it.each([
      ['the |inn| burns', '**', 'the **|inn|** burns'],
      ['the **|inn|** burns', '**', 'the |inn| burns'],
      ['the |**inn**| burns', '**', 'the |inn| burns'],
      ['the |inn |burns', '**', 'the **|inn|** burns'],
      ['the **|inn|** burns', '*', 'the ***|inn|*** burns'],
      ['the ***|inn|*** burns', '*', 'the **|inn|** burns'],
      ['|**Silas** and **Pell**|', '**', '**|Silas and Pell|**'],
      ['the | burns', '**', 'the **|** burns'],
      ['the **|** burns', '**', 'the | burns'],
    ] as const)('%s with %s gives %s', (before, mark, after) => {
      expect(wrap(before, mark)).toBe(after);
    });

    it.each([
      ['x **bold|**', '**', 'x **bold**|'],
      ['x **bold |**', '**', 'x **bold** |'],
      ['x ** bold|**', '**', 'x  **bold**|'],
      ['x *word|*', '*', 'x *word*|'],
      ['x *word |*', '*', 'x *word* |'],
      ['x ***word|***', '*', 'x ***word*|**'],
      ['**bo|ld** face', '**', 'bo|ld face'],
      ['*wo|rd*', '*', 'wo|rd'],
      ['a **bold**|', '**', 'a **bold|**'],
      ['a |**bold**', '**', 'a **|bold**'],
      ['**bold** and |more', '**', '**bold** and **|**more'],
    ] as const)('with only a caret, %s and %s gives %s', (before, mark, after) => {
      expect(wrap(before, mark)).toBe(after);
    });

    it.each([
      ['|**Silas** keeps the lamp|', '**', '**|Silas keeps the lamp|**'],
      ['|Meet **Silas**|', '**', '**|Meet Silas|**'],
      ['|*Silas* keeps the lamp|', '*', '*|Silas keeps the lamp|*'],
      ['**Silas ke|eps** the| lamp', '**', '**|Silas keeps the|** lamp'],
      ['**Silas |keeps| the** lamp', '**', 'Silas |keeps| the lamp'],
      ['|**Silas** **Pell**|', '**', '|Silas Pell|'],
      ['*Silas |keeps* the| lamp', '**', '**|*Silas keeps* the|** lamp'],
      ['2 * 3 is |six| and 4 * 2', '*', '2 * 3 is *|six|* and 4 * 2'],
    ] as const)('%s with %s gives %s', (before, mark, after) => {
      expect(wrap(before, mark)).toBe(after);
    });

    /** What a reader sees of a text with marks: the paired ones are gone, a star that shows stays. */
    const asRead = (text: string) =>
      text.replace(/\*\*(?=\S)(.*?\S)\*\*/g, '$1').replace(/\*(?=\S)(.*?\S)\*/g, '$1');

    it.each([
      'Meet **Silas** at the *old* inn today',
      '**Silas** keeps the *lamp*',
      'the ***Bell*** house **and** *its* bell',
      '*Silas keeps* the **lamp of Pell** lit',
    ])('leaves no star showing, whatever words are selected in %s', sentence => {
      const words = [...sentence.matchAll(/\S+/g)];
      const broken: string[] = [];
      for (const [i, first] of words.entries()) {
        for (const last of words.slice(i)) {
          for (const mark of ['*', '**'] as const) {
            let value = sentence;
            let start = first.index;
            let end = last.index + last[0].length;
            // Once on, once off again.
            for (let press = 0; press < 2; press++) {
              const edit = toggleWrap(value, start, end, mark);
              value = value.slice(0, edit.from) + edit.text + value.slice(edit.to);
              [start, end] = [edit.selectionStart, edit.selectionEnd];
              if (asRead(value) !== asRead(sentence) || value.includes('****')) {
                broken.push(`${first[0]} to ${last[0]} with ${mark}: ${value}`);
              }
            }
          }
        }
      }
      expect(broken).toEqual([]);
    });

    it('marks each selected line by itself, after its bullet or quote mark', () => {
      expect(wrap('|- one\n\n> two|', '**')).toBe('- **|one**\n\n> **two|**');
    });

    it('takes the marks off all selected lines again', () => {
      expect(wrap('- **|one**\n\n> **two|**', '**')).toBe('- |one\n\n> two|');
    });
  });

  describe('headings, lists and quotes', () => {
    const toggle = (marked: string, format: 'heading' | 'list' | 'quote') => {
      const { value, start, end } = read(marked);
      return written(value, toggleLines(value, start, end, format));
    };

    it.each([
      ['the |inn', 'list', '- the |inn'],
      ['- the |inn', 'list', 'the |inn'],
      ['- [x] the |inn', 'list', 'the |inn'],
      ['2. the |inn', 'list', '- the |inn'],
      ['|', 'list', '- |'],
      ['## the |inn', 'list', '- the |inn'],
      ['the |inn', 'heading', '## the |inn'],
      ['## the |inn', 'heading', 'the |inn'],
      ['  - the |inn', 'heading', '## the |inn'],
      ['> the |inn', 'list', '> - the |inn'],
      ['the |inn', 'quote', '> the |inn'],
      ['> the |inn', 'quote', 'the |inn'],
    ] as const)('%s as %s gives %s', (before, format, after) => {
      expect(toggle(before, format)).toBe(after);
    });

    it('makes every selected line a list item and leaves blank lines', () => {
      expect(toggle('o|ne\n\n  - two\nthr|ee\nfour', 'list')).toBe('|- one\n\n  - two\n- three|\nfour');
    });

    it('takes the bullets away when every selected line has one', () => {
      expect(toggle('- o|ne\n- tw|o', 'list')).toBe('|one\ntwo|');
    });

    it('keeps blank lines inside a quote', () => {
      expect(toggle('|one\n\ntwo|', 'quote')).toBe('|> one\n> \n> two|');
    });

    it('leaves the next line when the selection ends at its start', () => {
      expect(toggle('|one\n|two', 'heading')).toBe('## |one|\ntwo');
    });
  });

  describe('Enter', () => {
    const enter = (marked: string) => {
      const { value, start } = read(marked);
      const edit = continueLine(value, start);
      return edit && written(value, edit);
    };

    it.each([
      ['- one|', '- one\n- |'],
      ['  * one|', '  * one\n  * |'],
      ['- [x] one|', '- [x] one\n- [ ] |'],
      ['9. one|', '9. one\n10. |'],
      ['> one|', '> one\n> |'],
      ['> - one| two', '> - one\n> - | two'],
      ['- one\n- |', '- one\n|'],
      ['> - |', '> |'],
      ['> |', '|'],
    ])('at %s gives %s', (before, after) => {
      expect(enter(before)).toBe(after);
    });

    it.each(['one|', '## one|', '|- one'])('does nothing of its own at %s', before => {
      expect(enter(before)).toBeNull();
    });
  });

  describe('a line with a line or paragraph separator, as pasted text has', () => {
    it.each(['\u2028', '\u2029'])('still takes a button', separator => {
      const value = `one${separator}two`;

      expect(written(value, toggleLines(value, 0, 0, 'list'))).toBe(`- |one${separator}two`);
      expect(written(value, toggleWrap(value, 0, 3, '**'))).toBe(`**|one|**${separator}two`);
    });
  });

  describe('links', () => {
    it('finds the open [[ before the caret, with what was typed after it', () => {
      expect(openLink('see [[bel', 9)).toEqual({ from: 4, to: 9, query: 'bel', words: '' });
    });

    it('takes a closing ]] with it', () => {
      expect(openLink('see [[]]', 6)).toEqual({ from: 4, to: 8, query: '', words: '' });
    });

    it('takes the rest of a link that is changed, and keeps its words', () => {
      expect(openLink('see [[Silas|him]] now', 8)).toEqual({ from: 4, to: 17, query: 'Si', words: 'him' });
      expect(openLink('see [[si and [[Bell]]', 8)).toEqual({ from: 4, to: 8, query: 'si', words: '' });
    });

    it('takes a backslash with it that would make the new link plain text', () => {
      expect(openLink('see \\[[Bell]]', 9)).toEqual({ from: 4, to: 13, query: 'Be', words: '' });
    });

    it.each(['see [bel', 'see [[bel]] and', '[[one\ntwo', '[[Silas|the la'])('finds none in %s', value => {
      expect(openLink(value, value.length)).toBeNull();
    });

    it('writes the title of the page, with its brackets escaped', () => {
      expect(pageLink({ id: 'k3', title: 'The [old] inn' })).toBe('[The \\[old\\] inn](page:k3)');
    });

    it('escapes the signs in a title that Markdown would read', () => {
      expect(pageLink({ id: 'k3', title: '*Night* _and_ `day`' })).toBe(
        '[\\*Night\\* \\_and\\_ \\`day\\`](page:k3)',
      );
    });

    it('finds the links to pages, with their words as written and plain', () => {
      expect(pageLinksIn('by [[Silas \\[dead\\]](page:p1), ![him](page:p2)')).toEqual([
        { from: 4, to: 29, pageId: 'p1', words: 'Silas \\[dead\\]', plainWords: 'Silas [dead]' },
      ]);
    });

    it('keeps the selected words, on one line and without the link they had', () => {
      expect(pageLink({ id: 'k3', title: 'Silas' }, 'the\n[traitor](page:q8)')).toBe('[the traitor](page:k3)');
    });
  });

  describe('a picture', () => {
    const insert = (marked: string, words = '') => {
      const { value, end } = read(marked);
      return written(value, insertPicture(value, end, 'p4', words));
    };

    it.each([
      ['|', '![](picture:p4)\n\n|'],
      ['One li|ne.', 'One line.\n\n![](picture:p4)\n\n|'],
      ['One.|\n\nTwo.', 'One.\n\n![](picture:p4)\n\n|Two.'],
      ['One.|\nTwo.', 'One.\n\n![](picture:p4)\n\n|Two.'],
      ['One.\n|\nTwo.', 'One.\n\n![](picture:p4)\n\n|Two.'],
      ['One.\n\n|', 'One.\n\n![](picture:p4)\n\n|'],
      ['On|e.\n\nTw|o.', 'One.\n\nTwo.\n\n![](picture:p4)\n\n|'],
    ])('stands between the paragraphs: %j', (before, after) => {
      expect(insert(before)).toBe(after);
    });

    it('takes its words as they were typed', () => {
      expect(insert('|', 'The [old] *mill*')).toBe('![The \\[old\\] \\*mill\\*](picture:p4)\n\n|');
    });
  });
});
