import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Signal, inject, signal } from '@angular/core';
import { EMPTY, Observable, Subject, catchError, defer, from, switchMap, tap, timeout } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { JournalPicture } from '../../../models/journal-api.model';
import { JournalService } from '../../../services/journal.service';
import { onPageReturn } from '../../../utils/page-return.utils';
import { RedrawnPicture, UnreadablePicture, UnreadableReason, redrawPicture } from './redraw-picture';

/** For a slow connection. Longer than this, and it is most likely lost. */
const UPLOAD_TIMEOUT_MS = 60_000;

export interface UploadProblem {
  readonly message: string;
  /** What may help: the same picture `again`, or `another` one. */
  readonly remedy?: 'again' | 'another';
}

const UNREADABLE: Record<UnreadableReason, string> = {
  notPicture: 'This file isn’t a picture.',
  phonePhoto: 'This browser can’t open HEIC photos. Save it as a JPEG first.',
  unreadable: 'This picture can’t be opened.',
};

/** By the server's status, or by its word for it where one status has two meanings. */
const REFUSED: Record<string, UploadProblem> = {
  413: { message: 'This picture is too large.', remedy: 'another' },
  415: { message: 'This file isn’t a picture.', remedy: 'another' },
  'Campaign Full': { message: 'This campaign has no room for more pictures.', remedy: 'another' },
  'Server Full': { message: 'The server has no room for more pictures right now.', remedy: 'again' },
  400: { message: 'This campaign has ended.' },
  401: { message: 'You are signed out.', remedy: 'again' },
  404: { message: 'This Journal isn’t open to you any more.' },
};

const LOST: UploadProblem = { message: 'Couldn’t upload this picture.', remedy: 'again' };

/**
 * Draws a chosen file again and sends it, one at a time: a new file takes the place of the one before. Make it
 * in a field of the component; it stops with it.
 */
export class PictureUpload {
  private readonly journal = inject(JournalService);
  private readonly turns = new Subject<Observable<unknown>>();

  /** An address for what was drawn, to show before the server has it. */
  readonly preview = signal<string | null>(null);
  readonly isBusy = signal(false);
  readonly problem = signal<UploadProblem | null>(null);
  /** Once the server has it. */
  readonly picture = signal<JournalPicture | null>(null);

  private redrawn: RedrawnPicture | null = null;
  /** The user was away while it was sent, and a phone that is locked may cut that off. */
  private wasAway = false;

  constructor(private readonly campaignId: Signal<number>) {
    this.turns.pipe(switchMap(turn => turn), takeUntilDestroyed()).subscribe();
    inject(DestroyRef).onDestroy(() => this.show(null));
    onPageReturn(() => {
      if (this.isBusy()) this.wasAway = true;
      else if (this.problem() === LOST) this.send();
    });
  }

  choose(file: Blob): void {
    this.reset();
    this.isBusy.set(true);
    this.turns.next(from(redrawPicture(file)).pipe(
      tap(redrawn => {
        this.show(redrawn);
        this.send();
      }),
      catchError((error: unknown) => {
        this.fail({ message: UNREADABLE[error instanceof UnreadablePicture ? error.reason : 'unreadable'], remedy: 'another' });
        return EMPTY;
      }),
    ));
  }

  /** What was drawn goes out again: the file itself may not be readable any more. */
  send(): void {
    const { redrawn } = this;
    if (!redrawn) return;
    this.wasAway = false;
    this.problem.set(null);
    this.isBusy.set(true);
    this.turns.next(defer(() => this.journal.uploadPicture(this.campaignId(), redrawn.large, redrawn.small, '')).pipe(
      timeout(UPLOAD_TIMEOUT_MS),
      tap(picture => {
        this.isBusy.set(false);
        this.picture.set(picture);
      }),
      catchError((error: unknown) => {
        const problem = problemOf(error);
        if (problem === LOST && this.wasAway) this.send();
        else this.fail(problem);
        return EMPTY;
      }),
    ));
  }

  /** Back to where another file can be chosen. */
  reset(): void {
    this.turns.next(EMPTY);
    this.isBusy.set(false);
    this.problem.set(null);
    this.picture.set(null);
    this.show(null);
  }

  private fail(problem: UploadProblem): void {
    this.isBusy.set(false);
    this.problem.set(problem);
  }

  private show(redrawn: RedrawnPicture | null): void {
    const before = this.preview();
    if (before) URL.revokeObjectURL(before);
    this.redrawn = redrawn;
    this.preview.set(redrawn && URL.createObjectURL(redrawn.large));
  }
}

function problemOf(error: unknown): UploadProblem {
  if (!(error instanceof HttpErrorResponse)) return LOST;
  const word = (error.error as { error?: string } | null)?.error ?? '';
  return REFUSED[word] ?? REFUSED[error.status] ?? LOST;
}
