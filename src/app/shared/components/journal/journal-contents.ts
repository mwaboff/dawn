import {
  GmJournalIndex, GmJournalPage, JournalAudience, JournalCharacter, JournalCharacterEntry, JournalIndex, JournalNewsItem, JournalNpc, JournalPage,
  JournalPageKind, JournalPageSummary, JournalPlayer, JournalSearchHit, JournalSession,
} from '../../models/journal-api.model';

/** What a reader and a GM are sent, as far as the reading views care. */
export type AnyJournalIndex = JournalIndex | GmJournalIndex;
export type AnyJournalPage = JournalPage | GmJournalPage;
/** `audience` only for a GM: who sees the part where the words stand, or else the page. */
export type AnyJournalSearchHit = JournalSearchHit & { readonly audience?: JournalAudience };

export type JournalSectionId =
  | 'sessions' | 'people' | 'places' | 'maps' | 'quests' | 'history' | 'characters' | 'pictures' | 'frame' | 'other';

export interface JournalSection {
  readonly id: JournalSectionId;
  readonly title: string;
  readonly kind: JournalPageKind;
  /** The shape of its cards, for a section that shows pictures. */
  readonly cards?: 'portrait' | 'wide';
}

interface KindOfPage {
  readonly section: Omit<JournalSection, 'kind'>;
  /** Its name where a GM begins a page. Null for one that isn't begun with "New". */
  readonly newLabel: string | null;
  /** The page is its picture, with a title and no text. */
  readonly isOnlyPicture: boolean;
  /** It can be about an NPC or a character, and leads to their sheet. */
  readonly hasSheet: boolean;
}

/** What tells the kinds of pages apart, in the order of the list and of "New". */
const KINDS: Record<JournalPageKind, KindOfPage> = {
  SESSION: { section: { id: 'sessions', title: 'Sessions' }, newLabel: null, isOnlyPicture: false, hasSheet: false },
  PERSON: { section: { id: 'people', title: 'People', cards: 'portrait' }, newLabel: 'Person', isOnlyPicture: false, hasSheet: true },
  PLACE: { section: { id: 'places', title: 'Places', cards: 'wide' }, newLabel: 'Place', isOnlyPicture: false, hasSheet: false },
  MAP: { section: { id: 'maps', title: 'Maps', cards: 'wide' }, newLabel: 'Map', isOnlyPicture: true, hasSheet: false },
  QUEST: { section: { id: 'quests', title: 'Quests' }, newLabel: 'Quest', isOnlyPicture: false, hasSheet: false },
  HISTORY: { section: { id: 'history', title: 'History' }, newLabel: 'History', isOnlyPicture: false, hasSheet: false },
  CHARACTER: { section: { id: 'characters', title: 'Characters', cards: 'portrait' }, newLabel: null, isOnlyPicture: false, hasSheet: true },
  PICTURE: { section: { id: 'pictures', title: 'Pictures', cards: 'wide' }, newLabel: 'Picture', isOnlyPicture: true, hasSheet: false },
  FRAME: { section: { id: 'frame', title: 'Campaign frame' }, newLabel: 'Campaign frame', isOnlyPicture: false, hasSheet: false },
  OTHER: { section: { id: 'other', title: 'Other' }, newLabel: 'Other', isOnlyPicture: false, hasSheet: false },
};
const ALL_KINDS = Object.entries(KINDS) as [JournalPageKind, KindOfPage][];

/** In the order of the list. */
export const JOURNAL_SECTIONS: readonly JournalSection[] = ALL_KINDS.map(([kind, { section }]) => ({ ...section, kind }));

/** What a GM can begin with "New". */
export const WRITABLE_KINDS = ALL_KINDS.flatMap(([kind, { newLabel }]) => (newLabel ? [{ kind, label: newLabel }] : []));

/** `audience` only for a GM. */
type ListedPage = JournalPageSummary & { readonly audience?: JournalAudience };

/** One thing in a section: a page, or a character that has none yet. */
export interface JournalEntry {
  readonly title: string;
  readonly line?: string;
  readonly page?: ListedPage;
  readonly character?: JournalCharacterEntry;
}

export function sectionById(id: JournalSectionId): JournalSection {
  return JOURNAL_SECTIONS.find(section => section.id === id)!;
}

export function sectionOfKind(kind: JournalPageKind): JournalSectionId {
  return kindOf(kind).section.id;
}

/** The heading while a page is being begun: "New person". */
export function headingOfNew(kind: JournalPageKind): string {
  const { newLabel } = kindOf(kind);
  return newLabel && kind !== 'OTHER' ? `New ${newLabel.toLowerCase()}` : 'New page';
}

export function isOnlyPicture(kind: JournalPageKind): boolean {
  return kindOf(kind).isOnlyPicture;
}

export function hasSheet(kind: JournalPageKind): boolean {
  return kindOf(kind).hasSheet;
}

/** The server can be newer than the app that is open here, and send a kind that the app doesn't know. That is one of the others. */
function kindOf(kind: JournalPageKind): KindOfPage {
  return KINDS[kind] ?? KINDS.OTHER;
}

/** Whether it is what only a GM is sent. */
export function isGmPage(page: AnyJournalPage | null): page is GmJournalPage {
  return page !== null && 'version' in page;
}

export function isGmIndex(index: AnyJournalIndex | null): index is GmJournalIndex {
  return index !== null && 'npcs' in index;
}

export function findPage(index: AnyJournalIndex, pageId: string): JournalPageSummary | undefined {
  return index.pages.find(page => page.id === pageId);
}

/** The NPCs that a page can be linked to: no other page has them. */
export function npcsWithoutPage(index: GmJournalIndex, pageId: string | null = null): JournalNpc[] {
  const taken = new Set(index.pages.filter(page => page.id !== pageId).map(page => page.npc?.sheetId));
  return index.npcs.filter(npc => !taken.has(npc.sheetId));
}

/** Only a player has news. */
export function newsOf(index: AnyJournalIndex): readonly JournalNewsItem[] {
  return isGmIndex(index) ? [] : index.news;
}

export function isNewPage(index: AnyJournalIndex, pageId: string): boolean {
  return findPage(index, pageId)?.isNew === true || newsOf(index).some(item => item.pageId === pageId);
}

/**
 * Whether the page is new, and somebody who looks at it on the table sees all that is new on it. What only some have isn't
 * there. The news name that first and are cut short, so if all of them are such things, a page they don't name may be one too.
 */
export function isAllNewOnTable(index: AnyJournalIndex, pageId: string): boolean {
  if (!isNewPage(index, pageId)) return false;
  const news = newsOf(index);
  const item = news.find(one => one.pageId === pageId);
  return item ? !item.forYou : news.some(({ forYou }) => !forYou);
}

export function runningSession(index: AnyJournalIndex): JournalPageSummary | undefined {
  return index.pages.find(page => page.session?.running);
}

/** For the names of those who see something. Only a GM is sent them. */
export function playersOf(index: AnyJournalIndex | null): readonly JournalPlayer[] {
  return isGmIndex(index) ? index.players : [];
}

/** What a section holds, in the server's order. The running session isn't in one: it stands alone as "Tonight". */
export function entriesOf(index: AnyJournalIndex, section: JournalSection): JournalEntry[] {
  const pages: ListedPage[] = index.pages.filter(page => sectionOfKind(page.kind) === section.id && !page.session?.running);
  if (section.id !== 'characters') return pages.map(page => ({ title: page.title, line: page.summary, page }));

  const characters = index.characters.map(character => {
    const page = pages.find(({ id }) => id === character.pageId);
    return { title: character.name, line: page?.summary ?? describeCharacter(character), page, character };
  });
  const ofFormerCharacters = pages.filter(page => !characters.some(character => character.page === page));
  return [...characters, ...ofFormerCharacters.map(page => ({ title: page.title, line: page.summary, page }))];
}

/** "Elf Ranger, Wildborne, level 3" */
export function describeCharacter({ ancestry, className, community, level }: JournalCharacter): string {
  const kin = [ancestry, className].filter(Boolean).join(' ');
  return sentence([kin, community, `level ${level}`]);
}

/** "Session 5, December 14", without what the title says already. */
export function describeSession(title: string, { number, date }: JournalSession): string {
  const name = `Session ${number}`;
  return sentence([title === name ? '' : name, date && describeDay(date)]);
}

function sentence(parts: (string | undefined)[]): string {
  const text = parts.filter(Boolean).join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "December 14". A day without a time belongs to no time zone. */
export function describeDay(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
}
