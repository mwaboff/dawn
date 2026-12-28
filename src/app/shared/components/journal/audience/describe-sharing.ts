import { GmJournalLine, GmJournalPage, GmJournalPageSummary, GmJournalPart, GmJournalPin, JournalAudience, JournalAudienceChange, JournalAudienceState, JournalAudienceTarget, JournalPlayer, SeenStamps } from '../../../models/journal-api.model';
import { quoted } from '../quoted';
import { EVERYONE, GM_ONLY, compareReaders, isFor, isSameAudience, onlyFor, playersIn } from './audience-changes';
import { readersHave, readersInSentence } from './audience-words';
import { closedLinkWarnings, closedPinWarnings } from './closed-links';
import { partReaders } from './part-readers';

/** Who may be named, and which pages a text can lead to. */
export interface SharingContext {
  readonly players: readonly JournalPlayer[];
  readonly pages: readonly GmJournalPageSummary[];
}

/** What has an audience of its own on a page. */
export function thingsOn({ parts, lines, pins }: GmJournalPage): (GmJournalPart | GmJournalLine | GmJournalPin)[] {
  return [...parts, ...lines, ...pins];
}

/** Who a page, or a thing on it, is for by itself. Only for the GM if it is there no more. */
export function audienceOf(page: GmJournalPage, id: string): JournalAudience {
  return id === page.id ? page.audience : thingsOn(page).find(thing => thing.id === id)?.audience ?? GM_ONLY;
}

/** What the server calls it. A line is a part of its page too. */
export function typeOn(page: GmJournalPage, id: string): JournalAudienceTarget {
  if (id === page.id) return 'PAGE';
  return page.pins.some(pin => pin.id === id) ? 'PIN' : 'PART';
}

/** Of several states of one thing the last one counts. */
export function audienceIn(states: readonly JournalAudienceState[], id: string, otherwise: JournalAudience): JournalAudience {
  return states.filter(state => state.id === id).at(-1)?.audience ?? otherwise;
}

/** Who sees a page and each thing on it. */
export function statesOn(page: GmJournalPage): JournalAudienceState[] {
  return [page, ...thingsOn(page)].map(({ id, audience }) => ({ type: typeOn(page, id), id, audience }));
}

/**
 * What the screen shows of a page, for the server to compare. All that gives something to players sends this. Without a stamp the
 * screen may show something old, so the server gets one that fits nothing.
 */
export function seenOn(page: GmJournalPage): SeenStamps {
  return Object.fromEntries([page, ...thingsOn(page)].map(({ id, stamp = '' }) => [id, stamp]));
}

/** What a page and each thing on it say, by their IDs. Not who sees them. */
export function wordsOn({ id, title, summary, picture, parts, lines, pins }: GmJournalPage): Map<string, string> {
  const things = new Map([
    ...parts.map(part => [part.id, JSON.stringify([part.heading, part.text])] as const),
    ...lines.map(line => [line.id, line.text] as const),
    ...pins.map(pin => [pin.id, JSON.stringify([pin.label, pin.sign, pin.x, pin.y, pin.link?.id])] as const),
  ]);
  return things.set(id, JSON.stringify([title, summary, picture?.id, ...things]));
}

export function withAudiences(page: GmJournalPage, states: readonly JournalAudienceState[]): GmJournalPage {
  const now = <T extends { id: string; audience: JournalAudience; stamp?: string }>(thing: T): T => {
    const audience = audienceIn(states, thing.id, thing.audience);
    const known = isSameAudience(audience, thing.audience) ? thing.stamp : undefined;
    return { ...thing, audience, stamp: known ?? states.filter(({ id }) => id === thing.id).at(-1)?.stamp };
  };
  const isPageSame = isSameAudience(now(page).audience, page.audience);
  // What the server said of the readers is not true any more once others have it.
  const withReaders = <T extends { id: string; audience: JournalAudience; readers?: string }>(thing: T): T => {
    const isSame = isPageSame && isSameAudience(now(thing).audience, thing.audience);
    return { ...now(thing), readers: isSame ? thing.readers : undefined };
  };
  return { ...now(page), parts: page.parts.map(now), lines: page.lines.map(withReaders), pins: page.pins.map(withReaders) };
}

/** The page after a change, if it was about this one. What changed nothing doesn't say either that the page is as it is here. */
export function withChange(page: GmJournalPage, { now, readers }: Pick<JournalAudienceChange, 'now' | 'readers'>): GmJournalPage {
  const isAbout = now.some(({ id }) => id === page.id || thingsOn(page).some(thing => thing.id === id));
  return isAbout ? { ...withAudiences(page, now), readers } : page;
}

/** “In the cellar”, or "this part" if it has no heading. The only one of a session is its recap; of several it can be any. */
export function nameOnPage(page: GmJournalPage, id: string): string {
  if (id === page.id) return quoted(page.title);
  if (page.lines.some(line => line.id === id)) return 'this line';
  const pin = page.pins.find(other => other.id === id);
  if (pin) return pin.label ? quoted(pin.label) : 'this pin';
  const heading = page.parts.find(part => part.id === id)?.heading;
  if (heading) return quoted(heading);
  return page.kind === 'SESSION' && page.parts.length === 1 ? 'the recap' : 'this part';
}

/** The recap of a session, which can have several parts once lines were hidden in it. */
export function nameOfRecap({ parts }: GmJournalPage, ids: readonly string[]): string {
  const heading = ids.length === 1 && parts.find(({ id }) => id === ids[0])?.heading;
  return heading ? quoted(heading) : 'the recap';
}

export function atStart(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** What the readers of a page, or of one thing on it, read. */
export function textsOn(page: GmJournalPage, id: string): { text: string; readers: JournalAudience }[] {
  return [...page.parts, ...page.lines]
    .filter(thing => id === page.id || thing.id === id)
    .map(({ text, audience }) => ({ text, readers: partReaders(page.audience, audience) }));
}

/** What the readers of a page, or of one thing on it, are told about and can't open. */
export function warningsAbout(page: GmJournalPage, id: string, { players, pages }: SharingContext): string[] {
  const pins = page.pins
    .filter(pin => id === page.id || pin.id === id)
    .map(({ link, audience }) => ({ link, readers: partReaders(page.audience, audience) }));
  return [...closedLinkWarnings(textsOn(page, id), pages, players, 'in it'), ...closedPinWarnings(pins, pages, players)];
}

/**
 * @param name of all these things together, if they have one and were given or hidden as one
 * @returns null if nobody sees more or less of these things than before, nor of the page's name
 */
export function describeSharing(
  before: GmJournalPage, now: GmJournalPage, ids: readonly string[], context: SharingContext, name?: string,
): { text: string; warnings: readonly string[]; isWider: boolean } | null {
  const { players } = context;
  const changes = ids.map(id => ({ id, ...compareReaders(readersOf(before, id), readersOf(now, id), players) }));
  const wider = changes.filter(({ gained }) => gained.kind !== 'GM');
  const narrower = changes.filter(({ lost }) => lost.kind !== 'GM');

  if (wider.length > 1 && !name) return { text: `${wider.length} parts can be seen by more players now.`, warnings: [], isWider: true };
  if (wider.length === 0 && narrower.length > 1 && !name) return { text: `${narrower.length} parts can be seen by fewer players now.`, warnings: [], isWider: false };

  const names = ids.length === 1 ? onlyName(before, now, ids[0], players) : [];
  if (wider.length > 0) {
    const [{ id, gained, lost }] = wider;
    const hasPageToo = id !== now.id && compareReaders(before.audience, now.audience, players).gained.kind !== 'GM';
    const sentences = [`${readersInSentence(gained, players)} can see ${name ?? nameOnPage(now, id)} now${hasPageToo ? (isOnMap(now) ? ', and its map' : ', and the name of its page') : ''}.`];
    if (lost.kind !== 'GM') sentences.push(`It is hidden from ${readersInSentence(lost, players)}.`);
    const warnings = new Set(wider.flatMap(change => warningsAbout(now, change.id, context)));
    return { text: [...sentences, ...names].join(' '), warnings: [...warnings], isWider: true };
  }
  if (narrower.length > 0) {
    const [{ id, lost }] = narrower;
    const whom = lost.kind === 'ALL' ? 'everyone' : readersInSentence(lost, players);
    return { text: [`${atStart(name ?? nameOnPage(now, id))} is hidden from ${whom}.`, ...names].join(' '), warnings: [], isWider: false };
  }
  return names.length > 0 ? { text: names[0], warnings: [], isWider: false } : null;
}

/** What has pins is a map, and whoever has that sees the picture. */
function isOnMap({ kind }: GmJournalPage): boolean {
  return kind === 'MAP';
}

/** What doesn't open with a page: "Stays GM only: “What it means”." Pins are only counted, because a map can have many. */
export function staysWith(page: GmJournalPage, players: readonly JournalPlayer[]): string[] {
  const names = new Map<string, Set<string>>();
  for (const { id, heading, audience } of page.parts) {
    if (audience.kind === 'ALL') continue;
    const words = readersInSentence(audience, players);
    names.set(words, (names.get(words) ?? new Set()).add(heading ? nameOnPage(page, id) : 'a part without a heading'));
  }
  const pins = page.pins.filter(({ audience }) => audience.kind !== 'ALL').map(({ audience }) => readersInSentence(audience, players));
  for (const words of new Set(pins)) {
    const count = pins.filter(other => other === words).length;
    names.set(words, (names.get(words) ?? new Set()).add(count === 1 ? '1 pin' : `${count} pins`));
  }
  return [...names].map(([words, things]) => `Stays ${words === 'GM only' ? words : `with ${words}`}: ${[...things].join(', ')}.`);
}

/** Who came to the page for a part, or has lost it, and now has nothing of the page but its name. That can be a secret too. */
function onlyName(before: GmJournalPage, now: GmJournalPage, id: string, players: readonly JournalPlayer[]): string[] {
  if (id === now.id) return [];
  const things = thingsOn(now).map(thing => readersOf(now, thing.id));
  const left = playersIn(now.audience, players)
    .filter(userId => isFor(readersOf(before, id), userId) || !isFor(before.audience, userId))
    .filter(userId => !things.some(readers => isFor(readers, userId)));
  if (left.length === 0) return [];
  const who = now.audience.kind === 'ALL' && left.length === players.length ? EVERYONE : onlyFor(left);
  return [`${readersHave(who, players, 'still ')} ${isOnMap(now) ? 'the map' : 'the name of the page'}.`];
}

/** Who sees a page, or a thing on it. */
export function readersOf(page: GmJournalPage, id: string): JournalAudience {
  return id === page.id ? page.audience : partReaders(page.audience, audienceOf(page, id));
}
