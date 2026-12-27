import { Injectable, OnDestroy, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, Subject, debounceTime, defer, fromEvent } from 'rxjs';

import { AuthService } from '../../../core/services/auth.service';
import { CampaignResponse } from '../../../shared/models/campaign-api.model';
import { CampaignService } from '../../../shared/services/campaign.service';
import { ChangeKeeper, UnsavedChanges } from '../../../shared/services/unsaved-changes.service';
import { GmScreenContext } from './gm-screen-context.service';
import { NotesCopies, NotesMemory, StoredNotes } from './notes-copies';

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

/**
 * The campaign's notes while a GM edits them. Provided by the campaign page, like {@link GmScreenContext}.
 *
 * Only "Use theirs" ever takes away what the GM typed. Until the server confirms it, a copy stays on
 * the device, together with the version of the stored notes it started from.
 *
 * A save without an answer may have worked. So the same text goes out again before anything newer: the
 * server accepts text it already has, whatever the version. After that, a refusal can only mean that
 * another page changed the notes, and this one needs no knowledge of how the server tidies text.
 *
 * A page the GM left goes on saving, until the GM comes back: the new page takes over its copy, and
 * the old one stops. Two pages saving the same text would refuse each other.
 */
@Injectable()
export class GmNotes implements ChangeKeeper, OnDestroy {
  private readonly context = inject(GmScreenContext);
  private readonly campaignService = inject(CampaignService);
  private readonly authService = inject(AuthService);
  private readonly memory = inject(NotesMemory);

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
  /** Notes saved somewhere else that may take the place of these: nothing typed here is unsaved. */
  readonly newer = computed(() => (this.status() === 'saved' ? this.foundNewer() : null));
  /** True when the notes on screen came from somewhere else, until the GM types. */
  readonly cameFromElsewhere = signal(false);

  /** How far down the GM was in the text, in px. The panel is not on the page all the time. */
  scrollTop = 0;

  private readonly foundNewer = signal<StoredNotes | null>(null);
  /** The text the server has, as it was typed here. */
  private savedText = '';
  private campaignId = 0;
  private version = 0;
  private unanswered: string | null = null;
  private copiedText = '';
  /** What this page had typed when another tab took over its copy, and probably saved it. */
  private passedOnText: string | null = null;
  private isTyping = false;
  private isSending = false;
  private isLeft = false;
  private copies: NotesCopies | null = null;
  private readonly typed = new Subject<void>();

  constructor() {
    inject(UnsavedChanges).watch(this);
    this.typed.pipe(debounceTime(TYPING_PAUSE_MS), takeUntilDestroyed()).subscribe(() => this.save());

    if (isPlatformBrowser(inject(PLATFORM_ID))) {
      // Covers closing the tab too: browsers hide a page before they drop it.
      fromEvent(document, 'visibilitychange').pipe(takeUntilDestroyed()).subscribe(() => {
        if (document.hidden) this.save();
      });
    }
  }

  ngOnDestroy(): void {
    this.isLeft = true;
    this.save();
  }

  /** Shows the campaign's notes, or what this GM typed on this device and the server never confirmed. */
  open(campaign: CampaignResponse): void {
    const userId = this.authService.user()?.id;
    this.copies = userId === undefined ? null : new NotesCopies(userId, campaign.id, this.memory);
    const loaded = storedNotes(campaign);
    const lastSaved = this.copies?.lastSaved;
    // A page the GM just left can have saved something newer while this campaign was loading.
    const stored = lastSaved && lastSaved.version > loaded.version ? lastSaved : loaded;

    this.campaignId = campaign.id;
    this.startFrom(stored);
    this.text.set(stored.text);
    const found = this.copies?.takeOver()
      .filter(({ text, unanswered }) => text !== stored.text || (unanswered ?? text) !== stored.text) ?? [];
    if (found.length > 0) {
      this.text.set([...new Set(found.map(copy => copy.text))].join(BETWEEN_TEXTS));
      this.version = Math.min(...found.map(copy => copy.version));
      this.unanswered = found.length === 1 ? found[0].unanswered : null;
    }
    this.settle();
  }

  /**
   * Looks for newer notes in an answer that was loaded in the background, and only offers them as
   * `newer`. That stays empty while something typed here is unsaved: its save finds out and asks.
   */
  takeIn(campaign: CampaignResponse): void {
    const stored = storedNotes(campaign);
    if (stored.version <= this.version) return;

    if (isSameText(stored.text, this.text())) {
      this.startFrom({ text: this.text(), version: stored.version });
    } else {
      this.foundNewer.set(stored);
    }
  }

  showNewer(): void {
    const newer = this.newer();
    if (newer === null) return;
    this.passedOnText = null;
    this.startFrom(newer);
    this.text.set(newer.text);
    this.cameFromElsewhere.set(true);
  }

  type(text: string): void {
    this.text.set(text);
    this.cameFromElsewhere.set(false);
    if (this.status() === 'saved') this.status.set('saving');
    this.keepCopy();
    this.isTyping = true;
    this.typed.next();
  }

  /** A text that is too long isn't sent, so nothing is on its way then. */
  isSaving(): boolean {
    return this.status() === 'saving' && this.tooLongBy() === 0 && !this.isHandedOver();
  }

  /** Normally empty: the copy on the device is there when the GM signs in again. */
  unsavedText(): string {
    return this.wouldBeLost() && !this.isHandedOver() ? 'Notes' : '';
  }

  saveTyped(): void {
    if (this.isTyping) this.save();
  }

  /** Saves now instead of after a pause in the typing. */
  save(): void {
    this.isTyping = false;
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
    if (theirs) this.choose(theirs, [theirs.text, this.text()].filter(Boolean).join(BETWEEN_TEXTS));
  }

  useTheirs(): void {
    const theirs = this.theirs();
    if (theirs) this.choose(theirs, theirs.text);
  }

  private send(): Observable<CampaignResponse> {
    if (this.isHandedOver()) throw new Error('Another page saves these notes now');
    const text = this.unanswered ?? this.text();
    this.unanswered = text;
    this.isSending = true;
    this.keepCopy();
    return this.campaignService.updateGmNotes(this.campaignId, text, this.version);
  }

  private onSaved(campaign: CampaignResponse): void {
    const saved = { text: this.unanswered ?? '', version: storedNotes(campaign).version };
    this.isSending = false;
    this.unanswered = null;
    this.copies?.rememberSaved(saved);
    this.context.patchCampaign(campaign);
    this.startFrom(saved);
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
    // A newer save that still waits would be refused as well. The page that took over finds that out itself.
    if (!this.isHandedOver()) this.context.saves.giveUp(NOTES);
    this.context.saves.add(this.campaignService.getCampaign(this.campaignId)).subscribe({
      next: campaign => {
        this.context.patchCampaign(campaign);
        this.onOtherText(storedNotes(campaign));
      },
      error: () => {
        this.refusedBecause.set(null);
        this.status.set('failed');
      },
    });
  }

  /** There is only something to choose if the other text isn't the GM's own, saved from another page. */
  private onOtherText(stored: StoredNotes): void {
    if (isSameText(stored.text, this.text())) {
      this.startFrom({ text: this.text(), version: stored.version });
    } else if (this.passedOnText !== null && isSameText(stored.text, this.passedOnText)) {
      this.startFrom(stored);
    } else {
      this.theirs.set(stored);
      return;
    }
    this.settle();
  }

  private choose(theirs: StoredNotes, text: string): void {
    this.theirs.set(null);
    this.passedOnText = null;
    this.startFrom(theirs);
    this.text.set(text);
    this.settle();
  }

  private startFrom({ text, version }: StoredNotes): void {
    this.savedText = text;
    this.version = version;
    this.foundNewer.set(null);
  }

  /** Once it is known what the server has: either everything is saved, or the rest has to go out. */
  private settle(): void {
    if (this.isHandedOver()) return;
    if (this.unanswered === null && this.text() === this.savedText) {
      this.status.set('saved');
      this.copies?.clear();
      return;
    }
    this.status.set('saving');
    this.keepCopy();
    this.save();
  }

  /** The GM came back, and the page they are on now looks after the text. */
  private isHandedOver(): boolean {
    return this.isLeft && (this.copies?.isTakenOver() ?? false);
  }

  private keepCopy(): void {
    if (this.copies?.isTakenOver()) this.passedOnText = this.copiedText;
    this.copiedText = this.text();
    const copy = { text: this.text(), version: this.version, unanswered: this.unanswered };
    this.keptOnDevice.set(this.copies?.write(copy) ?? false);
  }
}

function storedNotes(campaign: CampaignResponse): StoredNotes {
  return { text: campaign.gmNotes ?? '', version: campaign.gmNotesVersion ?? 0 };
}

/** Apart from line endings and spaces at the end of a line, which nobody should have to choose between. */
function isSameText(one: string, other: string): boolean {
  const tidy = (text: string) => text.split(/\r\n?|\n/).map(line => line.trimEnd()).join('\n').trimEnd();
  return tidy(one) === tidy(other);
}
