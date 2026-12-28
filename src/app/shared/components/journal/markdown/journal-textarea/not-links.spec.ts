import { notLinkNotes } from './not-links';
import { PageNames } from './short-links';

describe('the notes about brackets that are not a link', () => {
  const names = new PageNames([
    { id: 'sa', title: 'Salt' },
    { id: 's1', title: 'Silas' },
    { id: 's2', title: 'silas' },
    { id: 'in', title: 'The [old] inn' },
  ], new Map());
  const notes = (text: string, caret: number | null = null) => notLinkNotes(text, caret, names);

  it.each([
    ['[[the harbor master]]', '“[[the harbor master]]” isn’t a link: no page has that name.'],
    ['[[Salt|the sea]]', '“[[Salt|the sea]]” isn’t a link: no page has that name.'],
    ['Ask [[Silas]].', '“[[Silas]]” isn’t a link: two pages have that name.'],
    ['Run![[Salt]]', '“![[Salt]]” isn’t a link: there is a “!” before it.'],
    ['Run![[Nobody]]', '“![[Nobody]]” isn’t a link: no page has that name.'],
    ['[[The [old] inn]]', '“[[The [old] inn]]” isn’t a link: it has brackets inside.'],
    ['[[the inn [old]]]', '“[[the inn [old]]]” isn’t a link: it has brackets inside.'],
    ['[[Salt\\Ash]]', '“[[Salt\\Ash]]” isn’t a link: it has a backslash inside.'],
  ])('say why: %s', (text, note) => {
    expect(notes(text)).toEqual([note]);
  });

  it.each([
    'Ask [[Salt]] and [the \\[[old\\]] sea](page:sa).',
    '[[[Salt]]]',
    'open [[ and [[Salt]]',
    '\\[[Salt]] \\[[Nobody]]',
    '[[Nobody]](https://example.test)',
    '[[Nobody',
    '[[ ]] []',
    '[[one\ntwo]]',
  ])('say nothing about %s', text => {
    expect(notes(text)).toEqual([]);
  });

  it('wait until the caret has left', () => {
    expect(notes('a [[Nobody]] b', 6)).toEqual([]);
    expect(notes('a [[Nobody]] b', 12)).toEqual([]);
    expect(notes('a [[Nobody]] b', 13)).toHaveLength(1);
  });

  it('say the same only once, and no more than three', () => {
    expect(notes('[[a]] [[a]]')).toHaveLength(1);
    expect(notes('[[a]] [[b]] [[c]] [[d]]')).toHaveLength(3);
  });

  it('take no time worth naming for a text made to be slow', () => {
    const start = performance.now();
    for (const piece of ['[', '[[', '[[a', ']', '[[]', '!']) notes(`[[${piece.repeat(20_000 / piece.length)}`);

    expect(performance.now() - start).toBeLessThan(1000);
  });
});
