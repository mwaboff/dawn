import { GmJournalLine, GmJournalPage, GmJournalPageSummary, GmJournalPart, GmJournalPin, JournalAudience, JournalAudienceChange, JournalAudienceState, JournalPlayer } from '../../../models/journal-api.model';
import { quoted } from '../quoted';
import { EVERYONE, compareReaders, isFor, isSameAudience, onlyFor, playersIn } from './audience-changes';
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

/** Of several states of one thing the last one counts. */
export function audienceIn(states: readonly JournalAudienceState[], id: string, otherwise: JournalAudience): JournalAudience {
  return states.filter(state => state.id === id).at(-1)?.audience ?? otherwise;
}

/** Who sees a page and each thing on it. */
export function statesOn({ id, audience, parts, pins }: GmJournalPage): JournalAudienceState[] {
  return [
    { type: 'PAGE', id, audience },
    ...parts.map((part): JournalAudienceState => ({ type: 'PART', id: part.id, audience: part.audience })),
    ...pins.map((pin): JournalAudienceState => ({ type: 'PIN', id: pin.id, audience: pin.audience })),
  ];
}

export function withAudiences(page: GmJournalPage, states: readonly JournalAudienceState[]): GmJournalPage {
  const audienceOf = (id: string, now: JournalAudience) => audienceIn(states, id, now);
  const isPageSame = isSameAudience(audienceOf(page.id, page.audience), page.audience);
  return {
    ...page,
    audience: audienceOf(page.id, page.audience),
    parts: page.parts.map(part => ({ ...part, audience: audienceOf(part.id, part.audience) })),
    lines: page.lines.map(line => {
      const audience = audienceOf(line.id, line.audience);
      return { ...line, audience, readers: isPageSame && isSameAudience(audience, line.audience) ? line.readers : undefined };
    }),
    pins: page.pins.map(pin => {
      const audience = audienceOf(pin.id, pin.audience);
      return { ...pin, audience, readers: isPageSame && isSameAudience(audience, pin.audience) ? pin.readers : undefined };
    }),
  };
}

/** The page after a change, if it was about this one. What changed nothing doesn't say either that the page is as it is here. */
export function withChange(page: GmJournalPage, { now, readers }: Pick<JournalAudienceChange, 'now' | 'readers'>): GmJournalPage {
  const isAbout = now.some(({ id }) => id === page.id || thingsOn(page).some(thing => thing.id === id));
  return isAbout ? { ...withAudiences(page, now), readers } : page;
}

/** “In the cellar”, or "this part" if it has no heading. */
export function nameOnPage(page: GmJournalPage, id: string): string {
  if (id === page.id) return quoted(page.title);
  if (page.lines.some(line => line.id === id)) return 'this line';
  const pin = page.pins.find(other => other.id === id);
  if (pin) return pin.label ? quoted(pin.label) : 'this pin';
  const heading = page.parts.find(part => part.id === id)?.heading;
  return heading ? quoted(heading) : 'this part';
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

/** @returns null if nobody sees more or less of these things than before, nor of the page's name */
export function describeSharing(
  before: GmJournalPage, now: GmJournalPage, ids: readonly string[], context: SharingContext,
): { text: string; warnings: readonly string[]; isWider: boolean } | null {
  const { players } = context;
  const changes = ids.map(id => ({ id, ...compareReaders(readersOf(before, id), readersOf(now, id), players) }));
  const wider = changes.filter(({ gained }) => gained.kind !== 'GM');
  const narrower = changes.filter(({ lost }) => lost.kind !== 'GM');

  if (wider.length > 1) return { text: `${wider.length} parts can be seen by more players now.`, warnings: [], isWider: true };
  if (wider.length === 0 && narrower.length > 1) return { text: `${narrower.length} parts can be seen by fewer players now.`, warnings: [], isWider: false };

  const names = ids.length === 1 ? onlyName(before, now, ids[0], players) : [];
  if (wider.length === 1) {
    const [{ id, gained, lost }] = wider;
    const hasPageToo = id !== now.id && compareReaders(before.audience, now.audience, players).gained.kind !== 'GM';
    const sentences = [`${readersInSentence(gained, players)} can see ${nameOnPage(now, id)} now${hasPageToo ? (isOnMap(now) ? ', and its map' : ', and the name of its page') : ''}.`];
    if (lost.kind !== 'GM') sentences.push(`It is hidden from ${readersInSentence(lost, players)}.`);
    return { text: [...sentences, ...names].join(' '), warnings: warningsAbout(now, id, context), isWider: true };
  }
  if (narrower.length === 1) {
    const [{ id, lost }] = narrower;
    const name = nameOnPage(now, id);
    const whom = lost.kind === 'ALL' ? 'everyone' : readersInSentence(lost, players);
    return { text: [`${name.charAt(0).toUpperCase()}${name.slice(1)} is hidden from ${whom}.`, ...names].join(' '), warnings: [], isWider: false };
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
  if (id === page.id) return page.audience;
  const thing = thingsOn(page).find(other => other.id === id);
  return thing ? partReaders(page.audience, thing.audience) : { kind: 'GM' };
}
