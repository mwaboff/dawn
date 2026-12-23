import { Injectable, OnDestroy, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, Subject, debounceTime, defer, fromEvent } from 'rxjs';

import { AuthService } from '../../../core/services/auth.service';
import { CampaignResponse } from '../../../shared/models/campaign-api.model';
import { CampaignService } from '../../../shared/services/campaign.service';
import { GmScreenContext } from './gm-screen-context.service';
import { NotesCopies } from './notes-copies';

export const NOTES_MAX = 50_000;

const NOTES = 'gmNotes';
const TYPING_PAUSE_MS = 800;
const BETWEEN_TEXTS = '\n\n---\n\n';

const REFUSALS: Partial<Record<number, string>> = {
  400: 'the campaign has ended',
  401: 'you are signed out',
  403: 'you are no longer a GM of this campaign',
};

/** `changed`: the stored notes were changed somewhere else, and nothing is saved until the GM chooses. */
export type NotesStatus = 'saved' | 'saving' | 'failed' | 'changed';

interface StoredNotes {
  readonly text: string;
  readonly version: number;
}

/**
 * The campaign's notes while a GM edits them. Provided by the campaign page, like {@link GmScreenContext}.
 *
 * Only "Use theirs" ever takes away what the GM typed. Until the server confirms it, a copy stays on
 * the device, together with the version of the stored notes it started from.
 *
 * A save without an answer may have worked. So the same text goes out again before anything newer: the
 * server accepts text it already has, whatever the version. After that, a refusal can only mean that
 * someone else changed the notes, and this page needs no knowledge of how the server tidies text.
 */
@Injectable()
export class GmNotes implements OnDestroy {
  private readonly context = inject(GmScreenContext);
  private readonly campaignService = inject(CampaignService);
  private readonly authService = inject(AuthService);

  readonly text = signal('');
  readonly status = signal<NotesStatus>('saved');
  /** The other text, once it has been loaded after a refused save. */
  readonly theirs = signal<StoredNotes | null>(null);
  /** Why the server refused the last save, in words that follow "because". */
  readonly refusedBecause = signal<string | null>(null);
  /** False when the device couldn't keep what was typed last. */
  readonly keptOnDevice = signal(true);
  /** True when closing the page now would lose text. */
  readonly wouldBeLost = computed(() => this.status() !== 'saved' && !this.keptOnDevice());
  readonly tooLongBy = computed(() => Math.max(0, this.text().length - NOTES_MAX));

  /** The text the server has, as it was typed here. */
  private savedText = '';
  private campaignId = 0;
  private version = 0;
  private unanswered: string | null = null;
  private isSending = false;
  private copies: NotesCopies | null = null;
  private readonly typed = new Subject<void>();

  constructor() {
    this.typed.pipe(debounceTime(TYPING_PAUSE_MS), takeUntilDestroyed()).subscribe(() => this.save());

    if (isPlatformBrowser(inject(PLATFORM_ID))) {
      // Covers closing the tab too: browsers hide a page before they drop it.
      fromEvent(document, 'visibilitychange').pipe(takeUntilDestroyed()).subscribe(() => {
        if (document.hidden) this.save();
      });
    }
  }

  ngOnDestroy(): void {
    this.save();
  }

  /** Shows the campaign's notes, or what this GM typed on this device and the server never confirmed. */
  open(campaign: CampaignResponse): void {
    const stored = storedNotes(campaign);
    this.campaignId = campaign.id;
    this.version = stored.version;
    this.savedText = stored.text;
    this.text.set(stored.text);

    const userId = this.authService.user()?.id;
    if (userId === undefined) return;
    this.copies = new NotesCopies(userId, campaign.id);
    const found = this.copies.takeOver().filter(copy => copy.text !== stored.text);
    if (found.length > 0) {
      this.text.set([...new Set(found.map(copy => copy.text))].join(BETWEEN_TEXTS));
      this.version = Math.min(...found.map(copy => copy.version));
      this.unanswered = found.length === 1 ? found[0].unanswered : null;
    }
    this.settle();
  }

  type(text: string): void {
    this.text.set(text);
    if (this.status() === 'saved') this.status.set('saving');
    this.keepCopy();
    this.typed.next();
  }

  /** Saves now instead of after a pause in the typing. */
  save(): void {
    if (this.status() === 'changed' || this.tooLongBy() > 0) return;
    if (this.isSending && this.unanswered === this.text()) return;
    if (this.unanswered === null && this.text() === this.savedText) {
      this.settle();
      return;
    }

    let isRepeat = false;
    // Not tied to the page: a save that is waiting when the GM leaves still has to finish.
    this.context.saves.addLatest(NOTES, defer(() => {
      isRepeat = this.unanswered !== null;
      return this.send();
    })).subscribe({
      next: campaign => this.onSaved(campaign),
      error: (error: unknown) => this.onFailed(error, isRepeat),
    });
  }

  retry(): void {
    this.status.set('saving');
    this.save();
  }

  /** Puts the GM's own text below the other one. */
  keepBoth(): void {
    const theirs = this.theirs();
    if (theirs) this.resolve(theirs, [theirs.text, this.text()].filter(Boolean).join(BETWEEN_TEXTS));
  }

  useTheirs(): void {
    const theirs = this.theirs();
    if (theirs) this.resolve(theirs, theirs.text);
  }

  private send(): Observable<CampaignResponse> {
    const text = this.unanswered ?? this.text();
    this.unanswered = text;
    this.isSending = true;
    this.keepCopy();
    return this.campaignService.updateGmNotes(this.campaignId, text, this.version);
  }

  private onSaved(campaign: CampaignResponse): void {
    this.isSending = false;
    this.savedText = this.unanswered ?? '';
    this.unanswered = null;
    this.version = storedNotes(campaign).version;
    this.context.patchCampaign(campaign);
    this.settle();
  }

  private onFailed(error: unknown, isRepeat: boolean): void {
    const status = error instanceof HttpErrorResponse ? error.status : 0;
    this.isSending = false;
    if (status === 409) {
      this.unanswered = null;
      this.onChangedElsewhere();
      return;
    }
    // Refused, so the server doesn't have this text, unless an earlier try got through.
    const isRefused = status >= 400 && status < 500;
    if (isRefused && !isRepeat) this.unanswered = null;
    this.refusedBecause.set(REFUSALS[status] ?? null);
    this.status.set('failed');
  }

  private onChangedElsewhere(): void {
    this.status.set('changed');
    // A newer save that still waits would be refused as well.
    this.context.saves.giveUp(NOTES);
    this.context.saves.add(this.campaignService.getCampaign(this.campaignId)).subscribe({
      next: campaign => {
        this.context.patchCampaign(campaign);
        this.theirs.set(storedNotes(campaign));
      },
      error: () => {
        this.refusedBecause.set(null);
        this.status.set('failed');
      },
    });
  }

  private resolve(theirs: StoredNotes, text: string): void {
    this.theirs.set(null);
    this.version = theirs.version;
    this.savedText = theirs.text;
    this.text.set(text);
    this.settle();
  }

  /** Once it is known what the server has: either everything is saved, or the rest has to go out. */
  private settle(): void {
    if (this.text() === this.savedText) {
      this.status.set('saved');
      this.copies?.clear();
      return;
    }
    this.status.set('saving');
    this.keepCopy();
    this.save();
  }

  private keepCopy(): void {
    const copy = { text: this.text(), version: this.version, unanswered: this.unanswered };
    this.keptOnDevice.set(this.copies?.write(copy) ?? false);
  }
}

function storedNotes(campaign: CampaignResponse): StoredNotes {
  return { text: campaign.gmNotes ?? '', version: campaign.gmNotesVersion ?? 0 };
}
