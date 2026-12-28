import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, Subscription, timeout } from 'rxjs';

import { GmJournalLine, GmJournalPage, GmJournalPin, JournalAudienceChange } from '../../models/journal-api.model';
import { JournalService } from '../../services/journal.service';
import { isGone } from '../../utils/http-error.utils';
import { ANSWER_TIMEOUT_MS } from '../../utils/save-queue';
import { audienceIn, withChange, wordsOn } from './audience/describe-sharing';
import { AnyJournalIndex, AnyJournalPage, AnyJournalSearchHit, findPage, isGmIndex, isGmPage, newsOf } from './journal-contents';
import { JournalLive } from './journal-live.service';

/** Whose Journal it is. A GM uses `as` to see exactly what that player is sent. */
export type JournalSource = { readonly role: 'player'; readonly as?: number } | { readonly role: 'gm' };

/** The open page is not there, or not there any more. `wasThere`: this reader had it until now. */
export interface MissingPage {
  readonly wasThere: boolean;
}

/**
 * What one Journal view shows: the lists and the open page. Of two loads of the same thing only the later
 * one counts.
 *
 * Each answered check of {@link JournalLive} is compared once with what is on screen. If something has
 * changed, or could not be loaded, all of it is loaded again. So after a lost answer nothing that was taken
 * back stays longer than until the next check.
 */
@Injectable()
export class JournalStore {
  private readonly journal = inject(JournalService);
  private readonly live = inject(JournalLive);
  private readonly destroyRef = inject(DestroyRef);

  private readonly lists = signal<AnyJournalIndex | null>(null);
  private readonly openPage = signal<AnyJournalPage | null>(null);
  private readonly missingPage = signal<MissingPage | null>(null);
  private readonly failedLoad = signal<'journal' | 'page' | null>(null);
  private readonly closed = signal(false);
  private readonly changes = signal<ReadonlyMap<string, number>>(new Map());

  readonly index = this.lists.asReadonly();
  /** Null while it loads. */
  readonly page = this.openPage.asReadonly();
  /** The same with all that only a GM is sent, or null for a player. */
  readonly gmPage = computed(() => {
    const page = this.openPage();
    return isGmPage(page) ? page : null;
  });
  readonly missing = this.missingPage.asReadonly();
  readonly failed = this.failedLoad.asReadonly();
  /** This user has no Journal here, or none any more. */
  readonly isClosed = this.closed.asReadonly();
  /** By the IDs of pages and the things on them: how often a load has brought other words than the screen showed. What is changed here is shown before that. */
  readonly changedElsewhere = this.changes.asReadonly();

  private campaignId = 0;
  private source: JournalSource = { role: 'player' };
  private pageId: string | null = null;
  private loadingLists?: Subscription;
  private loadingPage?: Subscription;

  private isLoadingLists = false;
  /** The page is to be loaded after the lists. Not if only "New" has changed. */
  private isPageOld = false;
  /** The revision of the lists on screen. */
  private shownRevision: string | null = null;
  /** A check was answered and is still to be compared with it. */
  private hasNewCheck = false;

  constructor() {
    effect(() => {
      // Each answer is a new object, also when its revision is the old one.
      const status = this.live.status();
      untracked(() => {
        this.hasNewCheck = status !== null;
        this.compare();
      });
    });
    effect(() => {
      if (this.live.connection() === 'gone') untracked(() => this.close());
    });
  }

  use(campaignId: number, source: JournalSource): void {
    this.campaignId = campaignId;
    this.source = source;
    this.lists.set(null);
    this.openPage.set(null);
    this.failedLoad.set(null);
    this.closed.set(false);
    this.reload();
  }

  open(pageId: string | null): void {
    if (pageId === this.pageId) return;
    this.pageId = pageId;
    this.loadingPage?.unsubscribe();
    this.openPage.set(null);
    this.missingPage.set(null);
    this.clearFailed('page');
    if (this.lists() !== null) this.loadPage();
  }

  /** Loads the lists and then the open page. What is on screen stays until the answers are here. */
  reload(): void {
    this.isPageOld = true;
    this.loadLists();
  }

  /** The server's answer to a save. If its page is open, it is shown at once, and then all is loaded again. */
  showSaved(page: GmJournalPage, isOpen: boolean): void {
    if (isOpen || this.pageId === page.id) {
      this.pageId = page.id;
      this.loadingPage?.unsubscribe();
      this.missingPage.set(null);
      this.clearFailed('page');
      this.openPage.set(page);
    }
    this.reload();
  }

  /** The page as it is after a change without a good answer. */
  showLoaded(page: GmJournalPage): void {
    this.countChanges(page);
    this.showSaved(page, false);
  }

  /** The session with this page was ended. Shown at once, and then all is loaded again. */
  showEnded(pageId: string): void {
    this.loadingPage?.unsubscribe();
    this.openPage.update(page => (page?.id === pageId && page.session ? { ...page, session: { ...page.session, running: false } } : page));
    this.reload();
  }

  /** The server's answer about who sees what. It is shown at once, and then all is loaded again. */
  showAudiences(change: Pick<JournalAudienceChange, 'now' | 'readers'>): void {
    // An answer that is on its way may be from before.
    this.loadingPage?.unsubscribe();
    this.openPage.update(page => (isGmPage(page) ? withChange(page, change) : page));
    this.lists.update(index => (isGmIndex(index)
      ? { ...index, pages: index.pages.map(page => ({ ...page, audience: audienceIn(change.now, page.id, page.audience) })) }
      : index));
    this.reload();
  }

  /** The server's answer about one pin of a map, or null for one that is deleted. Shown at once, like a saved page. */
  showPin(mapId: string, pinId: string, pin: GmJournalPin | null): void {
    this.loadingPage?.unsubscribe();
    this.openPage.update(page => (isGmPage(page) && page.id === mapId ? { ...page, pins: withThing(page.pins, pinId, pin) } : page));
    this.reload();
  }

  /** The server's answer about one line of a session, or null for one that is deleted. Shown at once, like a saved page. */
  showLine(pageId: string, lineId: string, line: GmJournalLine | null): void {
    this.loadingPage?.unsubscribe();
    this.openPage.update(page => (isGmPage(page) && page.id === pageId ? { ...page, lines: withThing(page.lines, lineId, line) } : page));
    this.reload();
  }

  search(words: string): Observable<AnyJournalSearchHit[]> {
    return this.source.role === 'gm'
      ? this.journal.searchAsGm(this.campaignId, words)
      : this.journal.search(this.campaignId, words, this.source.as);
  }

  private loadLists(): void {
    // As another player, the answer has that player's revision, which never equals the GM's own.
    const revisionNow = this.live.revision();
    const isOwn = this.source.role === 'gm' || this.source.as === undefined;

    this.loadingLists?.unsubscribe();
    this.isLoadingLists = true;
    this.loadingLists = this.load(this.getLists(), index => {
      this.isLoadingLists = false;
      this.shownRevision = isOwn ? index.revision : revisionNow;
      this.onLists(index);
      this.compare();
    }, error => {
      this.isLoadingLists = false;
      if (isGone(error)) {
        this.close();
      } else {
        this.onFailed('journal');
        this.compare();
      }
    });
  }

  private compare(): void {
    const isInUse = this.lists() !== null || this.failedLoad() !== null;
    if (!this.hasNewCheck || !isInUse || this.isLoadingLists) return;
    this.hasNewCheck = false;
    if (this.failedLoad() !== null || this.live.revision() !== this.shownRevision) this.reload();
  }

  private onLists(index: AnyJournalIndex): void {
    const before = this.lists();
    this.lists.set(index);
    this.clearFailed('journal');
    if (this.pageId === null) return;
    const wasThere = before !== null && findPage(before, this.pageId) !== undefined;
    if (wasThere && !findPage(index, this.pageId)) this.lose({ wasThere });
    else if (this.isPageOld) this.loadPage();
  }

  private loadPage(): void {
    const id = this.pageId;
    if (id === null) return;
    this.isPageOld = false;
    this.loadingPage?.unsubscribe();
    this.loadingPage = this.load(this.getPage(id), page => {
      this.countChanges(page);
      this.openPage.set(page);
      this.clearFailed('page');
      this.markSeen(id);
    }, error => {
      if (!isGone(error)) {
        this.onFailed('page');
        return;
      }
      const index = this.lists();
      this.lose({ wasThere: this.openPage() !== null || (index !== null && findPage(index, id) !== undefined) });
      this.loadLists();
    });
  }

  /** Before a loaded page takes the place of the one on screen. */
  private countChanges(now: AnyJournalPage): void {
    const before = this.gmPage();
    if (!isGmPage(now) || before?.id !== now.id) return;
    const words = wordsOn(before);
    const changed = [...wordsOn(now)].filter(([id, said]) => said !== words.get(id));
    if (changed.length > 0) this.changes.update(all => new Map([...all, ...changed.map(([id]) => [id, (all.get(id) ?? 0) + 1] as const)]));
  }

  private lose(page: MissingPage): void {
    this.loadingPage?.unsubscribe();
    this.openPage.set(null);
    this.missingPage.set(page);
  }

  private close(): void {
    this.loadingLists?.unsubscribe();
    this.loadingPage?.unsubscribe();
    this.lists.set(null);
    this.openPage.set(null);
    this.failedLoad.set(null);
    this.closed.set(true);
  }

  private onFailed(load: 'journal' | 'page'): void {
    this.failedLoad.set(load);
    this.live.checkSoon();
  }

  private clearFailed(load: 'journal' | 'page'): void {
    if (this.failedLoad() === load) this.failedLoad.set(null);
  }

  /** Nobody has to know if this fails: the page then stays new until it is opened again. */
  private markSeen(pageId: string): void {
    if (this.source.role === 'gm' || this.source.as !== undefined) return;
    this.load(this.journal.markSeen(this.campaignId, pageId), () => {
      if (this.isNew(pageId)) this.loadLists();
    }, () => undefined);
  }

  private isNew(pageId: string): boolean {
    const index = this.lists();
    if (index === null) return false;
    return findPage(index, pageId)?.isNew === true || newsOf(index).some(item => item.pageId === pageId);
  }

  private getLists(): Observable<AnyJournalIndex> {
    return this.source.role === 'gm'
      ? this.journal.getGmIndex(this.campaignId)
      : this.journal.getIndex(this.campaignId, this.source.as);
  }

  private getPage(pageId: string): Observable<AnyJournalPage> {
    return this.source.role === 'gm'
      ? this.journal.getGmPage(this.campaignId, pageId)
      : this.journal.getPage(this.campaignId, pageId, this.source.as);
  }

  private load<T>(request: Observable<T>, next: (answer: T) => void, error: (error: unknown) => void): Subscription {
    return request.pipe(timeout(ANSWER_TIMEOUT_MS), takeUntilDestroyed(this.destroyRef)).subscribe({ next, error });
  }
}

/** A line or a pin takes the place of the one with that ID, or of none: then it is the last one. */
function withThing<T extends GmJournalLine | GmJournalPin>(things: readonly T[], id: string, thing: T | null): T[] {
  if (thing && !things.some(other => other.id === id)) return [...things, thing];
  return things.flatMap(other => (other.id === id ? thing ?? [] : other));
}
