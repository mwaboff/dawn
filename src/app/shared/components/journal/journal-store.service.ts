import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Injectable, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, Subscription, timeout } from 'rxjs';

import { JournalService } from '../../services/journal.service';
import { ANSWER_TIMEOUT_MS } from '../../utils/save-queue';
import { AnyJournalIndex, AnyJournalPage, findPage, newsOf } from './journal-contents';
import { JournalLive } from './journal-live.service';

/** Whose Journal it is. A GM uses `as` to see exactly what that player is sent. */
export type JournalSource = { readonly role: 'player'; readonly as?: number } | { readonly role: 'gm' };

/** The open page is not there, or not there any more. `wasThere`: this reader had it until now. */
export interface MissingPage {
  readonly wasThere: boolean;
}

/**
 * What one Journal view shows: the lists and the open page, loaded again whenever {@link JournalLive}
 * notices a change. Of two loads of the same thing only the later one counts.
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

  readonly index = this.lists.asReadonly();
  /** Null while it loads. */
  readonly page = this.openPage.asReadonly();
  readonly missing = this.missingPage.asReadonly();
  readonly failed = this.failedLoad.asReadonly();
  /** This user has no Journal here, or none any more. */
  readonly isClosed = this.closed.asReadonly();

  private campaignId = 0;
  private source: JournalSource = { role: 'player' };
  private pageId: string | null = null;
  private pageIsOld = false;
  /** The revision that the lists show, and the last one from the server that was compared with it. */
  private shownRevision: string | null = null;
  private comparedRevision: string | null = null;
  private loadingLists?: Subscription;
  private loadingPage?: Subscription;

  constructor() {
    effect(() => {
      this.live.revision();
      untracked(() => this.loadIfChanged());
    });
    effect(() => {
      const connection = this.live.connection();
      untracked(() => {
        if (connection === 'gone') this.close();
        if (connection === 'live' && this.failedLoad() !== null) this.reload();
      });
    });
  }

  use(campaignId: number, source: JournalSource): void {
    this.campaignId = campaignId;
    this.source = source;
    this.lists.set(null);
    this.openPage.set(null);
    this.closed.set(false);
    this.shownRevision = this.comparedRevision = null;
    this.reload();
  }

  open(pageId: string | null): void {
    if (pageId === this.pageId) return;
    this.pageId = pageId;
    this.loadingPage?.unsubscribe();
    this.openPage.set(null);
    this.missingPage.set(null);
    if (this.failedLoad() === 'page') this.failedLoad.set(null);
    this.pageIsOld = true;
    if (this.lists() !== null) this.loadPage();
  }

  /** Loads the lists and then the open page. What is on screen stays until the answers are here. */
  reload(): void {
    this.pageIsOld = true;
    this.loadLists();
  }

  private loadIfChanged(): void {
    const revision = this.live.revision();
    if (revision === null || revision === this.comparedRevision || this.lists() === null) return;
    this.comparedRevision = revision;
    if (revision !== this.shownRevision) this.reload();
  }

  private loadLists(): void {
    const revisionBefore = this.live.revision();
    this.loadingLists?.unsubscribe();
    this.loadingLists = this.load(this.getLists(), index => {
      // As another player, the answer has that player's revision, which never equals the GM's own.
      const isOwn = this.source.role === 'gm' || this.source.as === undefined;
      this.shownRevision = isOwn ? index.revision : revisionBefore;
      this.onLists(index);
    }, error => {
      if (isNotFound(error)) this.close();
      else this.failedLoad.set('journal');
    });
  }

  private onLists(index: AnyJournalIndex): void {
    const before = this.lists();
    this.lists.set(index);
    if (this.failedLoad() === 'journal') this.failedLoad.set(null);
    if (this.pageId !== null && before && findPage(before, this.pageId) && !findPage(index, this.pageId)) {
      this.lose({ wasThere: true });
    } else if (this.pageIsOld) {
      this.loadPage();
    }
    this.loadIfChanged();
  }

  private loadPage(): void {
    const id = this.pageId;
    if (id === null) return;
    this.pageIsOld = false;
    this.loadingPage?.unsubscribe();
    this.loadingPage = this.load(this.getPage(id), page => {
      this.openPage.set(page);
      if (this.failedLoad() === 'page') this.failedLoad.set(null);
      this.markSeen(id);
    }, error => {
      if (!isNotFound(error)) {
        this.failedLoad.set('page');
        return;
      }
      const index = this.lists();
      this.lose({ wasThere: this.openPage() !== null || (index !== null && findPage(index, id) !== undefined) });
      this.loadLists();
    });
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

function isNotFound(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 404;
}
