import { HttpErrorResponse } from '@angular/common/http';
import { NEVER, Observable, defer, of, switchMap, throwError, timer } from 'rxjs';
import { vi } from 'vitest';

import {
  CreateJournalPageRequest, GmJournalIndex, GmJournalPage, GmJournalPart, GmJournalSearchHit, JournalCharacterEntry, JournalNpc, JournalPicture, JournalPlayer,
  UpdateJournalPageRequest,
} from '../models/journal-api.model';

/**
 * The GM's addresses of the Journal, in memory: versions, repeated saves and the audience of new parts work as
 * on the server. Provide it as `JournalService`.
 */
export class FakeJournalServer {
  readonly pages = new Map<string, GmJournalPage>();
  players: JournalPlayer[] = [];
  npcs: JournalNpc[] = [];
  characters: JournalCharacterEntry[] = [];
  pictures: JournalPicture[] = [];
  isEnded = false;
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
  })));

  readonly getGmPage = vi.fn((_: number, id: string) => defer(() => this.read(id)));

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
      character: this.characters.find(character => character.sheetId === sheetId), version: 0, audience: { kind: 'GM' }, lines: [], pins: [], mentionedIn: [],
      parts: parts.map(({ heading, text, audience }) => (
        { id: `part${++this.ids}`, heading: heading ?? undefined, text, audience: audience ?? { kind: 'ALL' } })),
    };
    this.pages.set(id, page);
    return of(page);
  }));

  readonly updatePage = vi.fn((_: number, id: string, request: UpdateJournalPageRequest) => this.save(() => {
    const page = this.pages.get(id);
    if (!page) return refuse(404);
    if (request.pictureId !== page.picture?.id && this.lacksPicture(request.pictureId)) return refusePicture();
    const contents = (of: Pick<UpdateJournalPageRequest, 'title' | 'summary' | 'kind' | 'pictureId'>, parts: { heading?: string | null; text: string }[]) =>
      JSON.stringify([of.kind, of.title, of.summary ?? null, of.pictureId ?? null, parts.map(({ heading, text }) => [heading ?? null, text])]);
    const isSame = contents(request, request.parts) === contents({ ...page, summary: page.summary ?? null, pictureId: page.picture?.id ?? null }, page.parts);
    // Who a part is for has no part in the version.
    const isStored = isSame && (request.version !== page.version
      || request.parts.every(({ audience }, i) => !audience || JSON.stringify(audience) === JSON.stringify(page.parts[i].audience)));
    if (isStored) return of(page);
    if (request.version !== page.version || request.parts.some(part => part.id && !page.parts.some(({ id }) => id === part.id))) return refuse(409);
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
    return of(saved);
  }));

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
    this.pages.set(id, { ...page, ...change, version: page.version + 1 });
  }

  private pictureOf(id: string | null | undefined): JournalPicture | undefined {
    return this.pictures.find(picture => picture.id === id);
  }

  private lacksPicture(id: string | null | undefined): boolean {
    return !!id && !this.pictureOf(id);
  }

  private read(id: string): Observable<GmJournalPage> {
    const page = this.pages.get(id);
    return page ? of(page) : refuse(404);
  }

  private save<T>(apply: () => Observable<T>): Observable<T> {
    return defer(() => {
      const fate = this.next.shift();
      if (fate === 'silent') return NEVER;
      if (fate instanceof HttpErrorResponse) return throwError(() => fate);
      if (typeof fate === 'number') return refuse(fate);
      if (fate === 'slow') return timer(1000).pipe(switchMap(apply));
      const answer = apply();
      return fate === 'lost' ? refuse(0) : answer;
    });
  }
}

function refusePicture(): Observable<never> {
  return throwError(() => new HttpErrorResponse({ status: 400, error: { fieldErrors: { pictureId: 'must be the ID of a picture in this campaign' } } }));
}

function refuse(status: number): Observable<never> {
  return throwError(() => new HttpErrorResponse({ status }));
}
