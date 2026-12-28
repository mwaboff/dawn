import { HttpErrorResponse } from '@angular/common/http';
import { NEVER, Observable, defer, of, switchMap, tap, throwError, timer } from 'rxjs';
import { vi } from 'vitest';

import { isFor, isSameAudience } from '../components/journal/audience/audience-changes';
import { partReaders } from '../components/journal/audience/part-readers';
import { thingReadersOf, readersOf } from './journal-samples';
import {
  AddJournalLineRequest, CreateJournalPageRequest, EditJournalLineRequest, GmJournalAddedLine, GmJournalFear, GmJournalIndex, GmJournalLine, GmJournalPage,
  GmJournalPart, GmJournalPin, GmJournalSavedPage, GmJournalSearchHit, GmJournalShown, JournalAudience, JournalAudienceChange, JournalAudienceState,
  JournalCharacterEntry, JournalIndex, JournalNpc, JournalPage, JournalPicture, JournalPinRequest, JournalPlayer, JournalSessionRequest, JournalStatus,
  JournalTableNote, SeenStamps, SetJournalAudienceRequest, ShowOnTableRequest, UpdateJournalPageRequest,
} from '../models/journal-api.model';

/**
 * The Journal of a campaign, in memory: versions, repeated saves, and who sees what work as on the server.
 * Provide it as `JournalService`.
 */
export class FakeJournalServer {
  readonly pages = new Map<string, GmJournalPage>();
  players: JournalPlayer[] = [];
  npcs: JournalNpc[] = [];
  characters: JournalCharacterEntry[] = [];
  pictures: JournalPicture[] = [];
  isEnded = false;
  table: JournalTableNote | null = null;
  fear: GmJournalFear = { value: 3, max: 12, shared: false };
  /** What happens to the next saves, one each. `lost`: it arrives, but its answer doesn't. `slow`: it takes a second. */
  readonly next: ('lost' | 'silent' | 'slow' | number | HttpErrorResponse)[] = [];
  /** The key that each line was sent with. */
  readonly keys = new Map<string, string>();
  private ids = 0;

  readonly getGmIndex = vi.fn((): Observable<GmJournalIndex> => defer(() => of({
    campaignName: 'The Long Road',
    revision: `r${this.ids}`,
    isEnded: this.isEnded,
    pages: [...this.pages.values()].map(({ id, kind, title, summary, picture, audience, session, npc }) => (
      { id, kind, title, summary, picture, audience, session, npc })),
    characters: this.characters.map(character => ({
      ...character, pageId: [...this.pages.values()].find(page => page.character?.sheetId === character.sheetId)?.id,
    })),
    npcs: this.npcs,
    players: this.players,
    nextSessionNumber: Math.max(0, ...[...this.pages.values()].map(({ session }) => session?.number ?? 0)) + 1,
    table: this.table ?? undefined,
    fear: { ...this.fear },
  })));

  readonly getGmPage = vi.fn((_: number, id: string) => defer(() => this.read(id)));

  /** What a player is sent: nothing of what they may not see. */
  readonly getIndex = vi.fn((_: number, userId: number): Observable<JournalIndex> => defer(() => (
    this.players.some(player => player.userId === userId)
      ? of({
        campaignName: 'The Long Road', revision: `p${this.ids}`, characters: [], news: [],
        pages: [...this.pages.values()].filter(({ audience }) => isFor(audience, userId)).map(({ id, kind, title, summary, session }) => ({ id, kind, title, summary, session })),
      })
      : refuse(400))));

  readonly getPage = vi.fn((_: number, id: string, userId: number): Observable<JournalPage> => defer(() => {
    const page = this.pages.get(id);
    if (!page || !isFor(page.audience, userId)) return refuse(404);
    const { kind, title, summary, picture, audience, parts, pins } = page;
    return of({
      id, kind, title, summary, picture, forYou: audience.kind === 'SOME', lines: [], mentionedIn: [],
      pins: pins.filter(pin => isFor(pin.audience, userId)).map(({ id: pinId, x, y, label, sign }) => ({ id: pinId, x, y, label, sign, forYou: false })),
      parts: parts.filter(part => isFor(part.audience, userId)).map(part => ({ id: part.id, heading: part.heading, text: part.text, forYou: part.audience.kind === 'SOME' })),
    });
  }));

  readonly searchAsGm = vi.fn((_: number, words: string): Observable<GmJournalSearchHit[]> => defer(() => of(
    [...this.pages.values()]
      .filter(({ title }) => title.toLowerCase().includes(words.toLowerCase()))
      .map(({ id, kind, title, audience }) => ({ pageId: id, kind, title, audience, snippet: '' })),
  )));

  readonly createPage = vi.fn((_: number, request: CreateJournalPageRequest) => this.save(() => {
    const id = `page${++this.ids}`;
    const { kind, title = '', summary, pictureId, sheetId, parts = [] } = request;
    if (this.lacksPicture(pictureId)) return refusePicture();
    const page: GmJournalPage = {
      id, kind, title, summary: summary ?? undefined, picture: this.pictureOf(pictureId), npc: this.npcs.find(npc => npc.sheetId === sheetId),
      character: this.characters.find(character => character.sheetId === sheetId), version: 0, audience: { kind: 'GM' }, readers: 'GM', lines: [], pins: [], mentionedIn: [],
      parts: parts.map(({ heading, text, audience }) => (
        { id: `part${++this.ids}`, heading: heading ?? undefined, text, audience: audience ?? { kind: 'ALL' } })),
    };
    this.pages.set(id, page);
    return this.read(id);
  }));

  readonly updatePage = vi.fn((_: number, id: string, request: UpdateJournalPageRequest) => this.save((): Observable<GmJournalSavedPage> => {
    const page = this.pages.get(id);
    if (!page) return refuse(404);
    if (request.pictureId !== page.picture?.id && this.lacksPicture(request.pictureId)) return refusePicture();
    const contents = (of: Pick<UpdateJournalPageRequest, 'title' | 'summary' | 'kind' | 'pictureId'>, parts: { heading?: string | null; text: string }[]) =>
      JSON.stringify([of.kind, of.title, of.summary ?? null, of.pictureId ?? null, parts.map(({ heading, text }) => [heading ?? null, text])]);
    const isSame = contents(request, request.parts) === contents({ ...page, summary: page.summary ?? null, pictureId: page.picture?.id ?? null }, page.parts);
    // Who a part is for has no part in the version.
    const isStored = isSame && (request.version !== page.version
      || request.parts.every(({ audience }, i) => !audience || JSON.stringify(audience) === JSON.stringify(page.parts[i].audience)));
    if (isStored) return of({ ...asSent(page), change: this.changeFrom(page) });
    if (request.version !== page.version || request.parts.some(part => part.id && !page.parts.some(({ id }) => id === part.id))) return refuse(409);
    if (request.readers !== readersOf(page)) return refuse(409, 'Readers Changed');
    const saved: GmJournalPage = {
      ...page, kind: request.kind, title: request.title, summary: request.summary ?? undefined, version: page.version + (isSame ? 0 : 1),
      // A save without a picture takes it away.
      picture: request.pictureId === page.picture?.id ? page.picture : this.pictureOf(request.pictureId),
      parts: request.parts.map((part): GmJournalPart => {
        const like = page.parts.find(({ id }) => id === (part.id ?? part.likePart));
        const ofNew = page.audience.kind === 'GM' ? { kind: 'ALL' as const } : { kind: 'GM' as const };
        return { id: part.id ?? `part${++this.ids}`, heading: part.heading ?? undefined, text: part.text, audience: part.audience ?? like?.audience ?? ofNew };
      }),
    };
    this.pages.set(id, saved);
    return of({ ...asSent(saved), change: this.changeFrom(page) });
  }));

  readonly addPin = vi.fn((_: number, mapId: string, request: JournalPinRequest) => this.save((): Observable<GmJournalPin> => {
    const map = this.pages.get(mapId);
    if (!map) return refuse(404);
    if (this.lacksPage(request.linkPageId)) return refuseField('linkPageId');
    const pin = this.pinFrom(request, `pin${++this.ids}`, { kind: 'GM' });
    this.pages.set(mapId, { ...map, pins: [...map.pins, pin] });
    return of({ ...pin, readers: thingReadersOf(map, pin), stamp: stampOf(pin) });
  }));

  readonly updatePin = vi.fn((_: number, id: string, request: JournalPinRequest) => this.save((): Observable<GmJournalPin> => {
    const map = this.mapWith(id);
    const before = map?.pins.find(pin => pin.id === id);
    if (!map || !before) return refuse(404);
    if (this.lacksPage(request.linkPageId)) return refuseField('linkPageId');
    const pin = this.pinFrom(request, id, before.audience);
    const contents = ({ x, y, label, sign, link }: GmJournalPin) => JSON.stringify([x, y, label ?? null, sign, link?.id ?? null]);
    const readers = thingReadersOf(map, before);
    if (contents(pin) !== contents(before) && request.readers !== readers) return refuse(409, 'Readers Changed');
    this.pages.set(map.id, { ...map, pins: map.pins.map(other => (other.id === id ? pin : other)) });
    return of({ ...pin, readers, stamp: stampOf(pin) });
  }));

  readonly deletePin = vi.fn((_: number, id: string) => this.save((): Observable<void> => {
    const map = this.mapWith(id);
    if (!map) return refuse(404);
    this.pages.set(map.id, { ...map, pins: map.pins.filter(pin => pin.id !== id) });
    return of(undefined);
  }));

  readonly setAudience = vi.fn((_: number, { type, id, audience, openPage, seen }: SetJournalAudienceRequest) => this.save(() => {
    const before = [...this.pages.values()].find(page => ({ PAGE: [page], PART: [...page.parts, ...page.lines], PIN: page.pins })[type].some(thing => thing.id === id));
    if (!before) return refuse(404);
    const wanted: JournalAudience = audience.kind === 'SOME' && audience.userIds.length === 0 ? { kind: 'GM' } : audience;
    const opened = openPage ? joined(before.audience, wanted) : before.audience;
    const withNew = <T extends { id: string; audience: JournalAudience }>(thing: T): T =>
      ({ ...thing, audience: thing.id === id ? wanted : closedToNewcomers(thing.audience, before.audience, opened) });
    const after = {
      ...before,
      audience: type === 'PAGE' ? wanted : opened,
      parts: before.parts.map(withNew),
      // Only a line for everyone is live.
      lines: before.lines.map(withNew).map(line => ({ ...line, live: line.live && (line.id !== id || wanted.kind === 'ALL') })),
      pins: before.pins.map(withNew),
    };
    if (givesUnseen(before, after, id, seen)) return refuse(409, 'Edit Conflict');
    this.pages.set(before.id, after);
    return of(this.changeFrom(before, seen));
  }));

  readonly undoAudience = vi.fn((_: number, { now, before, state }: JournalAudienceChange) => this.save(() => {
    const page = [...this.pages.values()].find(one => now.every(item => item.id === one.id || thingsOn(one).some(({ id }) => id === item.id)));
    const isAsItWas = page && now.every(item => isSameAudience(item.audience, audiencesOf(page).get(item.id)!))
      && (state === stateOf(page) || before.every(({ audience }) => audience.kind === 'GM'));
    if (!isAsItWas) return refuse(409);
    const restored = <T extends { id: string; audience: JournalAudience }>(thing: T): T =>
      ({ ...thing, audience: before.find(item => item.id === thing.id)?.audience ?? thing.audience });
    this.pages.set(page.id, { ...restored(page), parts: page.parts.map(restored), lines: page.lines.map(restored), pins: page.pins.map(restored) });
    return of(this.changeFrom(page, Object.fromEntries(now.map(({ id, stamp = '' }) => [id, stamp]))));
  }));

  readonly showOnTable = vi.fn((_: number, request: ShowOnTableRequest) => this.save((): Observable<GmJournalShown> => {
    const { pageId } = request;
    const page = this.pages.get(pageId);
    if (!page) return refuse(404);
    const seen = request.share ? request.seen : {};
    const shared: GmJournalPage = { ...page, audience: { kind: 'ALL' } };
    if (givesUnseen(page, shared, pageId, seen)) return refuse(409, 'Edit Conflict');
    this.pages.set(pageId, shared);
    if (this.table?.pageId !== pageId) this.table = { pageId, kind: page.kind, title: page.title, since: `shown${++this.ids}` };
    return of({ table: this.table, change: this.changeFrom(page, seen) });
  }));

  readonly clearTable = vi.fn(() => this.save(() => {
    this.table = null;
    return of(undefined);
  }));

  readonly shareFear = vi.fn((_: number, shared: boolean) => this.save(() => {
    this.fear = { ...this.fear, shared };
    return of(this.fear);
  }));

  readonly getStatus = vi.fn((): Observable<JournalStatus> => this.save(() => of(
    { role: 'GM' as const, revision: `r${this.ids}`, hasNews: false, table: this.table ?? undefined })));

  readonly deletePage = vi.fn((_: number, id: string) => this.save(() => (this.pages.delete(id) ? of(undefined) : refuse(404))));

  readonly startSession = vi.fn((_: number, { number = 1, date }: JournalSessionRequest) => this.save(() => {
    const running = this.runningPage();
    if (running?.session?.number === number) return of(running);
    this.endSession();
    const page: GmJournalPage = {
      id: `page${++this.ids}`, kind: 'SESSION', title: `Session ${number}`, session: { number, date, running: true }, version: 0,
      audience: { kind: 'GM' }, readers: 'GM', parts: [], lines: [], pins: [], mentionedIn: [], shown: [],
    };
    this.pages.set(page.id, page);
    return of(page);
  }));

  readonly stopSession = vi.fn(() => this.save(() => {
    this.endSession();
    this.table = null;
    return of(undefined);
  }));

  readonly addLine = vi.fn((_: number, { text, audience, live, key }: AddJournalLineRequest) => this.save((): Observable<GmJournalAddedLine> => {
    const known = this.keys.get(key);
    const written = [...this.pages.values()].find(({ lines }) => lines.some(({ id }) => id === known));
    if (written) return of({ line: this.lineBy(known!)!, change: this.changeFrom(written) });
    const page = this.runningPage();
    if (!page) return refuse(400);
    const line: GmJournalLine = { id: `line${++this.ids}`, text, audience, at: '2026-12-20T20:00:00', live, step: 0 };
    this.keys.set(key, line.id);
    const lines = page.lines.map(other => (live ? { ...other, live: false } : other));
    this.pages.set(page.id, { ...page, audience: audience.kind === 'ALL' ? audience : page.audience, lines: [...lines, line] });
    const { id, stamp } = asSent(page);
    return of({ line: this.lineBy(line.id)!, change: this.changeFrom(page, { [id]: stamp! }) });
  }));

  readonly editLine = vi.fn((_: number, id: string, { text, live, step, readers }: EditJournalLineRequest) => this.save((): Observable<GmJournalLine> => {
    const line = this.lineBy(id);
    if (!line) return refuse(404);
    if (step <= line.step) return of(line);
    if (text !== line.text && readers !== line.readers) return refuse(409, 'Readers Changed');
    this.setLine(id, { text, step, live: line.live && live });
    return of(this.lineBy(id)!);
  }));

  readonly deleteLine = vi.fn((_: number, id: string) => this.save(() => {
    if (!this.lineBy(id)) return refuse(404);
    this.setLine(id, null);
    return of(undefined);
  }));

  /** The page as the server sends it. */
  pageAsSent(id: string): GmJournalPage {
    return asSent(this.pages.get(id)!);
  }

  /** All the lines there are, in order. */
  lines(): GmJournalLine[] {
    return [...this.pages.values()].flatMap(page => asSent(page).lines);
  }

  /** Somebody else changes a line, or deletes it. */
  setLine(id: string, change: Partial<GmJournalLine> | null): GmJournalLine {
    const line = { ...this.lineBy(id)!, ...change };
    for (const page of this.pages.values()) {
      this.pages.set(page.id, { ...page, lines: page.lines.flatMap(other => (other.id !== id ? other : change ? line : [])) });
    }
    return line;
  }

  readonly uploadPicture = vi.fn((): Observable<JournalPicture> => this.save(() => {
    const picture = { id: `picture${++this.ids}`, title: '', width: 1200, height: 900 };
    this.pictures.push(picture);
    return of(picture);
  }));

  readonly pictureUrl = (_: number, id: string, size?: 'small'): string => `/pictures/${id}${size ? '-small' : ''}`;

  /** Somebody else saves the page. */
  changeElsewhere(id: string, change: Partial<GmJournalPage>): void {
    const page = this.pages.get(id)!;
    const changed = { ...page, ...change, version: page.version + 1 };
    this.pages.set(id, { ...changed, readers: readersOf(changed) });
  }

  /**
   * What has changed since `before` about who sees the page.
   *
   * @param seen what the request said. New stamps are only told for what was so
   */
  private changeFrom(before: GmJournalPage, seen?: SeenStamps): JournalAudienceChange {
    const page = this.pages.get(before.id)!;
    const was = audiencesOf(before);
    const changed = [...audiencesOf(page)].filter(([id, audience]) => !isSameAudience(audience, was.get(id) ?? { kind: 'GM' }));
    const states = (audienceOf: (id: string, now: JournalAudience) => JournalAudience): JournalAudienceState[] =>
      changed.map(([id, now]) => ({ type: id === page.id ? 'PAGE' : page.pins.some(pin => pin.id === id) ? 'PIN' : 'PART', id, audience: audienceOf(id, now) }));
    const [stamps, stampsBefore] = [stampsOn(page), stampsOn(before)];
    const now = states((_, audience) => audience).map(state => (
      !seen || seen[state.id] === stampsBefore.get(state.id) ? { ...state, stamp: stamps.get(state.id) } : state));
    return { now, before: states(id => was.get(id) ?? { kind: 'GM' }), state: stateOf(page), readers: readersOf(page) };
  }

  private mapWith(pinId: string): GmJournalPage | undefined {
    return [...this.pages.values()].find(({ pins }) => pins.some(({ id }) => id === pinId));
  }

  private pinFrom({ x, y, label, sign = 'STAR', linkPageId }: JournalPinRequest, id: string, audience: JournalAudience): GmJournalPin {
    const page = linkPageId ? this.pages.get(linkPageId) : undefined;
    return { id, x, y, label, sign, audience, link: page && { id: page.id, kind: page.kind, title: page.title } };
  }

  private lacksPage(id: string | undefined): boolean {
    return id !== undefined && !this.pages.has(id);
  }

  private lineBy(id: string): GmJournalLine | undefined {
    return this.lines().find(line => line.id === id);
  }

  private runningPage(): GmJournalPage | undefined {
    return [...this.pages.values()].find(({ session }) => session?.running);
  }

  private endSession(): void {
    const page = this.runningPage();
    if (page) this.pages.set(page.id, { ...page, session: { ...page.session!, running: false }, lines: page.lines.map(line => ({ ...line, live: false })) });
  }

  private pictureOf(id: string | null | undefined): JournalPicture | undefined {
    return this.pictures.find(picture => picture.id === id);
  }

  private lacksPicture(id: string | null | undefined): boolean {
    return !!id && !this.pictureOf(id);
  }

  private read(id: string): Observable<GmJournalPage> {
    const page = this.pages.get(id);
    return page ? of(asSent(page)) : refuse(404);
  }

  /** Only what everyone has lies on the table. */
  private clean(): void {
    if (this.table && this.pages.get(this.table.pageId)?.audience.kind !== 'ALL') this.table = null;
  }

  private save<T>(apply: () => Observable<T>): Observable<T> {
    return defer(() => {
      const fate = this.next.shift();
      if (fate === 'silent') return NEVER;
      if (fate instanceof HttpErrorResponse) return throwError(() => fate);
      if (typeof fate === 'number') return refuse(fate);
      if (fate === 'slow') return timer(1000).pipe(switchMap(apply), tap(() => this.clean()));
      const answer = apply();
      this.clean();
      return fate === 'lost' ? refuse(0) : answer;
    });
  }
}

function refusePicture(): Observable<never> {
  return refuseField('pictureId');
}

function refuseField(name: string): Observable<never> {
  return throwError(() => new HttpErrorResponse({ status: 400, error: { fieldErrors: { [name]: 'must be an ID in this campaign' } } }));
}

function thingsOn({ parts, lines, pins }: GmJournalPage): readonly { id: string; audience: JournalAudience }[] {
  return [...parts, ...lines, ...pins];
}

function audiencesOf(page: GmJournalPage): Map<string, JournalAudience> {
  return new Map([[page.id, page.audience], ...thingsOn(page).map(({ id, audience }) => [id, audience] as const)]);
}

function stateOf({ title, audience, parts, pins }: GmJournalPage): string {
  return JSON.stringify([title, audience, parts, pins.map(({ id, audience: ofPin }) => [id, ofPin])]);
}

function joined(one: JournalAudience, other: JournalAudience): JournalAudience {
  if (one.kind === 'ALL' || other.kind === 'ALL') return { kind: 'ALL' };
  return some([...new Set([one, other].flatMap(audience => (audience.kind === 'SOME' ? audience.userIds : [])))].sort());
}

/** Whoever only gets the page now sees nothing else on it. */
function closedToNewcomers(part: JournalAudience, before: JournalAudience, after: JournalAudience): JournalAudience {
  if (isSameAudience(before, after) || part.kind === 'GM') return part;
  if (part.kind !== 'SOME') return before;
  const had = (id: number) => before.kind === 'SOME' && before.userIds.includes(id);
  return some(part.userIds.filter(id => had(id) || (after.kind === 'SOME' && !after.userIds.includes(id))));
}

function some(userIds: number[]): JournalAudience {
  return userIds.length > 0 ? { kind: 'SOME', userIds } : { kind: 'GM' };
}

/** As the server sends it: with those who really read the page, and each line, and with the stamps. */
function asSent(page: GmJournalPage): GmJournalPage {
  const withStamp = <T extends Stampable>(thing: T): T => ({ ...thing, stamp: stampOf(thing) });
  const withOwn = <T extends Stampable>(thing: T): T => ({ ...withStamp(thing), readers: thingReadersOf(page, thing) });
  return { ...withStamp(page), readers: readersOf(page), parts: page.parts.map(withStamp), lines: page.lines.map(withOwn), pins: page.pins.map(withOwn) };
}

/** What a page, or a thing on it, says and who it is for. */
type Stampable = Pick<GmJournalPage, 'id' | 'audience'> & Partial<Pick<GmJournalPage, 'title' | 'summary' | 'picture'>> & { heading?: string; text?: string; label?: string; link?: { id: string }; x?: number; y?: number; sign?: string };

function stampOf({ id, audience, title, summary, picture, heading, text, label, link, x, y, sign }: Stampable): string {
  return JSON.stringify([id, audience, title, summary, picture?.id, heading, text, label, link?.id, x, y, sign]);
}

function stampsOn(page: GmJournalPage): Map<string, string> {
  return new Map([page, ...page.parts, ...page.lines, ...page.pins].map(thing => [thing.id, stampOf(thing)]));
}

/** Whether somebody would get what the request doesn't say as it is, or on a page that isn't so. Only the page may be left out, if nobody newly gets it, and for a line. */
function givesUnseen(before: GmJournalPage, after: GmJournalPage, givenId: string, seen: SeenStamps): boolean {
  const readersIn = (page: GmJournalPage) => new Map([...audiencesOf(page)].map(([id, audience]) => [id, id === page.id ? audience : partReaders(page.audience, audience)]));
  const readersBefore = readersIn(before);
  const given = [...readersIn(after)].filter(([id, readers]) => !isWithin(readers, readersBefore.get(id)!)).map(([id]) => id);
  if (given.length === 0) return false;
  const stamps = stampsOn(before);
  const isPageLeftOut = (!given.includes(before.id) || before.lines.some(({ id }) => id === givenId)) && seen[before.id] === undefined;
  return [before.id, ...given].some(id => seen[id] !== stamps.get(id) && !(isPageLeftOut && id === before.id));
}

function isWithin(readers: JournalAudience, others: JournalAudience): boolean {
  if (readers.kind === 'GM' || others.kind === 'ALL') return true;
  return readers.kind === 'SOME' && others.kind === 'SOME' && readers.userIds.every(id => others.userIds.includes(id));
}

function refuse(status: number, error?: string): Observable<never> {
  return throwError(() => new HttpErrorResponse({ status, error: error && { error } }));
}
