import { describe, expect, it } from 'vitest';

import { MarkedText, markWords, startNearMatch } from './mark-words';

const shown = (parts: MarkedText[]) => parts.map(({ text, isMatch }) => (isMatch ? `[${text}]` : text)).join('');

describe('markWords', () => {
  it.each([
    ['The Bell House', 'bell', 'The [Bell] House'],
    ['Belltower and bell', 'BELL', '[Bell]tower and [bell]'],
    ['José at the Café', 'jose cafe', '[José] at the [Café]'],
    ['Cafe\u0301 Noir', 'café', '[Café] Noir'],
    ['aaa', 'aa', '[aaa]'],
    ['Silas', 'inn', 'Silas'],
  ])('marks the words as the server finds them: %s, %s', (text, query, expected) => {
    expect(shown(markWords(text, query))).toBe(expected);
  });
});

describe('startNearMatch', () => {
  it('cuts a long start off, at a space, so that the word is on screen', () => {
    const parts = markWords('…and nobody in the village will say why the bell rang twice', 'bell');

    expect(shown(startNearMatch(parts))).toBe('…say why the [bell] rang twice');
  });

  it('leaves a short start and a text without the words as they are', () => {
    expect(shown(startNearMatch(markWords('Cellar: the bell', 'bell')))).toBe('Cellar: the [bell]');
    expect(shown(startNearMatch(markWords('Runs the inn by the long river road', 'silas')))).toBe('Runs the inn by the long river road');
  });
});
