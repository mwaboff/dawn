import { HttpErrorResponse } from '@angular/common/http';
import { NEVER, Observable, defer, of, switchMap, tap, throwError, timer } from 'rxjs';
import { vi } from 'vitest';

import { isFor, isSameAudience } from '../components/journal/audience/audience-changes';
import { readersOf } from './journal-samples';
import {
  CreateJournalPageRequest, GmJournalFear, GmJournalIndex, GmJournalPage, GmJournalPart, GmJournalSavedPage, GmJournalSearchHit, GmJournalShown, JournalAudience,
  JournalAudienceChange, JournalAudienceState, JournalCharacterEntry, JournalIndex, JournalNpc, JournalPage, JournalPicture, JournalPlayer, JournalStatus,
  JournalTableNote, SetJournalAudienceRequest, ShowOnTableRequest, UpdateJournalPageRequest,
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
    nextSessionNumber: 1,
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
    const { kind, title, summary, audience, parts } = page;
    return of({
      id, kind, title, summary, forYou: audience.kind === 'SOME', lines: [], pins: [], mentionedIn: [],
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
    if (isStored) return of({ ...page, readers: readersOf(page), change: this.changeFrom(page) });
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
    return of({ ...saved, readers: readersOf(saved), change: this.changeFrom(page) });
  }));

  readonly setAudience = vi.fn((_: number, { type, id, audience, openPage, readers }: SetJournalAudienceRequest) => this.save(() => {
    const before = [...this.pages.values()].find(page => (type === 'PAGE' ? page.id === id : page.parts.some(part => part.id === id)));
    if (!before) return refuse(404);
    const wanted: JournalAudience = audience.kind === 'SOME' && audience.userIds.length === 0 ? { kind: 'GM' } : audience;
    const opened = openPage ? joined(before.audience, wanted) : before.audience;
    const after = {
      ...before,
      audience: type === 'PAGE' ? wanted : opened,
      parts: before.parts.map(part => ({ ...part, audience: part.id === id ? wanted : closedToNewcomers(part.audience, before.audience, opened) })),
    };
    if (stateOf(after) !== stateOf(before) && readers !== readersOf(before)) return refuse(409, 'Readers Changed');
    this.pages.set(before.id, after);
    return of(this.changeFrom(before));
  }));

  readonly undoAudience = vi.fn((_: number, { now, before, state }: JournalAudienceChange) => this.save(() => {
    const page = [...this.pages.values()].find(({ id, parts }) => now.every(item => item.id === id || parts.some(part => part.id === item.id)));
    const isAsItWas = page && now.every(item => isSameAudience(item.audience, audiencesOf(page).get(item.id)!))
      && (state === stateOf(page) || before.every(({ audience }) => audience.kind === 'GM'));
    if (!isAsItWas) return refuse(409);
    const restored = (id: string, audience: JournalAudience) => before.find(item => item.id === id)?.audience ?? audience;
    this.pages.set(page.id, {
      ...page, audience: restored(page.id, page.audience), parts: page.parts.map(part => ({ ...part, audience: restored(part.id, part.audience) })),
    });
    return of(this.changeFrom(page));
  }));

  readonly showOnTable = vi.fn((_: number, { pageId, share, readers }: ShowOnTableRequest) => this.save((): Observable<GmJournalShown> => {
    const page = this.pages.get(pageId);
    if (!page) return refuse(404);
    if (page.audience.kind !== 'ALL' && !share) return refuse(409, 'Edit Conflict');
    if (page.audience.kind !== 'ALL' && readers !== readersOf(page)) return refuse(409, 'Readers Changed');
    this.pages.set(pageId, { ...page, audience: { kind: 'ALL' } });
    if (this.table?.pageId !== pageId) this.table = { pageId, kind: page.kind, title: page.title, since: `shown${++this.ids}` };
    return of({ table: this.table, change: this.changeFrom(page) });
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

  /** What has changed since `before` about who sees the page. */
  private changeFrom(before: GmJournalPage): JournalAudienceChange {
    const page = this.pages.get(before.id)!;
    const was = audiencesOf(before);
    const changed = [...audiencesOf(page)].filter(([id, audience]) => !isSameAudience(audience, was.get(id) ?? { kind: 'GM' }));
    const states = (audienceOf: (id: string, now: JournalAudience) => JournalAudience): JournalAudienceState[] =>
      changed.map(([id, now]) => ({ type: id === page.id ? 'PAGE' : 'PART', id, audience: audienceOf(id, now) }));
    return { now: states((_, now) => now), before: states(id => was.get(id) ?? { kind: 'GM' }), state: stateOf(page), readers: readersOf(page) };
  }

  private pictureOf(id: string | null | undefined): JournalPicture | undefined {
    return this.pictures.find(picture => picture.id === id);
  }

  private lacksPicture(id: string | null | undefined): boolean {
    return !!id && !this.pictureOf(id);
  }

  private read(id: string): Observable<GmJournalPage> {
    const page = this.pages.get(id);
    return page ? of({ ...page, readers: readersOf(page) }) : refuse(404);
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
  return throwError(() => new HttpErrorResponse({ status: 400, error: { fieldErrors: { pictureId: 'must be the ID of a picture in this campaign' } } }));
}

function audiencesOf(page: GmJournalPage): Map<string, JournalAudience> {
  return new Map([[page.id, page.audience], ...page.parts.map(({ id, audience }) => [id, audience] as const)]);
}

function stateOf({ title, audience, parts }: GmJournalPage): string {
  return JSON.stringify([title, audience, parts]);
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

function refuse(status: number, error?: string): Observable<never> {
  return throwError(() => new HttpErrorResponse({ status, error: error && { error } }));
}
