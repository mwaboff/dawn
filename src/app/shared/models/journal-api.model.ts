/**
 * The Journal of a campaign. Fields without a value are left out by the server; lists are always there.
 * Readers and GMs get different answers: the `Gm` types are what only a GM is sent.
 */

export type JournalPageKind =
  | 'SESSION'
  | 'PERSON'
  | 'PLACE'
  | 'QUEST'
  | 'HISTORY'
  | 'CHARACTER'
  | 'FRAME'
  | 'OTHER'
  | 'MAP'
  | 'PICTURE';

export type JournalPinSign =
  | 'STAR'
  | 'TOWN'
  | 'INN'
  | 'FORT'
  | 'BELL'
  | 'BRIDGE'
  | 'TREES'
  | 'ANCHOR'
  | 'MARKET'
  | 'LAMP'
  | 'SHIP'
  | 'SCROLL'
  | 'PERSON'
  | 'SKULL'
  | 'EYE'
  | 'COIN'
  | 'WAVE'
  | 'FIRE'
  | 'CHEST';

/** A request may send `SOME` with nobody, which the server stores as `GM`. */
export type JournalAudience = { kind: 'GM' | 'ALL' } | { kind: 'SOME'; userIds: number[] };

export interface JournalPicture {
  id: string;
  /** The GM's name for it. Players don't get it. */
  title?: string;
  width: number;
  height: number;
}

export interface JournalSession {
  number: number;
  date?: string;
  running: boolean;
}

export interface JournalCharacter {
  sheetId: number;
  name: string;
  ancestry?: string;
  community?: string;
  className?: string;
  level: number;
}

/** A player character in a list. `pageId` only if the reader sees the page. */
export interface JournalCharacterEntry extends JournalCharacter {
  pageId?: string;
}

export interface JournalPageRef {
  id: string;
  kind: JournalPageKind;
  title: string;
}

export interface JournalPageSummary extends JournalPageRef {
  summary?: string;
  picture?: JournalPicture;
  session?: JournalSession;
  isNew?: boolean;
  /** For a player: whether the page, or anything on it that they have, is for some players only. */
  forYou?: boolean;
}

export interface JournalNewsItem {
  pageId: string;
  partId?: string;
  kind: JournalPageKind;
  title: string;
  heading?: string;
  picture?: JournalPicture;
  forYou: boolean;
}

export interface JournalLastTime {
  id: string;
  title: string;
  session: JournalSession;
  picture?: JournalPicture;
  excerpt: string;
}

export interface JournalTableNote {
  pageId: string;
  kind: JournalPageKind;
  title: string;
  picture?: JournalPicture;
  since: string;
}

export interface JournalFear {
  value: number;
  max: number;
}

export interface GmJournalFear extends JournalFear {
  shared: boolean;
}

export interface JournalIndex {
  campaignName: string;
  revision: string;
  pages: JournalPageSummary[];
  characters: JournalCharacterEntry[];
  news: JournalNewsItem[];
  lastTime?: JournalLastTime;
  table?: JournalTableNote;
  fear?: JournalFear;
}

export interface JournalPart {
  id: string;
  heading?: string;
  text: string;
  forYou: boolean;
}

export interface JournalLine {
  id: string;
  text: string;
  at: string;
  /** The GM is typing it right now. */
  live?: boolean;
  forYou: boolean;
}

export interface JournalPinLink extends JournalPageRef {
  summary?: string;
  picture?: JournalPicture;
}

export interface JournalPin {
  id: string;
  x: number;
  y: number;
  label?: string;
  sign: JournalPinSign;
  forYou: boolean;
  link?: JournalPinLink;
}

export interface JournalPage {
  id: string;
  kind: JournalPageKind;
  title: string;
  summary?: string;
  picture?: JournalPicture;
  session?: JournalSession;
  character?: JournalCharacter;
  forYou: boolean;
  parts: JournalPart[];
  lines: JournalLine[];
  pins: JournalPin[];
  /** Those in the texts that this reader is sent. An older server leaves them out. */
  pictures?: JournalPicture[];
  mentionedIn: JournalPageRef[];
}

export interface JournalSearchHit {
  pageId: string;
  partId?: string;
  kind: JournalPageKind;
  title: string;
  picture?: JournalPicture;
  snippet: string;
  /** Only for a player: not everyone has the page, or what was found on it. An older server leaves it out. */
  forYou?: boolean;
}

export interface JournalStatus {
  role: 'GM' | 'PLAYER';
  revision: string;
  hasNews: boolean;
  table?: JournalTableNote;
}

/** A line as it is typed, sent over the stream: all of its text, but only the words of links. */
export interface JournalTypedLine {
  pageId: string;
  lineId: string;
  text: string;
  /** False with the last one. */
  live: boolean;
}

/** Somebody points at a spot on a map. Sent over the live connection to everyone who sees it, themselves included. */
export interface JournalPing {
  /** The map. */
  pageId: string;
  x: number;
  y: number;
  /** Who points, as the others know them. */
  name: string;
}

export interface JournalTable {
  page?: Omit<JournalPage, 'mentionedIn'>;
  lines: JournalLine[];
  /** Those in the texts of the lines. The page has its own. */
  pictures?: JournalPicture[];
  fear?: JournalFear;
}

export interface JournalNpc {
  sheetId: number;
  name: string;
}

export interface JournalPlayer {
  userId: number;
  name: string;
  characterNames: string[];
}

export interface GmJournalPageSummary extends JournalPageSummary {
  audience: JournalAudience;
  npc?: JournalNpc;
}

export interface GmJournalIndex {
  campaignName: string;
  revision: string;
  isEnded: boolean;
  pages: GmJournalPageSummary[];
  characters: JournalCharacterEntry[];
  npcs: JournalNpc[];
  players: JournalPlayer[];
  nextSessionNumber: number;
  table?: JournalTableNote;
  fear?: GmJournalFear;
}

/**
 * What has a stamp of the server, which stands for what the thing says, for a pin also where it is, and who it is for. The stamps of all that is on the screen go
 * with a request that gives something to players, for the server to compare. After a change that didn't tell the new one it
 * is missing until the page is loaded again.
 */
interface Stamped {
  stamp?: string;
}

export type GmJournalPart = Omit<JournalPart, 'forYou'> & Stamped & { audience: JournalAudience };

export type GmJournalLine = Omit<JournalLine, 'forYou'> & Stamped & {
  audience: JournalAudience;
  /** The number of its last change. */
  step: number;
  /** Stands for who really reads it now. Goes back with a new text, for the server to compare. After a change here it is missing until the page is loaded again. */
  readers?: string;
};

export type GmJournalPin = Omit<JournalPin, 'forYou' | 'link'> & Stamped & {
  audience: JournalAudience;
  /** Stands for who really reads it now. Goes back with a change, for the server to compare. After a change of who sees it here it is missing until the page is loaded again. */
  readers?: string;
  link?: JournalPageRef;
};

export interface GmJournalPage extends Omit<JournalPage, 'forYou' | 'parts' | 'lines' | 'pins'>, Stamped {
  version: number;
  audience: JournalAudience;
  /** Stands for who really reads the page and its parts now. Goes back with a change, for the server to compare. */
  readers: string;
  npc?: JournalNpc;
  parts: GmJournalPart[];
  lines: GmJournalLine[];
  pins: GmJournalPin[];
  /** On a `SESSION` page: what was on the table while it ran. */
  shown?: JournalPageRef[];
}

export interface GmJournalSearchHit extends JournalSearchHit {
  audience: JournalAudience;
}

export interface JournalSessionRequest {
  number?: number;
  date?: string;
}

export interface NewJournalPart {
  heading?: string;
  text: string;
  audience?: JournalAudience;
}

interface CreateJournalPageFields {
  summary?: string;
  pictureId?: string;
  session?: JournalSessionRequest;
  parts?: NewJournalPart[];
}

/** A `CHARACTER` page takes its title from the sheet. */
export type CreateJournalPageRequest = CreateJournalPageFields &
  (
    | { kind: 'CHARACTER'; sheetId: number; title?: string }
    | { kind: Exclude<JournalPageKind, 'CHARACTER'>; title: string; sheetId?: number }
  );

/**
 * A part as saved with its page. `audience` only if the GM chose it just now. `likePart` is for a new
 * part cut from another: it gets the audience that one has on the server.
 */
export type UpdateJournalPart = { heading: string | null; text: string } & (
  | { id?: string; audience?: JournalAudience; likePart?: never }
  | { id?: never; audience?: never; likePart: string }
);

/** The whole page: a part that is not in the list is deleted. */
export interface UpdateJournalPageRequest {
  version: number;
  /** Those of the page as the screen shows it. If it has others by now, the server refuses with a 409, "Readers Changed". */
  readers: string;
  kind: JournalPageKind;
  title: string;
  summary: string | null;
  pictureId: string | null;
  sheetId: number | null;
  session: JournalSessionRequest | null;
  parts: UpdateJournalPart[];
}

/** A line of a session is a `PART`. */
export type JournalAudienceTarget = 'PAGE' | 'PART' | 'PIN';

/** In an answer with the new stamp, if the thing was as the request said. */
export interface JournalAudienceState extends Stamped {
  type: JournalAudienceTarget;
  id: string;
  audience: JournalAudience;
}

/** The stamps of what the screen shows, by the IDs of the page and the things on it. */
export type SeenStamps = Readonly<Record<string, string>>;

export interface SetJournalAudienceRequest {
  type: JournalAudienceTarget;
  id: string;
  audience: JournalAudience;
  openPage?: boolean;
  /** If a player would get something that has another stamp by now, or none here, the server refuses with a 409, "Edit Conflict". For a line the one of its page may be left out. */
  seen: SeenStamps;
}

/**
 * The things whose audience a change has changed, as they are now and as they were. Both lists are empty
 * if nothing changed. "Undo" sends it back as it came; the server refuses it (409) if anything in it is
 * no longer as in `now`, or if it would show somebody a page that has changed since.
 */
export interface JournalAudienceChange {
  now: JournalAudienceState[];
  before: JournalAudienceState[];
  /** The page as the change left it, for the server to compare. */
  state: string;
  /** Those of the page after the change. */
  readers: string;
}

/** A saved page, with the parts whose audience the save changed. */
export interface GmJournalSavedPage extends GmJournalPage {
  change: JournalAudienceChange;
}

export interface GmJournalAddedLine {
  line: GmJournalLine;
  change: JournalAudienceChange;
}

export interface GmJournalShown {
  table: JournalTableNote;
  change: JournalAudienceChange;
}

/**
 * `live` marks the line the GM is still typing, which only a line for `ALL` can be. It runs out unless
 * the text is sent again.
 */
export interface AddJournalLineRequest {
  text: string;
  audience: { kind: 'GM' | 'ALL' };
  live: boolean;
  /** A new one for each line. The answer to a repeat is the line as it is stored, and nothing is written. */
  key: string;
}

export interface EditJournalLineRequest {
  text: string;
  /** Keeps a live line live. It doesn't make one so. */
  live: boolean;
  /** Counts up. If the line had a higher one or the same, nothing is written and the answer is the line as it is stored. */
  step: number;
  /** Those of the line as the screen shows it. If it has others by now, the server refuses a new text with a 409, "Readers Changed". */
  readers: string;
}

/** With `share` for a page that not everyone has yet, and then with `seen` as in {@link SetJournalAudienceRequest}. */
export type ShowOnTableRequest = { pageId: string } & ({ share: true; seen: SeenStamps } | { share?: false });

export interface JournalPinRequest {
  x: number;
  y: number;
  label?: string;
  sign?: JournalPinSign;
  linkPageId?: string;
  /** Only for one that is there already: those of the pin as the screen shows it. If it has others by now, the server refuses with a 409, "Readers Changed". */
  readers?: string;
}

export interface JournalPoint {
  x: number;
  y: number;
}
