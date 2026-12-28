import { describe, expect, it } from 'vitest';

import { GmJournalPage, JournalAudience } from '../../../models/journal-api.model';
import { ALL, GM, gmJournalPage, journalEntry, some } from '../../../testing/journal-samples';
import { atStart, describeSharing, goesWith, nameOfRecap, nameOnPage, seenOn, statesOn, staysWith, withAudiences, withChange } from './describe-sharing';

const players = [
  { userId: 7, name: 'sam', characterNames: ['Tam Reed'] },
  { userId: 8, name: 'ada', characterNames: ['Nim Ashe'] },
  { userId: 9, name: 'kim', characterNames: [] },
];
const pages = [{ ...journalEntry('hidden'), audience: GM }];

function page(audience: JournalAudience, cellar: JournalAudience, roof: JournalAudience = ALL): GmJournalPage {
  return gmJournalPage('inn', {
    title: 'The inn', audience,
    parts: [{ id: 'cellar', heading: 'In the cellar', text: 'Barrels', audience: cellar }, { id: 'roof', text: 'See [Silas](page:hidden)', audience: roof }],
  });
}

describe('withChange', () => {
  it('takes over who reads the page only from a change that was about it', () => {
    const before = page(GM, ALL, GM);
    const now = [{ type: 'PART' as const, id: before.parts[1].id, audience: ALL }];

    expect(withChange(before, { now, readers: 'new' })).toMatchObject({ readers: 'new', parts: [{}, { audience: ALL }] });
    expect(withChange(before, { now: [], readers: 'new' })).toBe(before);
    expect(withChange(before, { now: [{ ...now[0], id: 'elsewhere' }], readers: 'new' })).toBe(before);
  });
});

describe('nameOnPage', () => {
  const { parts: [cellar, roof], ...inn } = page(ALL, GM);

  it('knows the recap of a session, which is its only part without a heading', () => {
    const session = { ...inn, kind: 'SESSION' as const, parts: [roof] };
    expect(nameOnPage(session, 'roof')).toBe('the recap');
    expect(nameOnPage({ ...session, kind: 'PLACE' }, 'roof')).toBe('this part');
    expect(nameOnPage({ ...session, parts: [cellar] }, 'cellar')).toBe('“In the cellar”');
  });

  it('calls none of several parts the recap', () => {
    const session = { ...inn, kind: 'SESSION' as const, parts: [{ ...cellar, heading: undefined }, roof] };
    expect(session.parts.map(({ id }) => nameOnPage(session, id))).toEqual(['this part', 'this part']);
  });

  it('has one name for all that is known to be the recap', () => {
    const session = page(ALL, GM);
    expect(atStart(nameOfRecap(session, ['roof']))).toBe('The recap');
    expect(nameOfRecap(session, ['cellar'])).toBe('“In the cellar”');
    expect(nameOfRecap(session, ['cellar', 'roof'])).toBe('the recap');
  });
});

describe('describeSharing', () => {
  const say = (before: GmJournalPage, now: GmJournalPage, ...ids: string[]) => describeSharing(before, now, ids, { players, pages })?.text ?? null;

  it.each<[string, string | null, GmJournalPage, GmJournalPage, string]>([
    ['a part for one', 'Tam Reed can see “In the cellar” now.', page(ALL, GM), page(ALL, some(7)), 'cellar'],
    ['a part that brings its page', 'Tam Reed can see “In the cellar” now, and the name of its page.', page(GM, ALL), page(some(7), some(7), GM), 'cellar'],
    ['a part for everyone', 'Everyone can see “In the cellar” now.', page(ALL, some(7)), page(ALL, ALL), 'cellar'],
    ['a player without a character', 'kim can see “In the cellar” now.', page(ALL, some(7)), page(ALL, some(7, 9)), 'cellar'],
    ['a part taken from one', '“In the cellar” is hidden from Nim Ashe.', page(ALL, some(7, 8)), page(ALL, some(7)), 'cellar'],
    ['a part taken from all', '“In the cellar” is hidden from everyone.', page(ALL, some(7, 8)), page(ALL, GM), 'cellar'],
    ['a part that went from one to another', 'Nim Ashe can see “In the cellar” now. It is hidden from Tam Reed.', page(ALL, some(7)), page(ALL, some(8)), 'cellar'],
    ['the page itself', '“The inn” is hidden from everyone.', page(ALL, ALL), page(GM, ALL), 'inn'],
    ['a part that nobody got to see', null, page(GM, ALL), page(GM, GM), 'cellar'],
  ])('tells of %s', (_, expected, before, now, id) => {
    expect(say(before, now, id)).toBe(expected);
  });

  it('tells of several parts as one if they have a name together, with what the links in all of them give away', () => {
    const [before, now] = [page(ALL, GM, GM), page(ALL, ALL, ALL)];
    const context = { players, pages };
    expect(describeSharing(before, now, ['cellar', 'roof'], context, 'the recap')).toMatchObject({
      text: 'Everyone can see the recap now.', warnings: ['Everyone can read “Silas” in it, but can’t open that page.'],
    });
    expect(describeSharing(now, before, ['cellar', 'roof'], context, 'the recap')!.text).toBe('The recap is hidden from everyone.');
  });

  it('adds what a link in it gives away', () => {
    expect(describeSharing(page(ALL, GM, GM), page(ALL, GM, some(7)), ['roof'], { players, pages })).toMatchObject({
      text: 'Tam Reed can see this part now.', warnings: ['Tam Reed can read “Silas” in it, but can’t open that page.'],
    });
  });

  it('counts several parts', () => {
    expect(say(page(ALL, GM, GM), page(ALL, ALL, some(7)), 'cellar', 'roof')).toBe('2 parts can be seen by more players now.');
    expect(say(page(ALL, ALL, ALL), page(ALL, GM, GM), 'cellar', 'roof')).toBe('2 parts can be seen by fewer players now.');
  });
});

describe('withAudiences', () => {
  it('forgets the `readers` of a line that others have now, or whose page they have, and keeps the rest', () => {
    const before = { ...page(ALL, GM), lines: ['a', 'b'].map(id => ({ id, text: id, audience: GM, at: '', live: false, step: 0, readers: 'old' })) };
    const readersOf = (id: string) => withAudiences(before, [{ type: 'PART', id, audience: some(7) }]).lines.map(({ readers }) => readers);
    expect(readersOf('a')).toEqual([undefined, 'old']);
    expect(withAudiences(before, [{ type: 'PAGE', id: before.id, audience: some(7) }]).lines.map(({ readers }) => readers)).toEqual([undefined, undefined]);
  });

  it('takes over the new stamps, and forgets those of what has changed without one', () => {
    const before = { ...page(GM, ALL), stamp: 'p1' };
    before.parts = before.parts.map(part => ({ ...part, stamp: `${part.id}1` }));
    const [first, ...others] = before.parts.map(({ id }) => id);
    const seen = (states: Parameters<typeof withAudiences>[1]) => seenOn(withAudiences(before, states));

    expect(seen([])).toEqual({ [before.id]: 'p1', ...Object.fromEntries([first, ...others].map(id => [id, `${id}1`])) });
    expect(seen([{ type: 'PART', id: first, audience: some(7), stamp: 'new' }])).toMatchObject({ [before.id]: 'p1', [first]: 'new' });
    expect(seen([{ type: 'PART', id: first, audience: some(7) }])[first]).toBe('');
    // It is so already, and what the screen has was loaded for that.
    expect(seen([{ type: 'PART', id: first, audience: ALL, stamp: 'old' }])[first]).toBe(`${first}1`);
  });

  it('takes the last of several states of one thing', () => {
    const now = withAudiences(page(GM, GM), [{ type: 'PART', id: 'cellar', audience: some(7) }, { type: 'PART', id: 'cellar', audience: ALL }]);

    expect(now.parts.map(({ audience }) => audience)).toEqual([ALL, ALL]);
    expect(now.audience).toEqual(GM);
  });
});

describe('what goes with a page and what stays', () => {
  const pageOf = (...parts: [string, JournalAudience, string?][]) => gmJournalPage('inn', {
    title: 'The inn', audience: GM, parts: parts.map(([text, audience, heading], i) => ({ id: `p${i}`, text, audience, heading })),
  });

  it('has each part by its heading, or else by its first words', () => {
    const inn = pageOf(['Barrels', ALL, 'In the cellar'], ['**He** is the [captain](page:hidden)’s\n- brother', ALL], ['The door is a mimic.', GM], ['A key', some(8)]);
    expect(goesWith(inn)).toEqual(['Goes with the page: “In the cellar”, “He is the captain’s brother”.']);
    expect(staysWith(inn, players)).toEqual(['Stays GM only: “The door is a mimic”.', 'Stays with Nim Ashe: “A key”.']);
  });

  it('cuts a long text, and has a word for one that is only a picture', () => {
    expect(goesWith(pageOf(['![](picture:door)', ALL], ['The old ferryman takes everybody across but the ones he knows.', ALL])))
      .toEqual(['Goes with the page: a picture, “The old ferryman takes everybody across…”.']);
  });

  it('is said of a single part, too, but not of an empty page', () => {
    expect(goesWith(pageOf(['Barrels', ALL]))).toEqual(['Goes with the page: “Barrels”.']);
    expect(goesWith(pageOf())).toEqual([]);
  });

  it('counts lines', () => {
    const line = (id: string, audience: JournalAudience) => ({ id, text: 'Bells', audience, at: '', step: 0 });
    const evening = { ...pageOf(['A recap', GM, 'Recap']), lines: [line('a', ALL), line('b', ALL), line('c', GM)] };
    expect(goesWith(evening)).toEqual(['Goes with the page: 2 lines.']);
    expect(staysWith(evening, players)).toEqual(['Stays GM only: “Recap”, 1 line.']);
  });
});

describe('a map with pins', () => {
  const map = (audience: JournalAudience, bell: JournalAudience, inn: JournalAudience = GM) => gmJournalPage('harbor', {
    kind: 'MAP', title: 'The harbor', audience, parts: [],
    pins: [
      { id: 'bell', x: .1, y: .1, sign: 'BELL', label: 'The bell', audience: bell, link: { id: 'hidden', kind: 'PLACE', title: 'Under the bell' }, readers: 'known' },
      { id: 'inn', x: .2, y: .2, sign: 'INN', audience: inn, readers: 'known' },
    ],
  });
  const say = (before: GmJournalPage, now: GmJournalPage, id: string) => describeSharing(before, now, [id], { players, pages });

  it('names the pin, the map that comes with it, and what doesn’t open', () => {
    expect(say(map(ALL, GM), map(ALL, ALL), 'bell')).toMatchObject({ text: 'Everyone can see “The bell” now.', warnings: ['Players can’t open “Under the bell” from the map.'] });
    expect(say(map(GM, GM), map(some(7), GM, some(7)), 'inn')).toMatchObject({ text: 'Tam Reed can see this pin now, and its map.', warnings: [] });
  });

  it('says that the map stays with whoever loses its last pin', () => {
    expect(say(map(some(7), some(7)), map(some(7), GM), 'bell')?.text).toContain('Tam Reed still has the map.');
  });

  it('has the lines of an evening among its things', () => {
    const line = { id: 'line', text: '', audience: some(8), at: '', step: 0 };
    expect(statesOn({ ...map(ALL, GM), pins: [], lines: [line] })).toEqual([{ type: 'PAGE', id: 'harbor', audience: ALL }, { type: 'PART', id: 'line', audience: some(8) }]);
  });

  it('says of each thing on it what it is', () => {
    expect(statesOn(map(ALL, GM, some(7)))).toEqual([
      { type: 'PAGE', id: 'harbor', audience: ALL }, { type: 'PIN', id: 'bell', audience: GM }, { type: 'PIN', id: 'inn', audience: some(7) },
    ]);
  });

  it('says how many of its pins don’t open with it', () => {
    expect(staysWith(map(GM, GM, some(7)), players)).toEqual(['Stays GM only: 1 pin.', 'Stays with Tam Reed: 1 pin.']);
    expect(staysWith(map(ALL, GM, GM), players)).toEqual(['Stays GM only: 2 pins.']);
    expect(staysWith(map(ALL, ALL, ALL), players)).toEqual([]);
    expect(goesWith(map(GM, ALL, ALL))).toEqual(['Goes with the map: 2 pins.']);
    expect(goesWith(map(GM, GM, ALL))).toEqual(['Goes with the map: 1 pin.']);
    expect(goesWith(map(GM, GM, GM))).toEqual([]);
  });

  it('forgets the readers of a pin that has others now, and keeps those of the rest', () => {
    const readers = (states: Parameters<typeof withAudiences>[1]) => withAudiences(map(ALL, ALL), states).pins.map(pin => pin.readers);
    expect(readers([{ type: 'PIN', id: 'bell', audience: GM }])).toEqual([undefined, 'known']);
    expect(readers([{ type: 'PAGE', id: 'harbor', audience: some(7) }])).toEqual([undefined, undefined]);
    expect(readers([])).toEqual(['known', 'known']);
  });
});
