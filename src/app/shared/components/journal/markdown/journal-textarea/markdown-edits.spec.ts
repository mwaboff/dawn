import { TextEdit, continueLine, openLink, pageLink, toggleLines, toggleWrap } from './markdown-edits';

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

  describe('links', () => {
    it('finds the open [[ before the caret, with what was typed after it', () => {
      expect(openLink('see [[bel', 9)).toEqual({ from: 4, to: 9, query: 'bel' });
    });

    it('takes a closing ]] with it', () => {
      expect(openLink('see [[]]', 6)).toEqual({ from: 4, to: 8, query: '' });
    });

    it.each(['see [bel', 'see [[bel]] and', '[[one\ntwo'])('finds none in %s', value => {
      expect(openLink(value, value.length)).toBeNull();
    });

    it('writes the title of the page, with its brackets escaped', () => {
      expect(pageLink({ id: 'k3', title: 'The [old] inn' })).toBe('[The \\[old\\] inn](page:k3)');
    });

    it('keeps the selected words, on one line and without the link they had', () => {
      expect(pageLink({ id: 'k3', title: 'Silas' }, 'the\n[traitor](page:q8)')).toBe('[the traitor](page:k3)');
    });
  });
});
