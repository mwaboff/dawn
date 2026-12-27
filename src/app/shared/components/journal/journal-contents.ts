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

/** In the order of the list. */
export const JOURNAL_SECTIONS: readonly JournalSection[] = [
  { id: 'sessions', title: 'Sessions', kind: 'SESSION' },
  { id: 'people', title: 'People', kind: 'PERSON', cards: 'portrait' },
  { id: 'places', title: 'Places', kind: 'PLACE', cards: 'wide' },
  { id: 'maps', title: 'Maps', kind: 'MAP', cards: 'wide' },
  { id: 'quests', title: 'Quests', kind: 'QUEST' },
  { id: 'history', title: 'History', kind: 'HISTORY' },
  { id: 'characters', title: 'Characters', kind: 'CHARACTER', cards: 'portrait' },
  { id: 'pictures', title: 'Pictures', kind: 'PICTURE', cards: 'wide' },
  { id: 'frame', title: 'Campaign frame', kind: 'FRAME' },
  { id: 'other', title: 'Other', kind: 'OTHER' },
];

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

export function sectionOfKind(kind: JournalPageKind): JournalSection {
  return JOURNAL_SECTIONS.find(section => section.kind === kind)!;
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
  return 'news' in index ? index.news : [];
}

export function runningSession(index: AnyJournalIndex): JournalPageSummary | undefined {
  return index.pages.find(page => page.session?.running);
}

/** The page is its picture, with a title and no text. */
export function isOnlyPicture(kind: JournalPageKind): boolean {
  return kind === 'PICTURE' || kind === 'MAP';
}

/** For the names of those who see something. Only a GM is sent them. */
export function playersOf(index: AnyJournalIndex | null): readonly JournalPlayer[] {
  return index && 'players' in index ? index.players : [];
}

/** What a section holds, in the server's order. The running session isn't in one: it stands alone as "Tonight". */
export function entriesOf(index: AnyJournalIndex, section: JournalSection): JournalEntry[] {
  const pages: ListedPage[] = index.pages.filter(page => page.kind === section.kind && !page.session?.running);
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
